import { Hono, type Context } from "hono";
import { zValidator } from "@hono/zod-validator";
import { z } from "zod";
import { matchProblem, mostRecentGroup, type ClaimCodeDTO, type GroupRefDTO, type MatchSubmitDTO } from "@maraffometro/shared";
import type { AppEnv } from "../env";
import { isAdmin } from "./access";
import { clearSession, requireAuth } from "./auth";
import { fail } from "./errors";
import { invalid } from "./validation";
import groups from "./groups";
import lfg from "./lfg";
import live from "./live";
import online from "./online";
import push from "./push";
import {
  CLAIM_CODE_DAYS,
  defaultLook,
  deleteAccount,
  getPlayer,
  mergeGuestInto,
  newClaimCode,
  toMeDTO,
  toPlayerDTO,
  type PlayerRow,
} from "../services/players";
import { getMatchDetail, getMatchRow, insertMatch, listMatches } from "../services/matches";
import { explainMatch } from "../services/explain";
import { pointsSummary, summaryContext } from "../services/pointsSummary";
import { endLive } from "../services/live";
import {
  GROUP_NAME_MAX,
  createGroupStatements,
  getGroup,
  membership,
  membershipProblem,
  seatProblem,
  myGroups,
  pickablePlayers,
  sharedGroups,
  toGroupRef,
} from "../services/groups";
import { castVote, proposeDeletion } from "../services/deletions";
import { listNotifications, markRead } from "../services/notifications";
import { leaderboard, recomputeRatings } from "../services/ratings";
import { playerStats } from "../services/stats";

const api = new Hono<AppEnv>();

// ── Session ────────────────────────────────────────────────────────────────

api.get("/me", requireAuth, async (c) => {
  const me = await getPlayer(c.env.db, c.var.playerId!);
  if (!me || me.deleted_at) {
    // The player was removed (or the database reset) under a still-valid cookie.
    clearSession(c);
    return fail(c, "unauthenticated");
  }
  return c.json(toMeDTO(me, await myGroups(c.env.db, me.id)));
});

api.delete("/session", (c) => {
  clearSession(c);
  return c.json({ ok: true });
});

/** Wipes the caller's personal data and signs them out. */
api.delete("/me", requireAuth, async (c) => {
  await deleteAccount(c.env.db, c.var.playerId!);
  clearSession(c);
  return c.json({ ok: true });
});

const profileSchema = z.object({
  name: z.string().trim().min(1).max(30),
  emoji: z.string().trim().min(1).max(16),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/, "expected a #rrggbb colour"),
  motto: z.string().trim().max(80),
});

api.put("/me", requireAuth, zValidator("json", profileSchema, invalid), async (c) => {
  const p = c.req.valid("json");
  await c.env.db
    .prepare("UPDATE players SET name = ?, emoji = ?, color = ?, motto = ? WHERE id = ?")
    .bind(p.name, p.emoji, p.color, p.motto, c.var.playerId)
    .run();
  const me = (await getPlayer(c.env.db, c.var.playerId!))!;
  return c.json(toMeDTO(me, await myGroups(c.env.db, me.id)));
});

/** Claims a guest profile with the code a friend generated for it. */
api.post(
  "/me/claim",
  requireAuth,
  zValidator("json", z.object({ code: z.string().trim().toUpperCase().length(6) }), invalid),
  async (c) => {
    const { code } = c.req.valid("json");
    const guest = await c.env.db
      .prepare("SELECT * FROM players WHERE claim_code = ? AND google_sub IS NULL AND deleted_at IS NULL")
      .bind(code)
      .first<PlayerRow>();
    if (!guest || !guest.claim_code_expires_at || guest.claim_code_expires_at < new Date().toISOString()) {
      return fail(c, "claim_code_invalid");
    }
    const outcome = await mergeGuestInto(c.env.db, guest.id, c.var.playerId!);
    if (outcome === "overlap") {
      return fail(c, "claim_overlap");
    }
    // The guest's results now carry the player's id, in every compagnia they were in.
    for (const g of await myGroups(c.env.db, c.var.playerId!)) await recomputeRatings(c.env.db, g.id);
    return c.json({ claimed: toPlayerDTO(guest) });
  },
);

// ── Players ────────────────────────────────────────────────────────────────

/** Who the caller can seat: the people of their compagnie, and their own new guests. */
api.get("/players", requireAuth, async (c) => c.json(await pickablePlayers(c.env.db, c.var.playerId!)));

api.post(
  "/players/guests",
  requireAuth,
  zValidator("json", z.object({ name: profileSchema.shape.name }), invalid),
  async (c) => {
    const { name } = c.req.valid("json");
    const id = crypto.randomUUID();
    const look = defaultLook(id);
    await c.env.db
      .prepare("INSERT INTO players (id, name, emoji, color, created_by) VALUES (?, ?, ?, ?, ?)")
      .bind(id, name, look.emoji, look.color, c.var.playerId)
      .run();
    return c.json(toPlayerDTO((await getPlayer(c.env.db, id))!), 201);
  },
);

/**
 * `?group=<id>`: the player's numbers in one of their compagnie, for anyone
 * who has its link. `all`: over every compagnia the caller shares with the
 * player, so one link doesn't show where else the player plays. Otherwise it
 * falls back to the only compagnia they share, or to all of them.
 */
api.get("/players/:id/stats", async (c) => {
  const player = await getPlayer(c.env.db, c.req.param("id"));
  if (!player) return fail(c, "player_not_found");
  const viewer = c.var.playerId;
  const shared = viewer ? (await sharedGroups(c.env.db, viewer, player.id, await isAdmin(c))).map(toGroupRef) : [];
  const groupId = c.req.query("group");
  const theirs = groupId && groupId !== "all" ? await getGroup(c.env.db, groupId) : null;
  if (theirs && (await membership(c.env.db, theirs.id, player.id)) !== "none") {
    const ref = toGroupRef(theirs);
    const selector = shared.some((g) => g.id === ref.id) ? shared : [ref, ...shared];
    return c.json(await playerStats(c.env.db, player, { id: ref.id, groups: [ref] }, selector));
  }
  if (!shared.length) return fail(c, "player_not_found");
  const asked = shared.find((g) => g.id === groupId);
  const scope: { id: string; groups: GroupRefDTO[] } = asked
    ? { id: asked.id, groups: [asked] }
    : shared.length === 1
      ? { id: shared[0]!.id, groups: shared }
      : { id: "all", groups: shared };
  return c.json(await playerStats(c.env.db, player, scope, shared));
});

/**
 * A code the guest's friend passes on, so that only the person it was meant
 * for can take over the guest's history. Whoever added the guest, or anyone
 * who has played with them, may generate one.
 */
api.post("/players/:id/claim-code", requireAuth, async (c) => {
  const guest = await getPlayer(c.env.db, c.req.param("id"));
  if (!guest || guest.google_sub !== null || guest.deleted_at) return fail(c, "not_a_guest");
  const me = c.var.playerId!;
  const playedWith = await c.env.db
    .prepare(
      `SELECT 1 FROM match_players a JOIN match_players b ON a.match_id = b.match_id
        WHERE a.player_id = ? AND b.player_id = ? LIMIT 1`,
    )
    .bind(guest.id, me)
    .first();
  if (guest.created_by !== me && !playedWith) {
    return fail(c, "claim_code_forbidden");
  }
  const code = newClaimCode();
  const expiresAt = new Date(Date.now() + CLAIM_CODE_DAYS * 86_400_000).toISOString();
  await c.env.db
    .prepare("UPDATE players SET claim_code = ?, claim_code_expires_at = ? WHERE id = ?")
    .bind(code, expiresAt, guest.id)
    .run();
  return c.json<ClaimCodeDTO>({ code, expiresAt });
});

// ── Leaderboard ────────────────────────────────────────────────────────────

/**
 * The compagnia in `?group=`. Anyone with its link may read it. Without one
 * (an app from before compagnie), the caller's most recent compagnia.
 */
async function groupParam(c: Context<AppEnv>): Promise<string | null> {
  const groupId = c.req.query("group");
  if (groupId) return (await getGroup(c.env.db, groupId)) ? groupId : null;
  return c.var.playerId ? (mostRecentGroup(await myGroups(c.env.db, c.var.playerId))?.id ?? null) : null;
}

api.get("/leaderboard", async (c) => {
  const groupId = await groupParam(c);
  if (!groupId) return fail(c, "group_not_found");
  return c.json(await leaderboard(c.env.db, groupId));
});

// ── Matches ────────────────────────────────────────────────────────────────

const seat = z.union([z.literal(0), z.literal(1), z.literal(2), z.literal(3)]);
const handSchema = z.object({
  manoSeat: seat,
  points: z.tuple([z.number().int().min(0).max(11), z.number().int().min(0).max(11)]),
  maraffa: z.boolean(),
});
const matchSchema = z.object({
  id: z.uuid(),
  playedAt: z.iso.datetime({ offset: true }),
  seats: z.tuple([z.string(), z.string(), z.string(), z.string()]),
  sets: z
    .array(z.object({ target: z.union([z.literal(31), z.literal(41), z.literal(51)]), hands: z.array(handSchema).max(60) }))
    .min(1)
    .max(9),
  groupId: z.string().optional(),
  newGroup: z.string().trim().min(1).max(GROUP_NAME_MAX).optional(),
});

api.get("/matches", async (c) => {
  const groupId = await groupParam(c);
  if (!groupId) return fail(c, "group_not_found");
  const limit = Math.min(50, Math.max(1, Number(c.req.query("limit")) || 20));
  return c.json(
    await listMatches(c.env.db, {
      groupIds: [groupId],
      limit,
      playerId: c.req.query("player") || undefined,
      before: c.req.query("before") || undefined,
    }),
  );
});

api.get("/matches/:id", async (c) => {
  const m = await getMatchRow(c.env.db, c.req.param("id"));
  if (!m) return fail(c, "match_not_found");
  return c.json(await getMatchDetail(c.env.db, m, c.var.playerId, await isAdmin(c)));
});

api.post("/matches", requireAuth, zValidator("json", matchSchema, invalid), async (c) => {
  const body = c.req.valid("json");
  const me = c.var.playerId!;
  // A set opened but never played (the "next set?" prompt answered, then lunch ended) is not a set.
  const sets = body.sets.filter((s, i) => s.hands.length > 0 || i < body.sets.length - 1);
  const match: MatchSubmitDTO = { ...body, sets };

  // Submitting twice is how a flaky connection looks: the same id from the
  // same recorder is the same match, already stored.
  const existing = await getMatchRow(c.env.db, match.id);
  if (existing) {
    if (existing.recorded_by === me) return c.json({ id: match.id, duplicate: true });
    return fail(c, "match_exists");
  }

  if (new Set(match.seats).size !== 4) return fail(c, "duplicate_players");
  if (!match.seats.includes(me)) {
    return fail(c, "not_seated");
  }
  if (Date.parse(match.playedAt) > Date.now() + 86_400_000) return fail(c, "future_date");
  const problem = matchProblem(match);
  if (problem) return fail(c, "invalid_match", problem);

  // Which compagnia: a new one, the one asked for, or (an app from before
  // compagnie) the recorder's most recent, or a first one of their own.
  const db = c.env.db;
  let groupId: string;
  let create: D1PreparedStatement[] = [];
  if (match.newGroup || match.groupId === undefined) {
    const recent = match.newGroup ? null : mostRecentGroup(await myGroups(db, me));
    if (recent) {
      groupId = recent.id;
    } else {
      const name = match.newGroup ?? `Compagnia di ${(await getPlayer(db, me))!.name}`.slice(0, GROUP_NAME_MAX);
      const created = createGroupStatements(db, name, me);
      groupId = created.group.id;
      create = created.statements;
    }
  } else {
    groupId = match.groupId;
    const problem = membershipProblem(await membership(db, groupId, me));
    if (problem) return fail(c, problem);
  }

  const seating = await seatProblem(db, match.seats, me, create.length ? null : groupId);
  if (seating) return fail(c, seating);

  // No longer in progress: recorded. In the same batch, so it never shows as both.
  await insertMatch(db, match, me, groupId, [...create, endLive(db, match.id, me)]);
  await recomputeRatings(db, groupId, { id: match.id, players: [...match.seats] });
  return c.json({ id: match.id, duplicate: false, groupId }, 201);
});

/**
 * "Perché questi punti?": the Vecchio (Workers AI) retells the summary, for a
 * signed-in player, so the free allocation isn't open to anyone. Without him
 * (signed out, not bound, failing, out of allocation) `text` is null and the
 * app shows the summary itself.
 */
api.post("/matches/:id/explain", async (c) => {
  const m = await getMatchRow(c.env.db, c.req.param("id"));
  if (!m) return fail(c, "match_not_found");
  const match = await getMatchDetail(c.env.db, m, c.var.playerId);
  if (match.voided) return fail(c, "match_deleted");
  const lines = pointsSummary(match, await summaryContext(c.env.db, match));
  let text: string | null = null;
  if (c.var.playerId && c.env.AI) {
    try {
      text = await explainMatch(c.env.AI, lines);
    } catch (e) {
      console.error("explain failed", e);
    }
  }
  return c.json({ text, lines });
});

/**
 * Proposes deleting a match. It is deleted only if a majority of its
 * registered players agree; the proposer's own vote counts as yes, so a match
 * with a single registered player is deleted at once.
 */
api.post("/matches/:id/deletion", requireAuth, async (c) => {
  const result = await proposeDeletion(c.env.db, c.req.param("id"), c.var.playerId!);
  if (!result.ok) return fail(c, result.error);
  return c.json({ status: result.status }, 201);
});

api.post(
  "/matches/:id/deletion/vote",
  requireAuth,
  zValidator("json", z.object({ vote: z.enum(["yes", "no"]) }), invalid),
  async (c) => {
    const result = await castVote(c.env.db, c.req.param("id"), c.var.playerId!, c.req.valid("json").vote);
    if (!result.ok) return fail(c, result.error);
    return c.json({ status: result.status });
  },
);

/** Admins (ADMIN_EMAILS) can still delete outright, for fake matches no vote would reach. */
api.post("/matches/:id/void", requireAuth, async (c) => {
  const m = await getMatchRow(c.env.db, c.req.param("id"));
  if (!m) return fail(c, "match_not_found");
  if (m.voided_at) return c.json({ ok: true });
  if (!(await isAdmin(c))) return fail(c, "admin_only");
  await c.env.db
    .prepare("UPDATE matches SET voided_at = ?, voided_by = ? WHERE id = ?")
    .bind(new Date().toISOString(), c.var.playerId, m.id)
    .run();
  await recomputeRatings(c.env.db, m.group_id);
  return c.json({ ok: true });
});

// ── Compagnie ──────────────────────────────────────────────────────────────

api.route("/groups", groups);

// ── Matches in progress, looking for players, push ─────────────────────────

api.route("/live", live);
api.route("/lfg", lfg);
api.route("/online", online);
api.route("/push", push);

// ── Notifications ──────────────────────────────────────────────────────────

/** The bell: polled by the app, newest first, with the unread count. */
api.get("/notifications", requireAuth, async (c) => c.json(await listNotifications(c.env.db, c.var.playerId!)));

api.post(
  "/notifications/read",
  requireAuth,
  zValidator("json", z.object({ ids: z.array(z.string()).max(100).optional() }), invalid),
  async (c) => {
    await markRead(c.env.db, c.var.playerId!, c.req.valid("json").ids);
    return c.json({ ok: true });
  },
);

export default api;

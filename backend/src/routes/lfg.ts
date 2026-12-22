/**
 * Looking for players. Members of the compagnia only: a search says where
 * people are. Pushes go out after the answer. See docs/design/lfg.md.
 */
import { Hono, type Context } from "hono";
import { zValidator } from "@hono/zod-validator";
import { z } from "zod";
import {
  LFG_COMMENT_MAX,
  LFG_DEFAULT_MINUTES,
  LFG_ETA_MINUTES,
  LFG_MINUTES,
  LFG_PLACE_MAX,
  TABLE_SEATS,
  type LfgDTO,
} from "@maraffometro/shared";
import type { AppEnv } from "../env";
import { tableOf } from "../online/table";
import { requireAuth } from "./auth";
import { inBackground } from "./background";
import { fail } from "./errors";
import { invalid } from "./validation";
import { membership, membershipProblem, seatProblem } from "../services/groups";
import {
  getSearch,
  leftWaiting,
  openSearches,
  recordCalled,
  reply,
  searchDetail,
  setPlace,
  startSearch,
  stop,
  take,
  untake,
  whoToCall,
  type LfgResult,
  type SearchRow,
} from "../services/lfg";
import { playersById } from "../services/players";
import { callPlayers, tellClosed, tellSearcher, tellTableReady, tellTaken } from "../services/lfgNotices";

const lfg = new Hono<AppEnv>();
lfg.use("*", requireAuth);

const oneOf = <T extends number>(values: readonly T[]) =>
  z.number().int().refine((n): n is T => values.includes(n as T), `expected one of ${values.join(", ")}`);
/** Blank means none. */
const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullish()
    .transform((s) => s || null);

const startSchema = z.object({
  groupId: z.string(),
  present: z.array(z.string()).min(1).max(TABLE_SEATS - 1),
  place: optionalText(LFG_PLACE_MAX),
  online: z.boolean().default(false),
  minutes: oneOf(LFG_MINUTES).optional(),
});

const replySchema = z
  .object({
    answer: z.enum(["yes", "later", "no"]).nullable(),
    etaMinutes: oneOf(LFG_ETA_MINUTES).nullish(),
    comment: optionalText(LFG_COMMENT_MAX),
  })
  .refine((r) => r.answer !== "later" || r.etaMinutes != null, { message: "later needs etaMinutes", path: ["etaMinutes"] })
  .refine((r) => r.answer !== null || r.comment !== null, { message: "answer or comment", path: ["answer"] })
  .transform((r) => ({ answer: r.answer, etaMinutes: r.answer === "later" ? r.etaMinutes! : null, comment: r.comment }));

const playerSchema = z.object({ playerId: z.string() });
const placeSchema = z.object({ place: optionalText(LFG_PLACE_MAX) });

/** The search in the path, if the caller is one of its compagnia; otherwise the refusal to send. */
async function load(c: Context<AppEnv>): Promise<SearchRow | Response> {
  const search = await getSearch(c.env.db, c.req.param("id")!);
  if (!search) return fail(c, "lfg_not_found");
  const problem = membershipProblem(await membership(c.env.db, search.group_id, c.var.playerId!));
  return problem ? fail(c, problem) : search;
}

/** Same, and the caller must have started it. */
async function loadMine(c: Context<AppEnv>): Promise<SearchRow | Response> {
  const search = await load(c);
  if (search instanceof Response) return search;
  return search.searcher_id === c.var.playerId ? search : fail(c, "lfg_not_searcher");
}

const detail = (c: Context<AppEnv>, s: SearchRow) => searchDetail(c.env.db, s, c.var.playerId!);
/** The search as it is now, after a change. */
const reloaded = async (c: Context<AppEnv>, s: SearchRow) => detail(c, (await getSearch(c.env.db, s.id))!);

/** Answers the search's new state, or the refusal. */
async function answer(c: Context<AppEnv>, s: SearchRow, result: LfgResult): Promise<Response | LfgDTO> {
  if (!result.ok) return fail(c, result.error);
  return reloaded(c, s);
}

/** A search ended: whoever was still waiting to come hears how. */
async function closed(c: Context<AppEnv>, s: LfgDTO): Promise<void> {
  await tellClosed(c.env, s, await leftWaiting(c.env.db, s.id));
}

lfg.post("/", zValidator("json", startSchema, invalid), async (c) => {
  const body = c.req.valid("json");
  const me = c.var.playerId!;
  const db = c.env.db;
  if (!body.present.includes(me)) return fail(c, "lfg_needs_a_seat");
  if (new Set(body.present).size !== body.present.length) return fail(c, "duplicate_players");
  const problem =
    membershipProblem(await membership(db, body.groupId, me)) ?? (await seatProblem(db, body.present, me, body.groupId));
  if (problem) return fail(c, problem);
  if (body.online && [...(await playersById(db, body.present)).values()].some((p) => !p.google_sub)) return fail(c, "lfg_online_guest");

  const { search, stopped } = await startSearch(db, {
    groupId: body.groupId,
    searcherId: me,
    present: body.present,
    place: body.place,
    online: body.online,
    minutes: body.minutes ?? LFG_DEFAULT_MINUTES,
  });
  const to = await whoToCall(db, search);
  await recordCalled(db, search.id, to.length);
  const started = await detail(c, { ...search, called: to.length });
  const stoppedDetails = await Promise.all(stopped.map((s) => detail(c, s)));
  // The end of the old search first, so a phone never shows it after the new call.
  const notices = async () => {
    for (const s of stoppedDetails) await closed(c, s);
    await callPlayers(c.env, started, to);
  };
  await inBackground(c, notices());
  return c.json(started, 201);
});

/** The compagnia's open searches, for its home page; nothing for anyone else. */
lfg.get("/", async (c) => {
  const groupId = c.req.query("group");
  if (!groupId || (await membership(c.env.db, groupId, c.var.playerId!)) !== "member") return c.json([]);
  return c.json(await openSearches(c.env.db, groupId, c.var.playerId!));
});

lfg.get("/:id", async (c) => {
  const s = await load(c);
  return s instanceof Response ? s : c.json(await detail(c, s));
});

lfg.put("/:id/reply", zValidator("json", replySchema, invalid), async (c) => {
  const s = await load(c);
  if (s instanceof Response) return s;
  if (s.searcher_id === c.var.playerId) return fail(c, "lfg_own_search");
  const r = c.req.valid("json");
  const out = await answer(c, s, await reply(c.env.db, s, c.var.playerId!, r));
  if (out instanceof Response) return out;
  const me = out.replies.find((x) => x.player.id === c.var.playerId)!.player;
  await inBackground(c, tellSearcher(c.env, out, me.name, r));
  return c.json(out);
});

lfg.post("/:id/take", zValidator("json", playerSchema, invalid), async (c) => {
  const s = await loadMine(c);
  if (s instanceof Response) return s;
  const { playerId } = c.req.valid("json");
  // An online search's table has the search's id, so it can't open twice.
  const result = await take(c.env.db, s, playerId, async (seated) => {
    if (s.online) await tableOf(c.env, s.id).open(s.id, s.group_id, s.searcher_id, seated.filter((id) => id !== s.searcher_id));
  });
  const out = await answer(c, s, result);
  if (out instanceof Response) return out;
  if (result.ok && result.added) {
    await inBackground(c, Promise.all([
        out.online && result.full ? tellTableReady(c.env, out) : tellTaken(c.env, out, playerId),
        result.full ? closed(c, out) : null,
      ]));
  }
  return c.json(out);
});

lfg.post("/:id/untake", zValidator("json", playerSchema, invalid), async (c) => {
  const s = await loadMine(c);
  if (s instanceof Response) return s;
  const out = await answer(c, s, await untake(c.env.db, s, c.req.valid("json").playerId));
  return out instanceof Response ? out : c.json(out);
});

lfg.post("/:id/stop", async (c) => {
  const s = await loadMine(c);
  if (s instanceof Response) return s;
  const out = await answer(c, s, await stop(c.env.db, s));
  if (out instanceof Response) return out;
  await inBackground(c, closed(c, out));
  return c.json(out);
});

lfg.patch("/:id", zValidator("json", placeSchema, invalid), async (c) => {
  const s = await loadMine(c);
  if (s instanceof Response) return s;
  const out = await answer(c, s, await setPlace(c.env.db, s, c.req.valid("json").place));
  return out instanceof Response ? out : c.json(out);
});

export default lfg;

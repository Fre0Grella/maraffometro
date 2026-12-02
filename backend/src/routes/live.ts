/**
 * Matches in progress: the scorekeeper's phone reports, anyone with the
 * compagnia's link reads. See docs/design/live-matches.md.
 */
import { Hono } from "hono";
import { zValidator } from "@hono/zod-validator";
import { z } from "zod";
import type { AppEnv } from "../env";
import { requireAuth } from "./auth";
import { fail } from "./errors";
import { invalid } from "./validation";
import { getGroup, membership, membershipProblem, seatProblem } from "../services/groups";
import { endLive, listLive, reportLive } from "../services/live";

const live = new Hono<AppEnv>();

const score = z.tuple([z.number().int().min(0).max(200), z.number().int().min(0).max(200)]);
const snapshotSchema = z.object({
  groupId: z.string(),
  playedAt: z.iso.datetime({ offset: true }),
  seats: z.tuple([z.string(), z.string(), z.string(), z.string()]),
  setsWon: z.tuple([z.number().int().min(0).max(9), z.number().int().min(0).max(9)]),
  current: z.object({ target: z.union([z.literal(31), z.literal(41), z.literal(51)]), points: score }).nullable(),
  hands: z.number().int().min(0).max(600),
});

live.get("/", async (c) => {
  const groupId = c.req.query("group");
  if (!groupId || !(await getGroup(c.env.db, groupId))) return fail(c, "group_not_found");
  return c.json(await listLive(c.env.db, groupId));
});

/** Same who-may-play rules as recording the match, so nobody shows a table they couldn't record. */
live.put("/:id", requireAuth, zValidator("json", snapshotSchema, invalid), async (c) => {
  const body = c.req.valid("json");
  const me = c.var.playerId!;
  const db = c.env.db;
  if (new Set(body.seats).size !== 4) return fail(c, "duplicate_players");
  if (!body.seats.includes(me)) return fail(c, "not_seated");
  const problem =
    membershipProblem(await membership(db, body.groupId, me)) ?? (await seatProblem(db, body.seats, me, body.groupId));
  if (problem) return fail(c, problem);
  if ((await reportLive(db, c.req.param("id"), me, body)) === "not_recorder") return fail(c, "live_not_recorder");
  return c.json({ ok: true });
});

/** Discarded at the table. */
live.delete("/:id", requireAuth, async (c) => {
  await endLive(c.env.db, c.req.param("id"), c.var.playerId!).run();
  return c.json({ ok: true });
});

export default live;

/**
 * Compagnie: the page behind an invite link, joining, renaming, and removing
 * a member by vote. Nobody owns a compagnia: any member renames, a majority
 * removes, the site admin is the last resort. See docs/design/compagnie.md.
 */
import { Hono, type Context } from "hono";
import { zValidator } from "@hono/zod-validator";
import { z } from "zod";
import type { GroupRefDTO } from "@maraffometro/shared";
import type { AppEnv } from "../env";
import { isAdmin } from "./access";
import { requireAuth } from "./auth";
import { fail } from "./errors";
import { invalid } from "./validation";
import {
  GROUP_NAME_MAX,
  addMembers,
  createGroupStatements,
  getGroupBySlug,
  groupDetail,
  membership,
  membershipProblem,
  registeredMembers,
  toGroupRef,
  type GroupRow,
} from "../services/groups";
import { notify } from "../services/notifications";
import { adminRemove, castRemovalVote, proposeRemoval } from "../services/removals";

const groups = new Hono<AppEnv>();

const nameSchema = z.object({ name: z.string().trim().min(1).max(GROUP_NAME_MAX) });

async function detail(c: Context<AppEnv>, g: GroupRow) {
  return c.json(await groupDetail(c.env.db, g, c.var.playerId, await isAdmin(c)));
}

/** The compagnia in the path, and whether the caller is in it; null if there is none. */
async function load(c: Context<AppEnv>): Promise<{ g: GroupRow; mine: Awaited<ReturnType<typeof membership>> } | null> {
  const g = await getGroupBySlug(c.env.db, c.req.param("slug")!);
  if (!g) return null;
  return { g, mine: c.var.playerId ? await membership(c.env.db, g.id, c.var.playerId) : "none" };
}

/** Starts a compagnia with the caller in it. Usually done from New Match instead, with the first match. */
groups.post("/", requireAuth, zValidator("json", nameSchema, invalid), async (c) => {
  const { group, statements } = createGroupStatements(c.env.db, c.req.valid("json").name, c.var.playerId!);
  await c.env.db.batch(statements);
  return c.json<GroupRefDTO>(toGroupRef(group), 201);
});

/** The invite link's page. Without being a member: the name and the head count only. */
groups.get("/:slug", async (c) => {
  const g = await getGroupBySlug(c.env.db, c.req.param("slug"));
  if (!g) return fail(c, "group_not_found");
  return detail(c, g);
});

groups.post("/:slug/join", requireAuth, async (c) => {
  const found = await load(c);
  if (!found) return fail(c, "group_not_found");
  if (found.mine === "removed") return fail(c, "removed_from_group");
  if (found.mine === "none") await addMembers(c.env.db, found.g.id, [c.var.playerId!]).run();
  return detail(c, found.g);
});

/** Any member renames; the others hear about it. The slug stays, so shared links keep working. */
groups.put("/:slug", requireAuth, zValidator("json", nameSchema, invalid), async (c) => {
  const found = await load(c);
  if (!found) return fail(c, "group_not_found");
  if (found.mine !== "member") return fail(c, "not_a_member");
  const { name } = c.req.valid("json");
  const me = c.var.playerId!;
  if (name !== found.g.name) {
    const others = (await registeredMembers(c.env.db, found.g.id)).filter((id) => id !== me);
    const stmts = [c.env.db.prepare("UPDATE groups SET name = ? WHERE id = ?").bind(name, found.g.id)];
    if (others.length) stmts.push(notify(c.env.db, others, "group_renamed", { groupId: found.g.id, actorId: me }));
    await c.env.db.batch(stmts);
  }
  return detail(c, { ...found.g, name });
});

groups.post(
  "/:slug/removals",
  requireAuth,
  zValidator("json", z.object({ playerId: z.string() }), invalid),
  async (c) => {
    const found = await load(c);
    if (!found) return fail(c, "group_not_found");
    if (found.mine !== "member") return fail(c, "not_a_member");
    const result = await proposeRemoval(c.env.db, found.g.id, c.req.valid("json").playerId, c.var.playerId!);
    if (!result.ok) return fail(c, result.error);
    return c.json({ status: result.status }, 201);
  },
);

groups.post(
  "/:slug/removals/:id/vote",
  requireAuth,
  zValidator("json", z.object({ vote: z.enum(["yes", "no"]) }), invalid),
  async (c) => {
    const found = await load(c);
    if (!found) return fail(c, "group_not_found");
    const result = await castRemovalVote(c.env.db, found.g.id, c.req.param("id"), c.var.playerId!, c.req.valid("json").vote);
    if (!result.ok) return fail(c, result.error);
    return c.json({ status: result.status });
  },
);

/** Whether this compagnia's searches for players push to the caller's devices. */
groups.put("/:slug/lfg-push", requireAuth, zValidator("json", z.object({ on: z.boolean() }), invalid), async (c) => {
  const found = await load(c);
  if (!found) return fail(c, "group_not_found");
  const problem = membershipProblem(found.mine);
  if (problem) return fail(c, problem);
  await c.env.db
    .prepare("UPDATE group_members SET lfg_push = ? WHERE group_id = ? AND player_id = ?")
    .bind(c.req.valid("json").on ? 1 : 0, found.g.id, c.var.playerId)
    .run();
  return c.json({ on: c.req.valid("json").on });
});

/** Site admins (ADMIN_EMAILS) remove outright, for fakes no vote would reach. */
groups.post("/:slug/members/:playerId/remove", requireAuth, async (c) => {
  const found = await load(c);
  if (!found) return fail(c, "group_not_found");
  if (!(await isAdmin(c))) return fail(c, "admin_only");
  const result = await adminRemove(c.env.db, found.g.id, c.req.param("playerId"), c.var.playerId!);
  if (!result.ok) return fail(c, result.error);
  return detail(c, found.g);
});

export default groups;

/** Online tables: opening one, and letting a member's phone in. See docs/design/online-matches.md. */
import { Hono, type Context } from "hono";
import { zValidator } from "@hono/zod-validator";
import { z } from "zod";
import type { OnlineTableDTO } from "@maraffometro/shared";
import type { AppEnv } from "../env";
import { PLAYER_HEADER } from "../online/table";
import { getGroup, membership, membershipProblem, toGroupRef } from "../services/groups";
import { requireAuth, resolveFrontendUrl } from "./auth";
import { fail } from "./errors";
import { invalid } from "./validation";

const online = new Hono<AppEnv>();
online.use("*", requireAuth);

const tableOf = (c: Context<AppEnv>, id: string) => c.env.TABLES.get(c.env.TABLES.idFromName(id));

/** The table in the path and its compagnia; null for an id we never gave out. */
async function findTable(c: Context<AppEnv>, id: string) {
  if (!z.uuid().safeParse(id).success) return null;
  const about = await tableOf(c, id).about();
  const group = about && (await getGroup(c.env.db, about.groupId));
  return group ? { ...about, group } : null;
}

online.post("/", zValidator("json", z.object({ groupId: z.string() }), invalid), async (c) => {
  const { groupId } = c.req.valid("json");
  const me = c.var.playerId!;
  if (!(await getGroup(c.env.db, groupId))) return fail(c, "group_not_found");
  const problem = membershipProblem(await membership(c.env.db, groupId, me));
  if (problem) return fail(c, problem);
  const id = crypto.randomUUID();
  await tableOf(c, id).open(id, groupId, me);
  return c.json({ id }, 201);
});

online.get("/:id", async (c) => {
  const id = c.req.param("id");
  const table = await findTable(c, id);
  if (!table) return fail(c, "online_not_found");
  const { group, others, over } = table;
  const member = (await membership(c.env.db, group.id, c.var.playerId!)) === "member";
  return c.json<OnlineTableDTO>({ id, group: toGroupRef(group), member, others, over });
});

online.get("/:id/socket", async (c) => {
  if (c.req.header("upgrade")?.toLowerCase() !== "websocket") return fail(c, "invalid_request");
  // Browsers let any site open a socket here with the player's cookie: only ours may.
  if (c.req.header("origin") !== resolveFrontendUrl(c.env)) return fail(c, "invalid_request");
  const id = c.req.param("id");
  const table = await findTable(c, id);
  if (!table) return fail(c, "online_not_found");
  const problem = membershipProblem(await membership(c.env.db, table.group.id, c.var.playerId!));
  if (problem) return fail(c, problem);
  const headers = new Headers(c.req.raw.headers);
  headers.set(PLAYER_HEADER, c.var.playerId!);
  return tableOf(c, id).fetch(new Request(c.req.raw, { headers }));
});

export default online;

import type { Context } from "hono";
import type { AppEnv } from "../env";
import { getPlayer } from "../services/players";

/** Whether the caller is one of the site admins named in ADMIN_EMAILS. */
export async function isAdmin(c: Context<AppEnv>): Promise<boolean> {
  if (!c.var.playerId || !c.env.ADMIN_EMAILS) return false;
  const me = await getPlayer(c.env.db, c.var.playerId);
  const admins = c.env.ADMIN_EMAILS.split(",").map((e) => e.trim().toLowerCase());
  return !!me?.email && admins.includes(me.email.toLowerCase());
}

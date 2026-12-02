/**
 * This device's push subscription. Which compagnie may call the player is a
 * membership setting: PUT /groups/:slug/lfg-push.
 */
import { Hono } from "hono";
import { zValidator } from "@hono/zod-validator";
import { z } from "zod";
import type { AppEnv } from "../env";
import { requireAuth } from "./auth";
import { fail } from "./errors";
import { invalid } from "./validation";
import { deleteSubscription, saveSubscription, vapidKeys } from "../services/push";

const push = new Hono<AppEnv>();

const endpoint = z.url({ protocol: /^https$/ }).max(1000);
const subscriptionSchema = z.object({
  endpoint,
  keys: z.object({ p256dh: z.string().min(80).max(100), auth: z.string().min(16).max(40) }),
});

/** What the browser subscribes with. */
push.get("/key", (c) => {
  const vapid = vapidKeys(c.env);
  return vapid ? c.json({ publicKey: vapid.publicKey }) : fail(c, "push_unavailable");
});

push.put("/subscription", requireAuth, zValidator("json", subscriptionSchema, invalid), async (c) => {
  const { endpoint, keys } = c.req.valid("json");
  await saveSubscription(c.env.db, c.var.playerId!, { endpoint, ...keys });
  return c.json({ ok: true });
});

push.delete("/subscription", requireAuth, zValidator("json", z.object({ endpoint }), invalid), async (c) => {
  await deleteSubscription(c.env.db, c.var.playerId!, c.req.valid("json").endpoint);
  return c.json({ ok: true });
});

export default push;

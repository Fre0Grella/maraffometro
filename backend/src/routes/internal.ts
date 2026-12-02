/**
 * Calls this Worker makes to itself (the SELF binding). Not under /api, so
 * the Pages proxy never forwards anything here, and each call must also carry
 * the token derived from the Worker's own secret.
 */
import { Hono } from "hono";
import type { AppEnv } from "../env";
import { fail } from "./errors";
import { batchToken, sendBatch, type PushBatch } from "../services/push";

const internal = new Hono<AppEnv>();

internal.use("*", async (c, next) => {
  if (c.req.header("authorization") !== `Bearer ${await batchToken(c.env)}`) return fail(c, "not_found");
  await next();
});

/** One batch of pushes, in a call of its own. */
internal.post("/push", async (c) => {
  await sendBatch(c.env, await c.req.json<PushBatch>());
  return c.json({ ok: true });
});

export default internal;

import type { Context } from "hono";

/**
 * Work that may finish after the answer is sent, such as pushes to phones.
 * Outside a Worker (the tests) there is no execution context, so it is
 * awaited instead, and its effects can be checked.
 */
export async function inBackground(c: Context, work: Promise<unknown>): Promise<void> {
  const logged = work.catch((e) => console.error("[background]", e));
  let ctx: { waitUntil(p: Promise<unknown>): void } | undefined;
  try {
    ctx = c.executionCtx;
  } catch {
    ctx = undefined;
  }
  if (ctx) ctx.waitUntil(logged);
  else await logged;
}

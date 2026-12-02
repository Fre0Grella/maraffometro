/**
 * Push subscriptions and sending to players. The protocol itself is in
 * push/webpush.ts; this is who gets what, and forgetting dead subscriptions.
 */
import type { Bindings } from "../env";
import { sendPush, type PushOptions, type PushSubscriptionKeys, type VapidKeys } from "../push/webpush";

/** What the service worker shows (frontend/public/push-sw.js reads it). */
export interface PushMessage {
  title: string;
  body: string;
  /** A later message with the same tag replaces this one on the phone. */
  tag: string;
  /** The app page a tap opens. */
  url: string;
}

/** The VAPID keys, or null when this deployment has none. */
export function vapidKeys(env: Bindings): VapidKeys | null {
  if (!env.VAPID_PUBLIC_KEY || !env.VAPID_PRIVATE_KEY) return null;
  // The app's own address as contact: no e-mail address goes to the push services.
  return { publicKey: env.VAPID_PUBLIC_KEY, privateKey: env.VAPID_PRIVATE_KEY, subject: env.FRONTEND_URL };
}

export async function saveSubscription(db: D1Database, playerId: string, sub: PushSubscriptionKeys): Promise<void> {
  // The same browser signed in as someone else now belongs to them.
  await db
    .prepare(
      `INSERT INTO push_subscriptions (endpoint, player_id, p256dh, auth) VALUES (?1, ?2, ?3, ?4)
       ON CONFLICT (endpoint) DO UPDATE SET player_id = ?2, p256dh = ?3, auth = ?4`,
    )
    .bind(sub.endpoint, playerId, sub.p256dh, sub.auth)
    .run();
}

export async function deleteSubscription(db: D1Database, playerId: string, endpoint: string): Promise<void> {
  await db.prepare("DELETE FROM push_subscriptions WHERE endpoint = ? AND player_id = ?").bind(endpoint, playerId).run();
}

/** CPU a Worker call gets on the free plan. */
const CPU_BUDGET_MS = 10;
/** What a batch call costs before any push: start-up, one D1 query, JSON (production reads: 1–6 ms). */
const CALL_OVERHEAD_MS = 4;
/** One push: encryption and VAPID signature (test/push.bench.ts: 1.7 ms mean, 3.7 ms p99). */
const PUSH_COST_MS = 2;

/**
 * Pushes per Worker call, from the measurements above: (10 − 4) / 2 = 3.
 * More calls cost nothing that matters (100k a day on the free plan), so
 * this errs small. Re-measure with `npm run bench -w backend` and `wrangler
 * tail` (cpuTime) before changing it.
 */
export const PUSH_BATCH_SIZE = Math.max(1, Math.floor((CPU_BUDGET_MS - CALL_OVERHEAD_MS) / PUSH_COST_MS));

/** Where a batch is sent when the Worker calls itself; only that binding reaches it. */
export const PUSH_BATCH_PATH = "/internal/push";

export interface PushBatch {
  subscriptions: PushSubscriptionKeys[];
  message: PushMessage;
  options: PushOptions;
}

/**
 * Proves a batch comes from this Worker: derived from its own secret, so
 * nothing outside can ask it to send pushes.
 */
export async function batchToken(env: Bindings): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`push-batch:${env.JWT_SECRET}`));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/**
 * Sends `message` to every device of every player in `playerIds`. Every
 * batch, even a single one, goes to a separate call of this Worker (the SELF
 * binding), so each has its own CPU budget: the request that triggers the
 * pushes already costs 9–18 ms in production on its own. Without that
 * binding (tests, local development) the batches go one after another here.
 */
export async function pushToPlayers(
  env: Bindings,
  playerIds: string[],
  message: PushMessage,
  options: PushOptions,
): Promise<void> {
  if (!vapidKeys(env) || playerIds.length === 0) return;
  const { results } = await env.db
    .prepare("SELECT endpoint, p256dh, auth FROM push_subscriptions WHERE player_id IN (SELECT value FROM json_each(?))")
    .bind(JSON.stringify(playerIds))
    .all<PushSubscriptionKeys>();
  const batches: PushBatch[] = [];
  for (let i = 0; i < results.length; i += PUSH_BATCH_SIZE) {
    batches.push({ subscriptions: results.slice(i, i + PUSH_BATCH_SIZE), message, options });
  }
  if (!env.SELF) {
    for (const batch of batches) await sendBatch(env, batch);
    return;
  }
  const token = await batchToken(env);
  await Promise.all(
    batches.map(async (batch) => {
      const res = await env.SELF!.fetch(`https://self${PUSH_BATCH_PATH}`, {
        method: "POST",
        headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
        body: JSON.stringify(batch),
      });
      if (!res.ok) console.warn("[push] batch refused", res.status);
    }),
  );
}

/**
 * Sends one batch. A subscription the push service says is gone (404, 410)
 * is deleted; any other failure is logged and dropped: a push is a
 * courtesy, never a record.
 */
export async function sendBatch(env: Bindings, batch: PushBatch): Promise<void> {
  const vapid = vapidKeys(env);
  if (!vapid) return;
  const payload = JSON.stringify(batch.message);
  const authorizations = new Map<string, Promise<string>>();
  const gone: string[] = [];
  await Promise.all(
    batch.subscriptions.map(async (sub) => {
      try {
        const status = await sendPush(sub, payload, vapid, batch.options, authorizations);
        if (status === 404 || status === 410) gone.push(sub.endpoint);
        else if (status >= 400) console.warn("[push] refused", status, new URL(sub.endpoint).origin);
      } catch (e) {
        console.warn("[push] failed", e);
      }
    }),
  );
  if (gone.length) {
    await env.db
      .prepare("DELETE FROM push_subscriptions WHERE endpoint IN (SELECT value FROM json_each(?))")
      .bind(JSON.stringify(gone))
      .run();
  }
}

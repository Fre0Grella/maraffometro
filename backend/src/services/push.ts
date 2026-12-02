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

/**
 * Sends `message` to every device of every player in `playerIds`. A
 * subscription the push service says is gone (404, 410) is deleted; any
 * other failure is logged and dropped: a push is a courtesy, never a record.
 */
export async function pushToPlayers(
  env: Bindings,
  playerIds: string[],
  message: PushMessage,
  options: PushOptions,
): Promise<void> {
  const vapid = vapidKeys(env);
  if (!vapid || playerIds.length === 0) return;
  const { results } = await env.db
    .prepare("SELECT endpoint, p256dh, auth FROM push_subscriptions WHERE player_id IN (SELECT value FROM json_each(?))")
    .bind(JSON.stringify(playerIds))
    .all<PushSubscriptionKeys>();
  const payload = JSON.stringify(message);
  const authorizations = new Map<string, Promise<string>>();
  const gone: string[] = [];
  await Promise.all(
    results.map(async (sub) => {
      try {
        const status = await sendPush(sub, payload, vapid, options, authorizations);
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

/**
 * The bell. Notifications are rows the app reads with a plain GET, polled; a
 * player sees their own and marks them read.
 */
import type { NotificationDTO, NotificationType, NotificationsDTO } from "@maraffometro/shared";
import { playersById, toPlayerDTO } from "./players";

/** What a notification points at: a match, or a compagnia and maybe one of its members. */
export interface NotificationSubject {
  matchId?: string | null;
  groupId?: string | null;
  targetId?: string | null;
  actorId?: string | null;
}

/** One statement that notifies every player in `to`, for use inside a batch. */
export function notify(db: D1Database, to: string[], type: NotificationType, about: NotificationSubject): D1PreparedStatement {
  const rows = to.map((player) => ({ id: crypto.randomUUID(), player }));
  return db
    .prepare(
      `INSERT INTO notifications (id, player_id, type, match_id, group_id, target_id, actor_id)
       SELECT json_extract(value, '$.id'), json_extract(value, '$.player'), ?1, ?2, ?3, ?4, ?5 FROM json_each(?6)`,
    )
    .bind(
      type,
      about.matchId ?? null,
      about.groupId ?? null,
      about.targetId ?? null,
      about.actorId ?? null,
      JSON.stringify(rows),
    );
}

interface NotificationRow {
  id: string;
  type: NotificationType;
  match_id: string | null;
  actor_id: string | null;
  target_id: string | null;
  created_at: string;
  read_at: string | null;
  played_at: string | null;
  group_id: string | null;
  group_slug: string | null;
  group_name: string | null;
}

export async function listNotifications(db: D1Database, playerId: string, limit = 50): Promise<NotificationsDTO> {
  const [rows, unread] = await db.batch([
    db
      .prepare(
        `SELECT n.id, n.type, n.match_id, n.actor_id, n.target_id, n.created_at, n.read_at, m.played_at,
                g.id AS group_id, g.slug AS group_slug, g.name AS group_name
           FROM notifications n
           LEFT JOIN matches m ON m.id = n.match_id
           LEFT JOIN groups g ON g.id = n.group_id
          WHERE n.player_id = ? ORDER BY n.created_at DESC LIMIT ?`,
      )
      .bind(playerId, limit),
    db.prepare("SELECT COUNT(*) AS n FROM notifications WHERE player_id = ? AND read_at IS NULL").bind(playerId),
  ]);
  const items = rows!.results as NotificationRow[];
  const people = await playersById(
    db,
    items.flatMap((n) => [n.actor_id, n.target_id]).filter((id): id is string => id !== null),
  );
  const person = (id: string | null) => (id && people.has(id) ? toPlayerDTO(people.get(id)!) : null);
  return {
    unread: (unread!.results[0] as { n: number }).n,
    items: items.map(
      (n): NotificationDTO => ({
        id: n.id,
        type: n.type,
        createdAt: n.created_at,
        read: n.read_at !== null,
        actor: person(n.actor_id),
        match: n.match_id && n.played_at ? { id: n.match_id, playedAt: n.played_at } : null,
        group: n.group_id ? { id: n.group_id, slug: n.group_slug!, name: n.group_name! } : null,
        target: person(n.target_id),
      }),
    ),
  };
}

/** Marks the given notifications read, or all of them when `ids` is omitted. */
export async function markRead(db: D1Database, playerId: string, ids?: string[]): Promise<void> {
  const now = new Date().toISOString();
  if (!ids) {
    await db
      .prepare("UPDATE notifications SET read_at = ? WHERE player_id = ? AND read_at IS NULL")
      .bind(now, playerId)
      .run();
    return;
  }
  if (ids.length === 0) return;
  await db
    .prepare(
      `UPDATE notifications SET read_at = ?1
        WHERE player_id = ?2 AND read_at IS NULL AND id IN (SELECT value FROM json_each(?3))`,
    )
    .bind(now, playerId, JSON.stringify(ids))
    .run();
}

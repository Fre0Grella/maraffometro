/**
 * Matches in progress, as their scorekeepers' phones last reported them.
 * Display only: the finished match still goes through POST /matches.
 * See docs/design/live-matches.md.
 */
import type { LiveMatchDTO, LiveMatchSubmitDTO, LiveSnapshotDTO, PlayerDTO } from "@maraffometro/shared";
import { playersById, toPlayerDTO } from "./players";

/** A hand takes about five minutes: no news for this long means the phone lost signal. */
export const LIVE_STALE_MS = 15 * 60_000;
/** Rows this old are deleted, not just hidden. */
const LIVE_FORGET_MS = 24 * 3600_000;

interface LiveRow {
  id: string;
  group_id: string;
  recorder_id: string;
  seats: string;
  snapshot: string;
  started_at: string;
  updated_at: string;
}

const freshSince = (now: number) => new Date(now - LIVE_STALE_MS).toISOString();

/**
 * Stores the latest snapshot of match `id`. Refused when someone else
 * already reports that match.
 */
export async function reportLive(
  db: D1Database,
  id: string,
  recorderId: string,
  live: LiveMatchSubmitDTO,
  now = Date.now(),
): Promise<"ok" | "not_recorder"> {
  const owner = await db.prepare("SELECT recorder_id FROM live_matches WHERE id = ?").bind(id).first<{ recorder_id: string }>();
  if (owner && owner.recorder_id !== recorderId) return "not_recorder";
  const snapshot: LiveSnapshotDTO = { setsWon: live.setsWon, current: live.current, hands: live.hands };
  const at = new Date(now).toISOString();
  await db.batch([
    db
      .prepare(
        `INSERT INTO live_matches (id, group_id, recorder_id, seats, snapshot, started_at, updated_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)
         ON CONFLICT (id) DO UPDATE SET group_id = ?2, seats = ?4, snapshot = ?5, updated_at = ?7`,
      )
      .bind(id, live.groupId, recorderId, JSON.stringify(live.seats), JSON.stringify(snapshot), live.playedAt, at),
    db.prepare("DELETE FROM live_matches WHERE updated_at < ?").bind(new Date(now - LIVE_FORGET_MS).toISOString()),
  ]);
  return "ok";
}

/** The match ended: recorded, or discarded by its scorekeeper. */
export function endLive(db: D1Database, id: string, recorderId: string): D1PreparedStatement {
  return db.prepare("DELETE FROM live_matches WHERE id = ? AND recorder_id = ?").bind(id, recorderId);
}

/** The compagnia's matches in progress, most recently updated first. */
export async function listLive(db: D1Database, groupId: string, now = Date.now()): Promise<LiveMatchDTO[]> {
  const { results } = await db
    .prepare("SELECT * FROM live_matches WHERE group_id = ? AND updated_at >= ? ORDER BY updated_at DESC")
    .bind(groupId, freshSince(now))
    .all<LiveRow>();
  const rows = results.map((r) => ({ ...r, seatIds: JSON.parse(r.seats) as string[] }));
  const people = await playersById(
    db,
    rows.flatMap((r) => [...r.seatIds, r.recorder_id]),
  );
  return rows.flatMap((r): LiveMatchDTO[] => {
    const seats = r.seatIds.map((id) => people.get(id));
    const recorder = people.get(r.recorder_id);
    // A seat whose player is gone (a guest claimed since): nothing sensible to show.
    if (!recorder || seats.some((p) => !p)) return [];
    return [
      {
        id: r.id,
        groupId: r.group_id,
        seats: seats.map((p) => toPlayerDTO(p!)) as [PlayerDTO, PlayerDTO, PlayerDTO, PlayerDTO],
        recorder: toPlayerDTO(recorder),
        startedAt: r.started_at,
        updatedAt: r.updated_at,
        ...(JSON.parse(r.snapshot) as LiveSnapshotDTO),
      },
    ];
  });
}

/** Everyone at a table right now, in any compagnia: they can't come and play. */
export async function playersAtATable(db: D1Database, now = Date.now()): Promise<Set<string>> {
  const { results } = await db
    .prepare(
      `SELECT DISTINCT s.value AS id FROM live_matches l, json_each(l.seats) s WHERE l.updated_at >= ?`,
    )
    .bind(freshSince(now))
    .all<{ id: string }>();
  return new Set(results.map((r) => r.id));
}

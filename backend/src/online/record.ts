import { scoreSet, scoreMatch, type TableState } from "@maraffometro/shared";
import { endLive, reportLive } from "../services/live";
import { getMatchRow, insertMatch } from "../services/matches";
import { recomputeRatings } from "../services/ratings";

type FourSeats = [string, string, string, string];

/**
 * Puts a finished table in the history and the ranking. Safe to repeat: the
 * match has the table's id, and a refit gives the same ratings.
 */
export async function recordTable(db: D1Database, s: TableState): Promise<void> {
  const seats = s.seats as FourSeats;
  if (!(await getMatchRow(db, s.id))) {
    const match = { id: s.id, playedAt: s.startedAt!, seats, sets: s.sets };
    await insertMatch(db, match, s.openerId, s.groupId, [endLive(db, s.id, s.openerId)], true);
  }
  await recomputeRatings(db, s.groupId, { id: s.id, players: seats });
}

/** Shows the match among those in progress, as the scorekeeper's phone does for one at a real table. */
export async function showLive(db: D1Database, s: TableState): Promise<void> {
  const set = s.sets.at(-1)!;
  const { score, winner } = scoreSet(set);
  await reportLive(db, s.id, s.openerId, {
    groupId: s.groupId,
    playedAt: s.startedAt!,
    seats: s.seats as FourSeats,
    setsWon: scoreMatch(s).setsWon,
    current: winner === null ? { target: set.target, points: score } : null,
    hands: s.sets.reduce((n, x) => n + x.hands.length, 0),
  });
}

import { DISPLAY_BASE, PROVISIONAL_SETS, type LeaderboardEntryDTO, type Seat, type Team } from "@maraffometro/shared";
import { computeRatings, type RatedResult } from "../rating/weights";
import { toPlayerDTO, type PlayerRow } from "./players";

interface ResultRow {
  match_id: string;
  played_at: string;
  set_index: number | null;
  target: number | null;
  score_a: number | null;
  score_b: number | null;
  winner_team: Team;
  seat: Seat;
  player_id: string;
}

/**
 * Everything a compagnia's ratings are fitted on: every finished set of its
 * matches that were not voided, plus one result per match that was decided
 * over at least two finished sets (a match stopped after one set is just that
 * set).
 */
export async function loadResults(db: D1Database, groupId: string): Promise<RatedResult[]> {
  const { results } = await db
    .prepare(
      `SELECT s.match_id, m.played_at, s.set_index, s.target, s.score_a, s.score_b, s.winner_team, mp.seat, mp.player_id
         FROM match_sets s
         JOIN matches m ON m.id = s.match_id
         JOIN match_players mp ON mp.match_id = s.match_id
        WHERE m.group_id = ?1 AND m.voided_at IS NULL AND s.winner_team IS NOT NULL
       UNION ALL
       SELECT m.id, m.played_at, NULL, NULL, NULL, NULL, m.winner_team, mp.seat, mp.player_id
         FROM matches m
         JOIN match_players mp ON mp.match_id = m.id
        WHERE m.group_id = ?1 AND m.voided_at IS NULL AND m.winner_team IS NOT NULL AND m.sets_won_a + m.sets_won_b >= 2`,
    )
    .bind(groupId)
    .all<ResultRow>();

  const grouped = new Map<string, { row: ResultRow; seats: string[] }>();
  for (const r of results) {
    const key = `${r.match_id}:${r.set_index ?? "match"}`;
    let g = grouped.get(key);
    if (!g) grouped.set(key, (g = { row: r, seats: [] }));
    g.seats[r.seat] = r.player_id;
  }
  return [...grouped.values()].map(({ row, seats }) => ({
    kind: row.set_index === null ? "match" : "set",
    seats: seats as [string, string, string, string],
    winner: row.winner_team,
    score: row.score_a === null ? undefined : [row.score_a, row.score_b!],
    target: row.target ?? undefined,
    playedAt: row.played_at,
    matchId: row.match_id,
  }));
}

/**
 * Refits a compagnia's ratings from its full history and replaces them.
 * Nothing played in another compagnia goes in, so nothing there can move
 * them. When a match was just recorded, also notes what it did to its four
 * players.
 */
export async function recomputeRatings(
  db: D1Database,
  groupId: string,
  recordedMatch?: { id: string; players: string[] },
): Promise<void> {
  const { results: previous } = await db
    .prepare("SELECT player_id, theta, rating FROM ratings WHERE group_id = ?")
    .bind(groupId)
    .all<{ player_id: string; theta: number; rating: number }>();
  const warm = new Map(previous.map((p) => [p.player_id, p.theta]));

  const results = await loadResults(db, groupId);
  const ratings = computeRatings(results, warm);
  const now = new Date().toISOString();

  // One statement per table, whatever the number of players: see insertMatch.
  const rows = [...ratings].map(([id, r]) => ({ id, ...r }));
  const stmts: D1PreparedStatement[] = [
    db.prepare("DELETE FROM ratings WHERE group_id = ?").bind(groupId),
    db
      .prepare(
        `INSERT INTO ratings (group_id, player_id, theta, rating, uncertainty, sets_rated, updated_at)
         SELECT ?3, json_extract(value, '$.id'), json_extract(value, '$.theta'), json_extract(value, '$.rating'), json_extract(value, '$.uncertainty'),
                json_extract(value, '$.setsRated'), ?1
           FROM json_each(?2)`,
      )
      .bind(now, JSON.stringify(rows), groupId),
  ];
  if (recordedMatch) {
    // "Before" is refitted without the match, not read from the stored table:
    // the same numbers normally, but after a change to the formula the shift
    // it brings is not charged to the first match recorded.
    const before = computeRatings(results.filter((r) => r.matchId !== recordedMatch.id), warm);
    const changes = recordedMatch.players
      .filter((id) => ratings.has(id))
      .map((id) => ({ id, before: before.get(id)?.rating ?? DISPLAY_BASE, after: ratings.get(id)!.rating }));
    stmts.push(
      db
        .prepare(
          `INSERT OR REPLACE INTO rating_changes (match_id, player_id, rating_before, rating_after)
           SELECT ?1, json_extract(value, '$.id'), json_extract(value, '$.before'), json_extract(value, '$.after') FROM json_each(?2)`,
        )
        .bind(recordedMatch.id, JSON.stringify(changes)),
    );
  }
  await db.batch(stmts);
}

interface LeaderRow extends PlayerRow {
  rating: number;
  uncertainty: number;
  sets_rated: number;
  sets_won: number;
  matches_played: number;
  matches_won: number;
  last_change: number | null;
}

/**
 * A compagnia's leaderboard. Deleted accounts and removed members are left
 * off it; their results still shaped everyone else's rating.
 */
export async function leaderboard(db: D1Database, groupId: string): Promise<LeaderboardEntryDTO[]> {
  const { results } = await db
    .prepare(
      `SELECT p.*, r.rating, r.uncertainty, r.sets_rated,
         (SELECT COUNT(*) FROM match_sets s JOIN matches m ON m.id = s.match_id
            JOIN match_players mp ON mp.match_id = s.match_id
           WHERE m.group_id = ?1 AND mp.player_id = p.id AND m.voided_at IS NULL AND s.winner_team = mp.team) AS sets_won,
         (SELECT COUNT(*) FROM matches m JOIN match_players mp ON mp.match_id = m.id
           WHERE m.group_id = ?1 AND mp.player_id = p.id AND m.voided_at IS NULL) AS matches_played,
         (SELECT COUNT(*) FROM matches m JOIN match_players mp ON mp.match_id = m.id
           WHERE m.group_id = ?1 AND mp.player_id = p.id AND m.voided_at IS NULL AND m.winner_team = mp.team) AS matches_won,
         (SELECT rc.rating_after - rc.rating_before FROM rating_changes rc JOIN matches m ON m.id = rc.match_id
           WHERE m.group_id = ?1 AND rc.player_id = p.id AND m.voided_at IS NULL ORDER BY m.played_at DESC LIMIT 1) AS last_change
       FROM ratings r JOIN players p ON p.id = r.player_id
      WHERE r.group_id = ?1 AND p.deleted_at IS NULL
        AND NOT EXISTS (SELECT 1 FROM group_members gm
                         WHERE gm.group_id = ?1 AND gm.player_id = p.id AND gm.removed_at IS NOT NULL)
      ORDER BY r.rating DESC`,
    )
    .bind(groupId)
    .all<LeaderRow>();

  // Everyone is ranked from their first finished set; below PROVISIONAL_SETS
  // the position is flagged provisional, and the app shows it as such.
  // definitiveRank counts only the others, for the board that hides them.
  let definitive = 0;
  return results.map((r, i) => {
    const provisional = r.sets_rated < PROVISIONAL_SETS;
    return {
      rank: i + 1,
      definitiveRank: provisional ? null : ++definitive,
      player: toPlayerDTO(r),
      rating: Math.round(r.rating),
      uncertainty: Math.round(r.uncertainty),
      lastChange: r.last_change === null ? null : Math.round(r.last_change),
      provisional,
      setsPlayed: r.sets_rated,
      setsWon: r.sets_won,
      matchesPlayed: r.matches_played,
      matchesWon: r.matches_won,
    };
  });
}

import type { BestSetDTO, GroupRefDTO, PartnerStatDTO, PlayerStatsDTO, Seat, SetTarget, Team } from "@maraffometro/shared";
import { HAND_POINTS } from "@maraffometro/shared";
import { leaderboard } from "./ratings";
import { listMatches } from "./matches";
import { playersById, toPlayerDTO, type PlayerRow } from "./players";

/** Fewer sets than this together and a win rate says more about luck than about the pairing. */
export const MIN_SETS_FOR_RATE = 3;

interface MySeatRow {
  match_id: string;
  seat: Seat;
  team: Team;
  winner_team: Team | null;
}

interface SetSeatRow {
  /** match id and set index: one key per set. */
  k: string;
  match_id: string;
  target: SetTarget;
  score_a: number;
  score_b: number;
  played_at: string;
  winner_team: Team;
  seat: Seat;
  player_id: string;
}

interface HandRow {
  match_id: string;
  mano_seat: Seat;
  points_a: number;
  points_b: number;
  maraffa: 0 | 1;
}

function rate(s: { sets: number; setsWon: number }): number {
  return s.sets === 0 ? 0 : s.setsWon / s.sets;
}

/**
 * A player's numbers over the matches of some compagnie: one (`scope` is its
 * id, and the rating is the one there) or all those the viewer shares with
 * the player (`scope` "all", no rating).
 */
export async function playerStats(
  db: D1Database,
  player: PlayerRow,
  scope: { id: string; groups: GroupRefDTO[] },
  shared: GroupRefDTO[],
): Promise<PlayerStatsDTO> {
  const id = player.id;
  const groupIds = JSON.stringify(scope.groups.map((g) => g.id));
  const inScope = "m.group_id IN (SELECT value FROM json_each(?2))";
  const [mine, sets, hands] = await db.batch([
    db
      .prepare(
        `SELECT mp.match_id, mp.seat, mp.team, m.winner_team FROM match_players mp
           JOIN matches m ON m.id = mp.match_id
          WHERE mp.player_id = ?1 AND m.voided_at IS NULL AND ${inScope}
          ORDER BY m.played_at DESC`,
      )
      .bind(id, groupIds),
    db
      .prepare(
        `SELECT s.match_id || ':' || s.set_index AS k, s.match_id, s.target, s.score_a, s.score_b, m.played_at,
                s.winner_team, mp.seat, mp.player_id FROM match_sets s
           JOIN matches m ON m.id = s.match_id
           JOIN match_players mp ON mp.match_id = s.match_id
          WHERE m.voided_at IS NULL AND s.winner_team IS NOT NULL AND ${inScope}
            AND s.match_id IN (SELECT match_id FROM match_players WHERE player_id = ?1)`,
      )
      .bind(id, groupIds),
    db
      .prepare(
        `SELECT h.match_id, h.mano_seat, h.points_a, h.points_b, h.maraffa FROM hands h
           JOIN matches m ON m.id = h.match_id
          WHERE m.voided_at IS NULL AND ${inScope}
            AND h.match_id IN (SELECT match_id FROM match_players WHERE player_id = ?1)`,
      )
      .bind(id, groupIds),
  ]);
  const myMatches = mine!.results as MySeatRow[];
  const seatIn = new Map(myMatches.map((m) => [m.match_id, m]));

  // Matches and form.
  let matchesWon = 0;
  let matchesDrawn = 0;
  const form: ("W" | "L" | "D")[] = [];
  for (const m of myMatches) {
    const r = m.winner_team === null ? "D" : m.winner_team === m.team ? "W" : "L";
    if (r === "W") matchesWon++;
    if (r === "D") matchesDrawn++;
    if (form.length < 10) form.push(r);
  }

  // Sets, partners, opponents. Each set comes back once per seat; group them.
  const setsBy = new Map<string, { winner: Team; seats: string[]; row: SetSeatRow }>();
  for (const r of sets!.results as SetSeatRow[]) {
    let g = setsBy.get(r.k);
    if (!g) setsBy.set(r.k, (g = { winner: r.winner_team, seats: [], row: r }));
    g.seats[r.seat] = r.player_id;
  }

  let setsPlayed = 0;
  let setsWon = 0;
  const partners = new Map<string, { sets: number; setsWon: number }>();
  const opponents = new Map<string, { sets: number; setsWon: number }>();
  const bump = (map: typeof partners, pid: string, won: boolean) => {
    const s = map.get(pid) ?? { sets: 0, setsWon: 0 };
    s.sets++;
    if (won) s.setsWon++;
    map.set(pid, s);
  };
  let bestSet: BestSetDTO | null = null;
  for (const { winner, seats, row } of setsBy.values()) {
    const mySeat = seats.indexOf(id);
    if (mySeat < 0) continue;
    const myTeam = (mySeat % 2) as Team;
    const won = winner === myTeam;
    setsPlayed++;
    if (won) setsWon++;
    if (won) {
      const score: [number, number] = myTeam === 0 ? [row.score_a, row.score_b] : [row.score_b, row.score_a];
      const margin = score[0] - score[1];
      // Widest margin wins; on a tie, the earlier set keeps the record.
      if (!bestSet || margin > bestSet.margin || (margin === bestSet.margin && row.played_at < bestSet.playedAt)) {
        bestSet = { matchId: row.match_id, playedAt: row.played_at, target: row.target, score, margin };
      }
    }
    bump(partners, seats[(mySeat + 2) % 4]!, won);
    bump(opponents, seats[(mySeat + 1) % 4]!, won);
    bump(opponents, seats[(mySeat + 3) % 4]!, won);
  }

  // Hands: maraffas and the di mano / fuori mano averages.
  let handsPlayed = 0;
  let maraffas = 0;
  let maraffasAgainst = 0;
  let elevenZero = 0;
  let fourteenZero = 0;
  const mano = { hands: 0, points: 0 };
  const fuori = { hands: 0, points: 0 };
  for (const h of hands!.results as HandRow[]) {
    const me = seatIn.get(h.match_id);
    if (!me) continue;
    handsPlayed++;
    const myPoints = me.team === 0 ? h.points_a : h.points_b;
    const acc = h.mano_seat % 2 === me.team ? mano : fuori;
    acc.hands++;
    acc.points += myPoints;
    if (h.maraffa && h.mano_seat === me.seat) maraffas++;
    else if (h.maraffa && h.mano_seat % 2 !== me.team) maraffasAgainst++;
    // A whitewash: the pair took all eleven and the others nothing at all.
    const theirPoints = me.team === 0 ? h.points_b : h.points_a;
    const oursMaraffa = h.maraffa === 1 && h.mano_seat % 2 === me.team;
    if (myPoints === HAND_POINTS && theirPoints === 0) {
      if (oursMaraffa) fourteenZero++;
      else if (!h.maraffa) elevenZero++;
    }
  }

  const people = await playersById(db, [...partners.keys(), ...opponents.keys()]);
  const stat = (pid: string, s: { sets: number; setsWon: number }): PartnerStatDTO => ({
    player: toPlayerDTO(people.get(pid)!),
    ...s,
  });
  const entries = [...partners.entries()];
  const best = entries.sort((a, b) => b[1].setsWon - a[1].setsWon || rate(b[1]) - rate(a[1]))[0];
  const qualified = entries.filter(([, s]) => s.sets >= MIN_SETS_FOR_RATE);
  const worst = qualified.sort((a, b) => rate(a[1]) - rate(b[1]) || b[1].sets - a[1].sets)[0];
  const nemesis = [...opponents.entries()]
    .filter(([, s]) => s.sets >= MIN_SETS_FOR_RATE)
    .sort((a, b) => rate(a[1]) - rate(b[1]) || b[1].sets - a[1].sets)[0];

  const board = scope.id === "all" ? [] : await leaderboard(db, scope.id);
  return {
    player: toPlayerDTO(player),
    scope: scope.id,
    groups: shared,
    leaderboard: board.find((e) => e.player.id === id) ?? null,
    matchesPlayed: myMatches.length,
    matchesWon,
    matchesDrawn,
    setsPlayed,
    setsWon,
    handsPlayed,
    maraffas,
    maraffasAgainst,
    elevenZero,
    fourteenZero,
    bestSet,
    avgPointsMano: mano.hands ? mano.points / mano.hands : null,
    avgPointsFuoriMano: fuori.hands ? fuori.points / fuori.hands : null,
    bestPartner: best ? stat(best[0], best[1]) : null,
    // Only worth naming when it is a different person from the best one.
    worstPartner: worst && worst[0] !== best?.[0] ? stat(worst[0], worst[1]) : null,
    nemesis: nemesis && rate(nemesis[1]) < 0.5 ? stat(nemesis[0], nemesis[1]) : null,
    form,
    recentMatches: await listMatches(db, { groupIds: scope.groups.map((g) => g.id), playerId: id, limit: 10 }),
  };
}

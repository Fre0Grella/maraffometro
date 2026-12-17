/**
 * "Perché questi punti?": why each player's rating moved in one match, worked
 * out by the code and said in plain Italian, no formulas. It opens with what
 * kind of result it was (a surprise, the expected one, sets that cancel out,
 * a draw), adds what weighed on it (a margin, the match bonus, a newcomer),
 * gives everyone's points, and explains concretely, with the players' own
 * record, why two partners got different points. The /formula page is the
 * formal version; docs/ranking.md the reasons behind it.
 */
import {
  DISPLAY_BASE,
  DISPLAY_SCALE,
  MATCH_WEIGHT,
  PRIOR_SD,
  PROVISIONAL_SETS,
  TARGET_WEIGHT,
  marginWeight,
  pairsOf,
  teamOfSeat,
  type MatchDetailDTO,
  type PlayerDTO,
  type Seat,
  type Team,
} from "@maraffometro/shared";
import { computeRatings, type RatedResult } from "../rating/weights";
import { loadResults } from "./ratings";

/** What the summary needs beyond the match itself, as it stood just before it. */
export interface SummaryContext {
  /** Finished sets each player had in the compagnia. */
  setsBefore: Map<string, number>;
  /** Each player's ±; a newcomer isn't in it. */
  sd: Map<string, number>;
  /** The compagnia's finished sets, for the players' records with each other. */
  pastSets: RatedResult[];
}

/** Partners' points this far apart get a reason. */
const APART = 3;

const signed = (n: number) => `${n >= 0 ? "+" : "−"}${Math.abs(n)}`;
const names = (players: PlayerDTO[]) => players.map((p) => p.name).join(" e ");
const score = (s: { score: [number, number] }) => `${Math.max(...s.score)}–${Math.min(...s.score)}`;
const gap = (s: { score: [number, number] }) => Math.abs(s.score[0] - s.score[1]);

/** How a set with this margin weight compares with a close win (only said from 1.4 up). */
function times(w: number): string {
  if (w >= 1.9) return "il doppio di una vittoria tirata";
  if (w >= 1.65) return "quasi il doppio di una vittoria tirata";
  return "il 50% in più di una vittoria tirata";
}

export function pointsSummary(m: MatchDetailDTO, ctx: SummaryContext): string[] {
  const pairs = pairsOf(m.seats);
  const change = new Map(m.ratingChanges.map((c) => [c.playerId, c]));
  const delta = (id: string) => {
    const c = change.get(id);
    return c ? c.after - c.before : 0;
  };
  const sdOf = (id: string) => (ctx.sd.get(id) ?? PRIOR_SD * DISPLAY_SCALE) / DISPLAY_SCALE;
  const before = (id: string) => change.get(id)?.before ?? DISPLAY_BASE;
  const strength = (t: Team) => pairs[t].reduce((sum, p) => sum + before(p.id), 0);
  // Bradley–Terry on the Elo scale: the chance pair A wins a set, as the ratings stood before.
  const pA = 1 / (1 + Math.exp(-(strength(0) - strength(1)) / DISPLAY_SCALE));
  const chance = (t: Team) => (t === 0 ? pA : 1 - pA);
  const favourite: Team | null = Math.abs(pA - 0.5) < 0.03 ? null : pA > 0.5 ? 0 : 1;

  // What each result pushed, towards the pair that won it: its weight times how unexpected it was.
  const finished = m.sets.map((s, i) => ({ ...s, n: i + 1 })).filter((s) => s.winner !== null) as (MatchDetailDTO["sets"][number] & {
    n: number;
    winner: Team;
  })[];
  if (!finished.length) return ["Nessun set è finito: per la classifica la partita non conta."];
  const pushes = finished.map((s) => {
    const margin = marginWeight(s.score, s.target);
    const weight = (TARGET_WEIGHT[s.target] ?? 1) * margin;
    return { ...s, margin, weight, push: weight * (1 - chance(s.winner)) };
  });
  const bonus = m.winner !== null && finished.length >= 2 ? MATCH_WEIGHT * (1 - chance(m.winner)) : 0;
  const towardA =
    pushes.reduce((sum, s) => sum + (s.winner === 0 ? s.push : -s.push), 0) + (m.winner === 0 ? bonus : -bonus);
  const gainer: Team = towardA >= 0 ? 0 : 1;
  // One Newton step from where everyone stood: the match also makes the system surer of all four, which damps the move.
  const varSum = m.seats.reduce((sum, p) => sum + sdOf(p.id) ** 2, 0);
  const info = (pushes.reduce((sum, s) => sum + s.weight, 0) + (bonus > 0 ? MATCH_WEIGHT : 0)) * pA * (1 - pA);
  const direct = new Map(
    pairs.flatMap((pair, t) =>
      pair.map((p) => [p.id, (DISPLAY_SCALE * sdOf(p.id) ** 2 * (t === 0 ? towardA : -towardA)) / (1 + info * varSum)] as const),
    ),
  );
  const heavy = pushes.filter((s) => s.margin >= 1.4).sort((x, y) => y.margin - x.margin)[0];
  const lines: string[] = [];

  // What kind of result it was.
  const single = finished.length === 1;
  const winner: Team | null = single ? finished[0]!.winner : m.winner;
  if (winner === null) {
    lines.push(`Pareggio ${m.setsWon[0]}–${m.setsWon[1]}: i set si compensano e i punti si muovono poco.`);
  } else {
    const result = `${names(pairs[winner])} battono ${names(pairs[(1 - winner) as Team])} ${single ? score(finished[0]!) : `${Math.max(...m.setsWon)}–${Math.min(...m.setsWon)}`}`;
    const pct = Math.round(chance(winner) * 100);
    lines.push(
      favourite === null
        ? `${result}. Prima della partita le coppie erano alla pari: né sorpresa né risultato scontato.`
        : Math.abs(pct - 50) < 10
          ? `${result}. Il sistema dava loro il ${pct}% a set: quasi alla pari.`
          : winner === favourite
            ? `Vincono i favoriti: ${result}. Il sistema dava loro il ${pct}% a set, quindi era il risultato atteso: vale meno di una sorpresa.`
            : `Sorpresa, vincono gli sfavoriti: ${result}. Il sistema dava loro solo il ${pct}% a set: una sorpresa sposta più punti di un risultato atteso.`,
    );
  }

  // Sets that went the other way eat into what the winners gained.
  let heavySaid = false;
  const against = pushes.filter((s) => s.winner !== gainer);
  if (winner !== null && !single && against.length) {
    const forGainer = pushes.filter((s) => s.winner === gainer).reduce((sum, s) => sum + s.push, 0) + (m.winner === gainer ? bonus : 0);
    const heaviest = against.reduce((x, y) => (y.push > x.push ? y : x));
    const share = against.reduce((sum, s) => sum + s.push, 0) / forGainer;
    heavySaid = heavy?.n === heaviest.n;
    const margin = heavySaid ? ` (un distacco di ${gap(heaviest)}, che conta ${times(heaviest.margin)})` : "";
    lines.push(
      `Il ${heaviest.n}° set, vinto da ${names(pairs[heaviest.winner])} ${score(heaviest)}${margin}, ${
        share >= 0.9
          ? `ha annullato i set vinti da ${names(pairs[gainer])}: resta pochissimo.`
          : share >= 0.6
            ? `ha quasi annullato i set vinti da ${names(pairs[gainer])}: resta poco.`
            : `si è mangiato una parte dei punti di ${names(pairs[gainer])}.`
      }`,
    );
  }
  if (heavy && !heavySaid) {
    lines.push(`${single ? "Il set" : `Il ${heavy.n}° set`} è finito ${score(heavy)}: un distacco di ${gap(heavy)} conta ${times(heavy.margin)}.`);
  } else if (!heavy && single && finished[0]!.target !== 41) {
    const short = finished[0]!.target < 41;
    lines.push(`Un set a ${finished[0]!.target} pesa un po' ${short ? "meno" : "di più"} di uno a 41: ${short ? "meno mani, più fortuna" : "più mani, meno fortuna"}.`);
  }
  if (bonus > 0) lines.push(`Vincere la partita, oltre ai set, dà qualche punto in più a ${names(pairs[m.winner!])}.`);
  if (m.sets.length > finished.length) lines.push("Il set lasciato a metà non conta per la classifica.");
  for (const p of m.seats) {
    const sets = ctx.setsBefore.get(p.id) ?? 0;
    if (sets >= PROVISIONAL_SETS || !change.has(p.id)) continue;
    lines.push(
      sets === 0
        ? `${p.name} è alla prima partita: il sistema non sa ancora quanto vale, quindi i suoi punti si muovono di più.`
        : `${p.name} ha giocato solo ${sets} set finora: i suoi punti si muovono di più finché il sistema non sa quanto vale.`,
    );
  }

  // Everyone's points, then why two partners got different ones.
  const winnersFirst = winner === 1 ? [...pairs[1], ...pairs[0]] : [...pairs[0], ...pairs[1]];
  lines.push(`Punti: ${winnersFirst.filter((p) => change.has(p.id)).map((p) => `${p.name} ${signed(delta(p.id))}`).join(", ")}.`);
  const residual = (p: PlayerDTO) => delta(p.id) - direct.get(p.id)!;
  for (const [x, y] of pairs) {
    if (!change.has(x.id) || !change.has(y.id) || Math.abs(delta(x.id) - delta(y.id)) < APART) continue;
    const [hi, lo] = delta(x.id) > delta(y.id) ? [x, y] : [y, x];
    const verb = delta(lo.id) >= 0 ? "guadagna più" : delta(hi.id) <= 0 ? "perde meno" : "esce meglio";
    const head = `${hi.name} ${verb} di ${lo.name} (${signed(delta(hi.id))} invece di ${signed(delta(lo.id))})`;
    if (Math.abs(direct.get(hi.id)! - direct.get(lo.id)!) >= Math.abs(residual(hi) - residual(lo))) {
      const [more, less] = Math.abs(direct.get(hi.id)!) > Math.abs(direct.get(lo.id)!) ? [hi, lo] : [lo, hi];
      const sd = (p: PlayerDTO) => Math.round(sdOf(p.id) * DISPLAY_SCALE);
      lines.push(`${head} perché il sistema conosce ${more.name} meno bene (±${sd(more)} contro ±${sd(less)}), quindi lo stesso risultato sposta di più i suoi punti.`);
    } else {
      const p = Math.abs(residual(hi)) >= Math.abs(residual(lo)) ? hi : lo;
      lines.push(`${head} ${record(p, residual(p))}`);
    }
  }
  return lines;

  /**
   * Why re-weighing the past moved `p` by `r`: today's players whose new
   * strength changes the value of p's past sets with them the most.
   */
  function record(p: PlayerDTO, r: number): string {
    const seatOf = new Map(m.seats.map((s, i) => [s.id, i as Seat]));
    const met = (j: string, rivals: boolean) =>
      ctx.pastSets.filter((s) => {
        const ip = s.seats.indexOf(p.id), ij = s.seats.indexOf(j);
        return ip >= 0 && ij >= 0 && (teamOfSeat(ip as Seat) !== teamOfSeat(ij as Seat)) === rivals;
      });
    // A rival who now looks stronger makes p's past sets against them worth more; a partner who does, less.
    const options = m.seats
      .filter((j) => j.id !== p.id && delta(j.id) !== 0)
      .flatMap((j) => [true, false].map((rivals) => ({ j, rivals, n: met(j.id, rivals).length, up: delta(j.id) > 0 })))
      .filter((o) => o.n > 0 && (o.rivals === o.up) === r > 0)
      .sort((a, b) => b.n * Math.abs(delta(b.j.id)) - a.n * Math.abs(delta(a.j.id)));
    const top = options[0];
    if (!top) return `per via delle partite passate di ${p.name}, riviste con le forze nuove.`;
    // Today's two rivals in the same role read as one pair ("Sofia e Gioele").
    const group = options.filter((o) => o.rivals === top.rivals && o.up === top.up && teamOfSeat(seatOf.get(o.j.id)!) === teamOfSeat(seatOf.get(top.j.id)!));
    const who = names(group.map((o) => o.j));
    const sets = [...new Set(group.flatMap((o) => met(o.j.id, o.rivals)))];
    const won = sets.filter((s) => s.winner === teamOfSeat(s.seats.indexOf(p.id) as Seat)).length;
    const plural = group.length > 1;
    const now = `Ora che ${who} ${plural ? "risultano" : "risulta"} più ${top.up ? "fort" : "debol"}${plural ? "i" : "e"}`;
    const gives = r > 0 ? `e questo restituisce qualche punto a ${p.name}.` : `e questo toglie qualche punto a ${p.name}.`;
    if (!top.rivals) {
      return `per via delle partite passate di ${p.name}: ha giocato ${sets.length} set in coppia con ${who}. ${now}, il merito delle vittorie fatte insieme va un po' più a ${top.up ? who : p.name}, ${gives}`;
    }
    const wins = won >= sets.length - won;
    const n = wins ? won : sets.length - won;
    const weighs = wins ? (top.up ? "valgono un po' di più" : "valgono un po' meno") : top.up ? "pesano un po' meno" : "pesano un po' di più";
    return `per via delle partite passate di ${p.name}: contro ${who} ha giocato ${sets.length} set, ${wins ? "vincendone" : "perdendone"} ${n}. ${now}, quelle ${n} ${wins ? "vittorie" : "sconfitte"} di ${p.name} ${weighs}, ${gives}`;
  }
}

/** Loads what `pointsSummary` needs beyond the match itself, as it stood just before the match. */
export async function summaryContext(db: D1Database, m: MatchDetailDTO): Promise<SummaryContext> {
  const past = (await loadResults(db, m.groupId)).filter((r) => r.playedAt < m.playedAt && r.matchId !== m.id);
  const before = computeRatings(past);
  return {
    setsBefore: new Map([...before].map(([id, r]) => [id, r.setsRated])),
    sd: new Map([...before].map(([id, r]) => [id, r.uncertainty])),
    pastSets: past.filter((r) => r.kind === "set"),
  };
}

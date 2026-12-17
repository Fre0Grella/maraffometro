/**
 * "Perché questi punti?": why each player's rating moved in one match, worked
 * out by the code and said in plain Italian, no formulas. It ranks the factors
 * that moved the points (who was favoured, sets that cancel out, margins, the
 * match bonus, how well the system already knows each player, the refit of
 * everyone else) and says the ones that mattered. The /formula page is the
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
  type MatchDetailDTO,
  type PlayerDTO,
  type Team,
} from "@maraffometro/shared";
import { computeRatings } from "../rating/weights";
import { loadResults } from "./ratings";

/** What the summary needs beyond the match itself. */
export interface SummaryContext {
  /** Finished sets each seated player had in the compagnia before the match. */
  setsBefore: Map<string, number>;
  /** Each player's ± just before the match; a newcomer isn't in it. */
  sd: Map<string, number>;
}

/** Below this many points a part of a change isn't worth a sentence. */
const NOTABLE = 2;

const signed = (n: number) => `${n >= 0 ? "+" : "−"}${Math.abs(n)}`;
const names = (pair: PlayerDTO[]) => pair.map((p) => p.name).join(" e ");

/** How a set with this margin weight compares with a close win (only said from 1.4 up). */
function times(w: number): string {
  if (w >= 1.9) return "il doppio di una vittoria tirata";
  if (w >= 1.65) return "quasi il doppio di una vittoria tirata";
  return "il 50% in più di una vittoria tirata";
}

/** One line per point: the factors first, then one per player. */
export function pointsSummary(m: MatchDetailDTO, ctx: SummaryContext): string[] {
  const pairs = pairsOf(m.seats);
  const change = new Map(m.ratingChanges.map((c) => [c.playerId, c]));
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
  const move = (id: string, evidence: number, inf: number) => (DISPLAY_SCALE * sdOf(id) ** 2 * evidence) / (1 + inf * varSum);

  // A margin that made one set weigh well above a plain one.
  const heavy = pushes.filter((s) => s.margin >= 1.4).sort((x, y) => y.margin - x.margin)[0];
  const marginSaid = () => `un distacco di ${Math.abs(heavy!.score[0] - heavy!.score[1])}, che conta ${times(heavy!.margin)}`;
  let heavySaid = false;

  const lines: string[] = [];

  // Who was expected to win.
  lines.push(
    favourite === null
      ? "Prima della partita le coppie erano alla pari."
      : `I favoriti erano ${names(pairs[favourite])}: ${Math.round(chance(favourite) * 100)}% di vincere ogni set.`,
  );

  // What happened, and what that is worth against what was expected.
  const unfinished = m.sets.length - finished.length;
  if (finished.length === 0) {
    lines.push("Nessun set è finito: per la classifica la partita non conta.");
  } else if (finished.length === 1) {
    const s = pushes[0]!;
    lines.push(
      `Set secco a ${s.target}, vinto da ${names(pairs[s.winner])} ${Math.max(...s.score)}–${Math.min(...s.score)}${
        favourite === null ? "." : s.winner === favourite ? ": hanno vinto i favoriti, cioè il risultato atteso, quindi sposta poco." : ": hanno vinto gli sfavoriti, ed è la sorpresa che sposta di più."
      }`,
    );
  } else {
    const [a, b] = m.setsWon;
    lines.push(
      m.winner === null
        ? `Partita finita in pareggio, ${a}–${b} nei set.`
        : `Partita vinta da ${names(pairs[m.winner])} ${Math.max(a, b)}–${Math.min(a, b)}${
            favourite === null ? "." : m.winner === favourite ? ", da favoriti." : ", da sfavoriti."
          }`,
    );
    // Sets that went the other way eat into what the winners gained.
    const against = pushes.filter((s) => s.winner !== gainer);
    if (against.length) {
      const forGainer = pushes.filter((s) => s.winner === gainer).reduce((sum, s) => sum + s.push, 0) + (m.winner === gainer ? bonus : 0);
      const heaviest = against.reduce((x, y) => (y.push > x.push ? y : x));
      const share = against.reduce((sum, s) => sum + s.push, 0) / forGainer;
      const how = share >= 0.9 ? "quanto" : share >= 0.6 ? "quasi quanto" : share >= 0.35 ? "circa la metà di" : "una parte di";
      heavySaid = heavy?.n === heaviest.n;
      lines.push(
        `Il ${heaviest.n}° set, vinto da ${names(pairs[heaviest.winner])} ${Math.max(...heaviest.score)}–${Math.min(...heaviest.score)}${heavySaid ? ` (${marginSaid()})` : ""}, ${
          against.length > 1 ? "con gli altri set persi " : ""
        }vale ${how} tutto quello che hanno fatto ${names(pairs[gainer])}: i set si compensano e resta poco.`,
      );
    }
  }
  if (unfinished) lines.push("Il set lasciato a metà non conta per la classifica.");

  // The margin, unless already said; or the length of a single set.
  if (heavy && !heavySaid) {
    lines.push(`${finished.length > 1 ? `Il ${heavy.n}° set` : "Il set"} è stato vinto con ${marginSaid()}.`);
  } else if (!heavy && finished.length === 1 && pushes[0]!.target !== 41) {
    lines.push(`Un set a ${pushes[0]!.target} pesa un po' ${pushes[0]!.target < 41 ? "meno" : "di più"} di uno a 41: ${pushes[0]!.target < 41 ? "meno mani, più fortuna" : "più mani, meno fortuna"}.`);
  }
  if (bonus > 0) lines.push(`Vincere la partita, oltre ai set, dà qualche punto in più a ${names(pairs[m.winner!])}.`);

  // How far the system lets a result move someone it already knows.
  const a = m.seats.reduce((sum, p) => sum + sdOf(p.id), 0) / m.seats.length;
  const avg = a * DISPLAY_SCALE;
  // A plain set at even odds, four players at that ±: half a set of evidence, a quarter of information.
  const evenSet = (DISPLAY_SCALE * a * a * 0.5) / (1 + 0.25 * 4 * a * a);
  lines.push(
    `Con un'incertezza di circa ±${Math.round(avg)} il sistema vi conosceva ${avg > 50 ? "ancora poco" : "già bene"}: un set giocato alla pari, vinto o perso, vi sposta di circa ${Math.round(evenSet)} punti in su o in giù.`,
  );

  // One line per player: this match against the refit of everyone else.
  const direct = new Map(pairs.flatMap((pair, t) => pair.map((p) => [p.id, Math.round(move(p.id, t === 0 ? towardA : -towardA, info))] as const)));
  const residual = (id: string) => {
    const c = change.get(id);
    return c ? c.after - c.before - direct.get(id)! : 0;
  };
  if (m.seats.some((p) => Math.abs(residual(p.id)) >= NOTABLE)) {
    lines.push(
      "Non tutto viene da questa partita: ogni partita fa rivedere la forza di tutti, e con le stime nuove cambia anche il valore delle partite giocate prima. Aver battuto qualcuno che ora risulta più debole vale un po' meno; aver perso con qualcuno che ora risulta più forte costa un po' meno.",
    );
  }
  for (const t of [0, 1] as const) {
    for (const p of pairs[t]) {
      const c = change.get(p.id);
      if (!c) continue;
      const delta = c.after - c.before;
      const d = direct.get(p.id)!;
      const parts: string[] = [];
      if (Math.abs(delta - d) < NOTABLE) parts.push(d === 0 ? "la partita l'ha lasciato com'era" : "tutto da questa partita");
      else parts.push(`${signed(d)} da questa partita, ${signed(delta - d)} dalle sue partite passate riviste`);
      const sets = ctx.setsBefore.get(p.id) ?? 0;
      if (sets < PROVISIONAL_SETS) parts.push(sets === 0 ? "era la sua prima partita, quindi si muove di più" : `aveva solo ${sets} set alle spalle, quindi si muove di più`);
      lines.push(`- ${p.name} ${signed(delta)}: ${parts.join("; ")}.`);
    }
    const [x, y] = pairs[t];
    const cx = change.get(x.id), cy = change.get(y.id);
    const dx = direct.get(x.id)!, dy = direct.get(y.id)!;
    const apart = cx && cy && Math.abs(cx.after - cx.before - (cy.after - cy.before)) >= NOTABLE;
    if (apart && Math.abs(dx - dy) <= 1 && (Math.abs(residual(x.id)) >= NOTABLE || Math.abs(residual(y.id)) >= NOTABLE)) {
      lines.push(`  Tra ${x.name} e ${y.name} la differenza viene dalle partite passate di ciascuno, non da questa.`);
    }
  }
  return lines;
}

/**
 * Loads what `pointsSummary` needs beyond the match itself, as it stood just
 * before the match: today's ± would be smaller for anyone who played since.
 */
export async function summaryContext(db: D1Database, m: MatchDetailDTO): Promise<SummaryContext> {
  const results = await loadResults(db, m.groupId);
  const before = computeRatings(results.filter((r) => r.playedAt < m.playedAt && r.matchId !== m.id));
  return {
    setsBefore: new Map([...before].map(([id, r]) => [id, r.setsRated])),
    sd: new Map([...before].map(([id, r]) => [id, r.uncertainty])),
  };
}

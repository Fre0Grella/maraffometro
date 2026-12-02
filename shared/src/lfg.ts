/**
 * A search for players: its limits, so the app offers exactly what the API
 * accepts, and its phrases, so a push and the page it opens say the same.
 * See docs/design/lfg.md.
 */
import type { LfgReplyDTO } from "./dto";

/** How long a search may stay open, in minutes. */
export const LFG_MINUTES = [15, 30, 45, 60] as const;
export const LFG_DEFAULT_MINUTES = 30;
/** "Arrivo tra…" choices, in minutes. */
export const LFG_ETA_MINUTES = [5, 10, 15, 30] as const;
export const LFG_PLACE_MAX = 60;
export const LFG_COMMENT_MAX = 140;
/** Seats at a Maraffa table. */
export const TABLE_SEATS = 4;

/** "1 giocatore", "2 giocatori". */
export function playersText(n: number): string {
  return n === 1 ? "1 giocatore" : `${n} giocatori`;
}

/** "Ne manca 1", "Ne mancano 2". */
export function missingText(n: number): string {
  return n === 1 ? "Ne manca 1" : `Ne mancano ${n}`;
}

/** An answer as it's read out: "ci sono", "arrivo tra 15 min", "non posso"; a comment alone, "ha scritto". */
export function answerText(r: Pick<LfgReplyDTO, "answer" | "etaMinutes">): string {
  switch (r.answer) {
    case "yes":
      return "ci sono";
    case "later":
      return `arrivo tra ${r.etaMinutes} min`;
    case "no":
      return "non posso";
    case null:
      return "ha scritto";
  }
}

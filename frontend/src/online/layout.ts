/** The playing screen's pure logic: seats, fan geometry, dealing choices, words. */
import {
  CARDS_EACH,
  rankOf,
  suitOf,
  type Call,
  type Card,
  type Dealing,
  type PlayerDTO,
  type Seat,
  type Suit,
  type TableView,
  type Throwable,
} from "@maraffometro/shared";

/** 0 me (bottom), 1 right, 2 partner (top), 3 left: play runs counterclockwise. */
export const relSeat = (seat: Seat, me: Seat) => ((seat - me + 4) % 4) as Seat;
export const POSITIONS = ["bottom", "right", "top", "left"] as const;

export type Person = Pick<PlayerDTO, "name" | "emoji" | "color">;
export const UNKNOWN: Person = { name: "?", emoji: "?", color: "#888888" };
export const personAt = (view: TableView, players: Record<string, PlayerDTO>, seat: Seat): Person =>
  players[view.seats[seat] ?? ""] ?? UNKNOWN;

export const SUIT_NAMES: Record<Suit, string> = { denari: "Denari", coppe: "Coppe", spade: "Spade", bastoni: "Bastoni" };
export const CALL_NAMES: Record<Call, string> = {
  busso: "Busso",
  striscio: "Striscio",
  volo: "Volo",
  fuori_tutto: "Fuori tutto",
  maraffa: "Maraffa!",
};
/** "Busso · Striscio" */
export const callsText = (calls: readonly Call[]) => calls.map((c) => CALL_NAMES[c]).join(" · ");
/** What each call tells the partner about the suit led. */
export const CALL_MEANINGS: Record<Call, string> = {
  busso: "gioca la più alta",
  striscio: "me ne resta una",
  volo: "non ne ho più",
  fuori_tutto: "no A, 2, 3 di briscola",
  maraffa: "+3 punti",
};
export const THROWABLE_LABELS: Record<Throwable, string> = { pomodoro: "Pomodoro", mattone: "Mattone", secchio: "Secchio d'acqua" };
export const THROWABLE_NAMES: Record<Throwable, string> = { pomodoro: "un pomodoro", mattone: "un mattone", secchio: "un secchio d'acqua" };
const RANK_NAMES: Partial<Record<number, string>> = { 1: "Asso", 8: "Fante", 9: "Cavallo", 10: "Re" };
export const cardName = (card: Card) => `${RANK_NAMES[rankOf(card)] ?? rankOf(card)} di ${suitOf(card)}`;

export interface Fan {
  /** Where the first card starts. */
  left: number;
  /** From one card to the next. */
  step: number;
  cardWidth: number;
  count: number;
}

export function fan(count: number, width: number, open: boolean): Fan {
  const cardWidth = Math.min(76, Math.round(width * 0.21));
  const widest = count > 1 ? Math.min(cardWidth * 0.8, (width - cardWidth - 8) / (count - 1)) : 0;
  const step = open ? widest : widest * 0.72;
  return { left: (width - cardWidth - step * Math.max(count - 1, 0)) / 2, step, cardWidth, count };
}

/** The card a finger sliding at `x` is on; past either end, the last one. */
export function fanHit(f: Fan, x: number): number {
  return Math.max(0, Math.min(f.count - 1, Math.floor((x - f.left) / (f.step || f.cardWidth))));
}

export const PRESETS = [
  { name: "5-5", batches: [5, 5] },
  { name: "1-2-3-4", batches: [1, 2, 3, 4] },
  { name: "Tutte e 10", batches: [10] },
];

/** Cards each player is still owed by these batches. */
export const remaining = (batches: readonly number[]) => CARDS_EACH - batches.reduce((a, b) => a + b, 0);

/** A dealing as remembered on the phone: who gets first is counted from the dealer. */
export interface DealChoice {
  direction: Dealing["direction"];
  firstRel: Seat;
  batches: number[];
}

/** 1-2-3-4 clockwise, starting from the player di mano. */
export const DEFAULT_CHOICE: DealChoice = { direction: -1, firstRel: 1, batches: [1, 2, 3, 4] };

export function parseChoice(stored: string | null): DealChoice {
  try {
    const c = JSON.parse(stored ?? "") as DealChoice;
    const ok =
      (c.direction === 1 || c.direction === -1) &&
      [0, 1, 2, 3].includes(c.firstRel) &&
      c.batches.every((n) => Number.isInteger(n) && n > 0) &&
      remaining(c.batches) === 0;
    return ok ? c : DEFAULT_CHOICE;
  } catch {
    return DEFAULT_CHOICE;
  }
}

/** Passes on a changed number at most once every `ms`; the latest one always gets through. */
export function throttleChanged(send: (n: number) => void, ms: number) {
  let sent: number | null = null;
  let latest = 0;
  let at = -Infinity;
  let timer: ReturnType<typeof setTimeout> | undefined;
  function flush() {
    timer = undefined;
    if (latest === sent) return;
    sent = latest;
    at = Date.now();
    send(latest);
  }
  const push = (n: number) => {
    latest = n;
    if (timer !== undefined) return;
    const wait = at + ms - Date.now();
    if (wait <= 0) flush();
    else timer = setTimeout(flush, wait);
  };
  push.cancel = () => {
    clearTimeout(timer);
    timer = undefined;
  };
  return push;
}

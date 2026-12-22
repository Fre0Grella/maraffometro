/** The 40-card deck and what a card is worth in Maraffa. */
export const SUITS = ["denari", "coppe", "spade", "bastoni"] as const;
export type Suit = (typeof SUITS)[number];

/** Weakest to strongest: 4 5 6 7, fante (8), cavallo (9), re (10), asso (1), 2, 3. */
const RANKS_BY_STRENGTH = [4, 5, 6, 7, 8, 9, 10, 1, 2, 3] as const;
export type Rank = (typeof RANKS_BY_STRENGTH)[number];

/** Suit and rank, e.g. `denari_4`: also the name of its picture. */
export type Card = `${Suit}_${Rank}`;

export const DECK: readonly Card[] = SUITS.flatMap((s) => RANKS_BY_STRENGTH.map((r): Card => `${s}_${r}`));

export const suitOf = (card: Card) => card.split("_")[0] as Suit;
export const rankOf = (card: Card) => Number(card.split("_")[1]) as Rank;
const strength = (card: Card) => RANKS_BY_STRENGTH.indexOf(rankOf(card));

/** What a card adds to a pile, in thirds of a point: an ace a whole one, 4 to 7 nothing. */
export function thirdsOf(card: Card): number {
  const rank = rankOf(card);
  if (rank === 1) return 3;
  return rank >= 4 && rank <= 7 ? 0 : 1;
}

/** The cards that may be played on a trick led in `led`: that suit, if there is any. */
export function playable(hand: readonly Card[], led: Suit | null): Card[] {
  const following = hand.filter((c) => suitOf(c) === led);
  return following.length > 0 ? following : [...hand];
}

/** Index of the card that takes a trick, in the order played. */
export function winningCard(cards: readonly Card[], trump: Suit): number {
  const winningSuit = cards.some((c) => suitOf(c) === trump) ? trump : suitOf(cards[0]!);
  const power = (c: Card) => (suitOf(c) === winningSuit ? strength(c) : -1);
  return cards.reduce((best, c, i) => (power(c) > power(cards[best]!) ? i : best), 0);
}

/** A hand in suit order, each suit weakest first ("asc") or strongest first. */
export function sortHand(hand: readonly Card[], order: "asc" | "desc"): Card[] {
  const sign = order === "asc" ? 1 : -1;
  return [...hand].sort(
    (a, b) => SUITS.indexOf(suitOf(a)) - SUITS.indexOf(suitOf(b)) || sign * (strength(a) - strength(b)),
  );
}

/** A fair shuffle (Fisher–Yates). `random` gives a number in [0, 1). */
export function shuffled(random: () => number): Card[] {
  const deck = [...DECK];
  for (let i = deck.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [deck[i], deck[j]] = [deck[j]!, deck[i]!];
  }
  return deck;
}

// ── Calls ──────────────────────────────────────────────────────────────────

export const CALLS = ["busso", "striscio", "volo", "fuori_tutto", "maraffa"] as const;
export type Call = (typeof CALLS)[number];

/**
 * The calls whoever leads `card` could truthfully make. `hand` still holds
 * the card; `opening` is the first trick of the hand, led by whoever named
 * trumps.
 */
export function trueCalls(hand: readonly Card[], card: Card, trump: Suit, opening: boolean): Call[] {
  const left = hand.filter((c) => c !== card && suitOf(c) === suitOf(card)).length;
  const cricca = ([1, 2, 3] as const).filter((r) => hand.includes(`${trump}_${r}`)).length;
  const calls: Call[] = ["busso"];
  if (left === 1) calls.push("striscio");
  if (left === 0) calls.push("volo");
  if (opening && cricca === 0) calls.push("fuori_tutto");
  if (opening && cricca === 3 && card === `${trump}_1`) calls.push("maraffa");
  return calls;
}

/** Whether these calls can be made together: each true and said once, and no busso with volo. */
export function callsAllowed(calls: readonly Call[], possible: readonly Call[]): boolean {
  return (
    new Set(calls).size === calls.length &&
    calls.every((c) => possible.includes(c)) &&
    !(calls.includes("busso") && calls.includes("volo"))
  );
}

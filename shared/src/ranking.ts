/**
 * The ranking formula's numbers, in one place: the Worker fits ratings with
 * them, and the app shows them (the provisional badge, the formula page).
 * docs/ranking.md explains each one.
 */

/** Prior standard deviation τ of a player's strength θ, in logit units. */
export const PRIOR_SD = 0.4;
/** Half-life of a result's weight, measured back from the most recent result. The group plays daily: three months is long. */
export const HALF_LIFE_DAYS = 90;
/** Longer sets have more hands and so less luck in them. */
export const TARGET_WEIGHT: Record<number, number> = { 31: 0.85, 41: 1, 51: 1.15 };
/** A decided match, on top of its sets: closing it out counts as one more set won. */
export const MATCH_WEIGHT = 1;
/** A player with fewer finished sets than this is shown as provisional. */
export const PROVISIONAL_SETS = 8;
/** The scale players see: Elo-like points, 1500 being the group average. */
export const DISPLAY_BASE = 1500;
export const DISPLAY_SCALE = 400 / Math.LN10;

/**
 * Winning by more counts more, with diminishing returns — the shape of
 * FiveThirtyEight's log(margin) multiplier. The margin is taken relative to the
 * set length so 41–20 and 31–15 say about the same. A one-point win is still a
 * full win (weight ≈ 1); a whitewash counts about 1.8 times.
 */
export function marginWeight(score: readonly [number, number], target: number): number {
  const m = Math.min(1, Math.abs(score[0] - score[1]) / target);
  return 1 + 0.5 * Math.log1p(4 * m);
}

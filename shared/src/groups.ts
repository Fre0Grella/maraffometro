/**
 * Which compagnia a new match goes in, before anyone picks one by hand. Runs
 * on the phone, offline included, from data the app already has cached.
 * See docs/design/compagnie.md.
 */

export interface GroupCandidate {
  id: string;
  /** The recorder's latest match in this compagnia; null if none. */
  lastPlayedAt: string | null;
  createdAt: string;
}

/**
 * The most recent of the recorder's compagnie: the one of their latest match,
 * or, with no matches anywhere, the newest one.
 */
export function mostRecentGroup<G extends GroupCandidate>(groups: readonly G[]): G | null {
  return [...groups].sort(byRecency)[0] ?? null;
}

/**
 * The compagnia with the most seated members; on a tie, the most recent one.
 *
 * @param groups the recorder's compagnie
 * @param seated for each seated player, the ids of the compagnie they belong
 *   to (a guest created moments ago belongs to none)
 */
export function suggestGroup<G extends GroupCandidate>(groups: readonly G[], seated: readonly (readonly string[])[]): G | null {
  const count = (g: G) => seated.filter((ids) => ids.includes(g.id)).length;
  return [...groups].sort((a, b) => count(b) - count(a) || byRecency(a, b))[0] ?? null;
}

function byRecency(a: GroupCandidate, b: GroupCandidate): number {
  // ISO-8601 strings in UTC compare correctly as text; a compagnia never played in goes last.
  const played = (b.lastPlayedAt ?? "").localeCompare(a.lastPlayedAt ?? "");
  return played || b.createdAt.localeCompare(a.createdAt);
}

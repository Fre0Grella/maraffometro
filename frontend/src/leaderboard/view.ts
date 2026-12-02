/**
 * Which leaderboard to show: definitive positions only, ranked among
 * themselves, or everyone. Pure rules; the choice is stored by the caller.
 * See docs/design/leaderboard-filter.md.
 */
import type { LeaderboardEntryDTO } from "@maraffometro/shared";

export type BoardView = "definitive" | "all";

export interface ShownEntry {
  entry: LeaderboardEntryDTO;
  /** The position shown in this view. */
  rank: number;
  /** Gold, silver, bronze, or none. */
  podium: "" | "gold" | "silver" | "bronze";
}

/** The switch only means something when some, but not all, are provisional. */
export function viewOffered(board: readonly LeaderboardEntryDTO[]): boolean {
  const provisional = board.filter((e) => e.provisional).length;
  return provisional > 0 && provisional < board.length;
}

/** A provisional player starts on everyone, so they find themselves; anyone else on definitive. */
export function defaultView(board: readonly LeaderboardEntryDTO[], viewerId: string | null | undefined): BoardView {
  return board.find((e) => e.player.id === viewerId)?.provisional ? "all" : "definitive";
}

const PODIUM = ["", "gold", "silver", "bronze"] as const;

/** The rows to show and their ranks. Podium colours only for definitive positions. */
export function shownBoard(board: readonly LeaderboardEntryDTO[], view: BoardView): ShownEntry[] {
  const filtering = view === "definitive" && viewOffered(board);
  return board
    .filter((e) => !filtering || !e.provisional)
    .map((entry) => {
      const rank = filtering ? entry.definitiveRank! : entry.rank;
      // In the full list, as before: by overall rank, and never for a provisional position.
      const place = entry.provisional ? 0 : filtering ? rank : entry.rank;
      return { entry, rank, podium: place <= 3 ? PODIUM[place]! : "" };
    });
}

import { describe, expect, it } from "vitest";
import type { LeaderboardEntryDTO } from "@maraffometro/shared";
import { defaultView, shownBoard, viewOffered } from "./view";

function entry(id: string, rank: number, provisional: boolean, definitiveRank: number | null): LeaderboardEntryDTO {
  return {
    rank,
    definitiveRank,
    provisional,
    player: { id, name: id, emoji: "🃏", color: "#000000", motto: "", isGuest: false, deleted: false },
    rating: 1500,
    uncertainty: 100,
    lastChange: null,
    setsPlayed: provisional ? 3 : 10,
    setsWon: 0,
    matchesPlayed: 0,
    matchesWon: 0,
  };
}

/** Five players, the 3rd and 4th provisional: the request's example. */
const board = [entry("a", 1, false, 1), entry("b", 2, false, 2), entry("c", 3, true, null), entry("d", 4, true, null), entry("e", 5, false, 3)];

describe("the leaderboard view", () => {
  it("ranks definitive players among themselves: the 5th shows as 3rd", () => {
    const shown = shownBoard(board, "definitive");
    expect(shown.map((s) => [s.entry.player.id, s.rank, s.podium])).toEqual([
      ["a", 1, "gold"],
      ["b", 2, "silver"],
      ["e", 3, "bronze"],
    ]);
  });

  it("shows everyone, with podium colours only on definitive positions", () => {
    expect(shownBoard(board, "all").map((s) => [s.rank, s.podium])).toEqual([
      [1, "gold"],
      [2, "silver"],
      [3, ""],
      [4, ""],
      [5, ""],
    ]);
  });

  it("starts provisional players on everyone, and everyone else on definitive", () => {
    expect(defaultView(board, "c")).toBe("all");
    expect(defaultView(board, "a")).toBe("definitive");
    expect(defaultView(board, "stranger")).toBe("definitive");
    expect(defaultView(board, null)).toBe("definitive");
  });

  it("offers no switch, and shows everyone, when none or all are provisional", () => {
    const allProvisional = [entry("a", 1, true, null), entry("b", 2, true, null)];
    const noneProvisional = [entry("a", 1, false, 1), entry("b", 2, false, 2)];
    expect(viewOffered(allProvisional)).toBe(false);
    expect(viewOffered(noneProvisional)).toBe(false);
    expect(viewOffered(board)).toBe(true);
    expect(shownBoard(allProvisional, "definitive")).toHaveLength(2);
  });
});

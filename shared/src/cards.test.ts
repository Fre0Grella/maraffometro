import { describe, expect, it } from "vitest";
import { callsAllowed, DECK, playable, shuffled, sortHand, thirdsOf, trueCalls, winningCard, type Card } from "./cards";

describe("the deck", () => {
  it("has 40 different cards worth 10 points and two thirds", () => {
    expect(new Set(DECK).size).toBe(40);
    expect(DECK.reduce((n, c) => n + thirdsOf(c), 0)).toBe(32);
  });

  it("keeps every card when shuffled", () => {
    expect([...shuffled(Math.random)].sort()).toEqual([...DECK].sort());
  });

  it("sorts by suit, then strength, either way", () => {
    const hand: Card[] = ["coppe_3", "denari_1", "coppe_4", "denari_10"];
    expect(sortHand(hand, "asc")).toEqual(["denari_10", "denari_1", "coppe_4", "coppe_3"]);
    expect(sortHand(hand, "desc")).toEqual(["denari_1", "denari_10", "coppe_3", "coppe_4"]);
  });
});

describe("a trick", () => {
  it("must be followed in suit, if possible", () => {
    expect(playable(["coppe_3", "denari_1"], "coppe")).toEqual(["coppe_3"]);
    expect(playable(["coppe_3", "denari_1"], "spade")).toEqual(["coppe_3", "denari_1"]);
    expect(playable(["coppe_3", "denari_1"], null)).toEqual(["coppe_3", "denari_1"]);
  });

  it("goes to the strongest of the suit led, or to the strongest trump", () => {
    expect(winningCard(["coppe_1", "coppe_2", "spade_3", "coppe_10"], "denari")).toBe(1);
    expect(winningCard(["coppe_3", "denari_4", "denari_5", "coppe_2"], "denari")).toBe(2);
  });
});

describe("calls", () => {
  const cricca: Card[] = ["denari_1", "denari_2", "denari_3", "coppe_4", "coppe_5", "spade_7"];

  it("must be true: volo with none left, striscio with exactly one", () => {
    expect(trueCalls(cricca, "spade_7", "bastoni", false)).toEqual(["busso", "volo"]);
    expect(trueCalls(cricca, "coppe_4", "bastoni", false)).toEqual(["busso", "striscio"]);
    expect(trueCalls(cricca, "denari_3", "bastoni", false)).toEqual(["busso"]);
  });

  it("knows fuori tutto and maraffa, on the first trick only", () => {
    expect(trueCalls(cricca, "coppe_4", "bastoni", true)).toContain("fuori_tutto");
    expect(trueCalls(cricca, "denari_1", "denari", true)).toEqual(["busso", "maraffa"]);
    expect(trueCalls(cricca, "denari_3", "denari", true)).toEqual(["busso"]);
    expect(trueCalls(cricca, "denari_1", "denari", false)).toEqual(["busso"]);
  });

  it("combine, but not busso with volo", () => {
    expect(callsAllowed(["busso", "striscio"], ["busso", "striscio"])).toBe(true);
    expect(callsAllowed(["volo", "fuori_tutto"], ["busso", "volo", "fuori_tutto"])).toBe(true);
    expect(callsAllowed(["busso", "volo"], ["busso", "volo"])).toBe(false);
    expect(callsAllowed(["striscio"], ["busso"])).toBe(false);
    expect(callsAllowed(["busso", "busso"], ["busso"])).toBe(false);
  });
});

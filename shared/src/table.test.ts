import { describe, expect, it } from "vitest";
import { DECK, playable, suitOf, type Card } from "./cards";
import { matchProblem, type Seat } from "./rules";
import { act, newTable, viewOf, waitingFor, type Dealing, type TableAction, type TableRefusal, type TableState } from "./table";

const NOW = "2026-12-22T12:00:00.000Z";
const PLAYERS = ["anna", "bruno", "carla", "dino"];

function seeded(seed: number): () => number {
  return () => {
    seed = (seed * 1103515245 + 12345) % 2147483648;
    return seed / 2147483648;
  };
}

/** A table driven by whoever is named, failing the test on a refusal. */
function table(seed = 1) {
  const random = seeded(seed);
  let state = newTable("t1", "g1", "anna");
  const t = {
    get state() {
      return state;
    },
    patch(p: Partial<TableState>) {
      state = { ...state, ...p };
    },
    by(player: string, action: TableAction) {
      const r = act(state, player, action, random, NOW);
      if (!r.ok) throw new Error(`${player} ${action.type}: ${r.refusal} at ${state.phase}`);
      state = r.state;
      return t;
    },
    refused(player: string, action: TableAction): TableRefusal | null {
      const r = act(state, player, action, random, NOW);
      return r.ok ? null : r.refusal;
    },
    /** By whom the table waits for. */
    next(action: TableAction) {
      return t.by(state.seats[waitingFor(state)[0]!]!, action);
    },
    all(action: TableAction) {
      for (const p of PLAYERS) t.by(p, action);
      return t;
    },
    started() {
      for (const p of PLAYERS.slice(1)) t.by(p, { type: "sit" });
      return t.by("anna", { type: "start" });
    },
    dealt(dealing?: Dealing) {
      if (dealing) t.next({ type: "knock" }).next({ type: "dealing", dealing });
      else t.next({ type: "cut", at: 17 });
      while (state.phase === "deal") t.next({ type: "throw_batch" });
      return t;
    },
    /** Everyone plays the first card they may. */
    playTrick() {
      for (let i = 0; i < 4; i++) {
        const hand = state.hands[waitingFor(state)[0]!];
        const led = state.trick[0] ? suitOf(state.trick[0].card) : null;
        t.next({ type: "play", card: playable(hand, led)[0]!, calls: [] });
      }
      return t.next({ type: "collect" });
    },
    playHand() {
      t.dealt().next({ type: "trump", suit: "coppe" });
      for (let i = 0; i < 10; i++) t.playTrick();
      return t;
    },
    playSet() {
      t.playHand();
      while (state.phase === "count") t.next({ type: "next_hand" }).playHand();
      return t;
    },
  };
  return t;
}

describe("the lobby", () => {
  it("seats four, lets the opener arrange them, and only then starts", () => {
    const t = table();
    expect(t.refused("anna", { type: "start" })).toBe("not_now");
    for (const p of PLAYERS.slice(1)) t.by(p, { type: "sit" });
    expect(t.refused("eva", { type: "sit" })).toBe("table_full");
    expect(t.refused("bruno", { type: "swap", a: 1, b: 2 })).toBe("not_opener");
    expect(t.refused("bruno", { type: "start" })).toBe("not_opener");
    t.by("anna", { type: "swap", a: 1, b: 2 });
    expect(t.state.seats).toEqual(["anna", "carla", "bruno", "dino"]);
    t.by("bruno", { type: "unseat", seat: 2 });
    expect(t.refused("carla", { type: "unseat", seat: 3 })).toBe("not_opener");
    expect(t.refused("anna", { type: "unseat", seat: 0 })).toBe("illegal");
  });
});

describe("the cut and the deal", () => {
  it("is cut by the player before the dealer, then dealt 5 and 5 from the player di mano", () => {
    const t = table().started();
    const { dealer, deck } = t.state;
    expect(waitingFor(t.state)).toEqual([(dealer + 3) % 4]);
    expect(t.refused(t.state.seats[dealer]!, { type: "knock" })).toBe("not_your_turn");
    t.next({ type: "cut", at: 17 }).next({ type: "throw_batch" });
    expect(t.state.hands[((dealer + 1) % 4) as Seat]).toEqual(deck.slice(17, 22));
  });

  it("refuses a cut that leaves a side empty", () => {
    const t = table().started();
    for (const at of [0, 40, 2.5]) {
      expect(t.refused(t.state.seats[waitingFor(t.state)[0]!]!, { type: "cut", at })).toBe("illegal");
    }
  });

  it.each<Dealing>([
    { direction: -1, first: 2, batches: [1, 2, 3, 4] },
    { direction: 1, first: 0, batches: [10] },
    { direction: -1, first: 3, batches: Array<number>(10).fill(1) },
  ])("after a knock, deals ten each however the dealer likes: %o", (dealing) => {
    const t = table().started().dealt(dealing);
    expect(t.state.hands.map((h) => h.length)).toEqual([10, 10, 10, 10]);
    expect(t.state.hands.flat().sort()).toEqual([...DECK].sort());
    expect(t.state.phase).toBe("trumps");
  });

  it("refuses batches that don't add up to ten", () => {
    const t = table().started().next({ type: "knock" });
    const dealer = t.state.seats[t.state.dealer]!;
    expect(t.refused(dealer, { type: "throw_batch" })).toBe("not_now");
    for (const batches of [[5, 4], [], [11, -1], [5, 5, 0]]) {
      expect(t.refused(dealer, { type: "dealing", dealing: { direction: 1, first: 0, batches } })).toBe("illegal");
    }
  });

  it("gives the first lead to the 4 of denari", () => {
    const t = table().started().dealt();
    expect(t.state.hands[t.state.manoSeat!]).toContain("denari_4");
  });
});

describe("the tricks", () => {
  const H = (...cards: Card[]) => cards;

  it("refuses a card out of turn, not held, or not following suit", () => {
    const t = table().started().dealt().next({ type: "trump", suit: "denari" });
    t.patch({ leader: 0, manoSeat: 0, hands: [H("coppe_4", "spade_4"), H("coppe_5", "spade_5"), H("coppe_6"), H("coppe_7")] });
    expect(t.refused("bruno", { type: "play", card: "coppe_5", calls: [] })).toBe("not_your_turn");
    expect(t.refused("anna", { type: "play", card: "coppe_5", calls: [] })).toBe("illegal");
    t.by("anna", { type: "play", card: "coppe_4", calls: ["volo"] });
    expect(t.refused("bruno", { type: "play", card: "spade_5", calls: [] })).toBe("illegal");
    expect(t.refused("bruno", { type: "play", card: "coppe_5", calls: ["busso"] })).toBe("illegal");
  });

  it("scores a maraffa only when declared with the ace", () => {
    for (const calls of [["maraffa"] as const, [] as const]) {
      const t = table().started().dealt().next({ type: "trump", suit: "denari" });
      t.patch({ leader: 0, manoSeat: 0, hands: [H("denari_1", "denari_2", "denari_3"), H("coppe_5"), H("coppe_6"), H("coppe_7")] });
      t.by("anna", { type: "play", card: "denari_1", calls: [...calls] });
      expect(t.state.maraffa).toBe(calls.length === 1);
    }
  });

  it("hides the points until the hand is counted, and the last trick is worth one", () => {
    const t = table().started().playHand();
    const { hand } = viewOf(t.state, "anna").lastHand!;
    expect(hand.points[0] + hand.points[1]).toBe(11);
    expect(viewOf(table().started().dealt().state, "anna").lastHand).toBeNull();
  });
});

describe("the match", () => {
  it("passes the deal to whoever was di mano, and the lead to the next", () => {
    const t = table().started().playHand();
    const mano = t.state.manoSeat!;
    t.next({ type: "next_hand" });
    expect(t.state.dealer).toBe(mano);
    expect(t.state.manoSeat).toBe((mano + 1) % 4);
  });

  it("plays whole matches the server accepts, dropping a set barely opened", () => {
    for (let seed = 1; seed <= 20; seed++) {
      const t = table(seed).started().playSet();
      expect(t.state.phase).toBe("set_over");
      t.all({ type: "another_set", target: 31 });
      expect(t.state.sets).toHaveLength(2);
      expect(t.state.manoSeat).not.toBeNull(); // one set up: the rotation carries on
      t.playSet().by("dino", { type: "finish" });
      expect(matchProblem(t.state)).toBeNull();
    }
    const t = table().started().playSet().all({ type: "another_set", target: 51 }).all({ type: "want_end", on: true });
    expect(t.state.phase).toBe("ended");
    expect(t.state.sets).toHaveLength(1);
  });

  it("asks again when someone proposes another target", () => {
    const t = table().started().playSet();
    t.by("anna", { type: "another_set", target: 31 }).by("bruno", { type: "another_set", target: 41 });
    expect(t.state.proposal).toEqual({ target: 41, yes: [1] });
  });

  it("holds everything while paused, until all four are ready", () => {
    const t = table().started().by("carla", { type: "pause" });
    const cutter = t.state.seats[waitingFor(t.state)[0]!]!;
    expect(t.refused(cutter, { type: "knock" })).toBe("not_now");
    t.all({ type: "resume" });
    expect(t.state.paused).toBeNull();
    expect(t.refused(cutter, { type: "knock" })).toBeNull();
  });

  it("ends early only if all four want it", () => {
    const t = table().started();
    for (const p of PLAYERS.slice(1)) t.by(p, { type: "want_end", on: true });
    expect(t.state.phase).toBe("cut");
    t.by("bruno", { type: "want_end", on: false }).by("anna", { type: "want_end", on: true });
    expect(t.state.phase).toBe("cut");
    t.by("bruno", { type: "want_end", on: true });
    expect(t.state.phase).toBe("ended");
  });
});

describe("what a phone sees", () => {
  it("never holds another player's cards, nor the deck", () => {
    const t = table().started();
    const check = () => {
      for (const [seat, player] of PLAYERS.entries()) {
        const seen = JSON.stringify(viewOf(t.state, player));
        const hidden = [...t.state.deck, ...t.state.hands.filter((_, s) => s !== seat).flat()];
        for (const card of hidden) expect(seen).not.toContain(`"${card}"`);
      }
    };
    check();
    t.dealt();
    check();
    t.next({ type: "trump", suit: "spade" }).playTrick();
    check();
  });
});

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { nextTick, ref } from "vue";
import { createPinia, setActivePinia } from "pinia";
import type { PlayerDTO } from "@maraffometro/shared";
import { useLiveMatch } from "@/stores/live";
import { REPORT_DELAY_MS, reportLiveMatch } from "./liveReporter";

const calls: { method: string; path: string; body?: unknown }[] = [];
let failing = false;
vi.mock("@/api/client", () => ({
  api: async (path: string, init: { method?: string; body?: unknown } = {}) => {
    calls.push({ method: init.method ?? "GET", path, body: init.body });
    if (failing) throw new Error("offline");
    return { ok: true };
  },
}));

const p = (id: string): PlayerDTO => ({ id, name: id, emoji: "🃏", color: "#000000", motto: "", isGuest: false, deleted: false });
const seats = [p("me"), p("b1"), p("a2"), p("b2")] as [PlayerDTO, PlayerDTO, PlayerDTO, PlayerDTO];

describe("reporting the match in progress", () => {
  const signedIn = ref(true);
  const online = ref(true);
  let stop: () => void;

  beforeEach(() => {
    vi.useFakeTimers();
    localStorage.clear();
    setActivePinia(createPinia());
    calls.length = 0;
    failing = false;
    signedIn.value = true;
    online.value = true;
    stop = reportLiveMatch({ signedIn: () => signedIn.value, online: () => online.value });
  });
  afterEach(() => {
    stop();
    vi.useRealTimers();
  });

  const settle = async () => {
    await nextTick();
    await vi.advanceTimersByTimeAsync(REPORT_DELAY_MS);
  };

  it("sends the score a moment after each change, once for a burst", async () => {
    const live = useLiveMatch();
    live.start(seats, 41, { groupId: "poli" });
    live.setMano(0);
    await settle();
    live.addHand(8); // A di mano takes 8 of 11
    live.addHand(3); // then B di mano takes 3: A has 16, B 6
    await settle();
    const puts = calls.filter((c) => c.method === "PUT");
    expect(puts).toHaveLength(2);
    expect(puts[1]).toEqual({
      method: "PUT",
      path: `/live/${live.state!.id}`,
      body: {
        groupId: "poli",
        playedAt: live.state!.playedAt,
        seats: ["me", "b1", "a2", "b2"],
        setsWon: [0, 0],
        current: { target: 41, points: [16, 6] },
        hands: 2,
      },
    });
  });

  it("says nothing for a compagnia that doesn't exist yet, or signed out, or offline", async () => {
    const live = useLiveMatch();
    live.start(seats, 41, { newGroup: "Pallavolo" });
    await settle();
    live.discard();
    signedIn.value = false;
    live.start(seats, 41, { groupId: "poli" });
    await settle();
    signedIn.value = true;
    online.value = false;
    await settle();
    expect(calls).toEqual([]);
    // Back online: the latest state goes.
    online.value = true;
    await settle();
    expect(calls.map((c) => c.method)).toEqual(["PUT"]);
  });

  it("tries again with the next change after a failure, and never touches the match", async () => {
    const live = useLiveMatch();
    live.start(seats, 41, { groupId: "poli" });
    live.setMano(0);
    failing = true;
    await settle();
    expect(live.state!.awaitingFirstMano).toBe(false);
    failing = false;
    live.addHand(8);
    await settle();
    expect(calls.map((c) => c.method)).toEqual(["PUT", "PUT"]);
  });

  it("ends it when the match is discarded or sent", async () => {
    const live = useLiveMatch();
    live.start(seats, 41, { groupId: "poli" });
    await settle();
    const id = live.state!.id;
    live.discard();
    await settle();
    expect(calls.at(-1)).toEqual({ method: "DELETE", path: `/live/${id}`, body: undefined });
  });
});

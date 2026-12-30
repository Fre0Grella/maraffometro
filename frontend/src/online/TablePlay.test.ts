import { mount } from "@vue/test-utils";
import {
  act,
  newTable,
  playable,
  suitOf,
  viewOf,
  type PlayerDTO,
  type Seat,
  type TableState,
  type ToTable,
} from "@maraffometro/shared";
import { afterEach, describe, expect, it, vi } from "vitest";
import { nextTick, reactive, readonly } from "vue";
import type { TableConnection, Tease } from "./connection";
import TablePlay from "./TablePlay.vue";

const IDS = ["anna", "bruno", "carla", "dario"];
const players = Object.fromEntries(
  IDS.map((id) => [id, { id, name: id, emoji: "x", color: "#888888" } as unknown as PlayerDTO]),
);

/** Four phones on one table, run by the shared engine. */
function match(random: () => number = seeded()) {
  let table: TableState = newTable("t", "g", IDS[0]!);
  const sent: ToTable[] = [];
  function move(id: string, action: Parameters<typeof act>[2]) {
    const outcome = act(table, id, action, random, "2026-01-01T12:00:00Z");
    if (outcome.ok) table = outcome.state;
    return outcome;
  }
  for (const id of IDS.slice(1)) move(id, { type: "sit" });
  move(IDS[0]!, { type: "start" });

  const phones = IDS.map((id) => {
    const state = reactive({
      status: "open",
      view: viewOf(table, id),
      players,
      online: [0, 1, 2, 3] as Seat[],
      recorded: false,
      cuttingAt: null,
      wake: null as { by: Seat; seat: Seat; n: number } | null,
      refusal: null as { code: string; n: number } | null,
      teases: [] as Tease[],
    });
    const connection = {
      state: readonly(state),
      send(message: ToTable) {
        sent.push(message);
        if (message.type === "cutting" || message.type === "wake" || message.type === "say" || message.type === "throw") return;
        const outcome = move(id, message);
        if (outcome.ok) refresh();
        else state.refusal = { code: outcome.refusal, n: sent.length };
      },
    } as unknown as TableConnection;
    return { state, connection };
  });
  const refresh = () => phones.forEach((p, i) => (p.state.view = viewOf(table, IDS[i]!)));
  const screens = phones.map((p) => mount(TablePlay, { props: { table: p.connection }, attachTo: document.body }));
  return { screens, phones, sent, table: () => table, set: (patch: Partial<TableState>) => (Object.assign(table, patch), refresh()) };
}

function seeded(seed = 7) {
  return () => (seed = (seed * 48271) % 2147483647) / 2147483647;
}

type Screen = ReturnType<typeof match>["screens"][number];
async function press(screen: Screen, text: string) {
  const button = screen.findAll("button").find((b) => b.text() === text || b.attributes("aria-label") === text);
  expect(button, text).toBeDefined();
  expect(button!.attributes("disabled"), `${text} disabled`).toBeUndefined();
  await button!.trigger("click");
  await nextTick();
}

afterEach(() => {
  vi.useRealTimers();
  localStorage.clear();
  document.body.innerHTML = "";
});

describe("TablePlay", () => {
  it("plays a whole hand from the cut to the next shuffle", async () => {
    const t = match();
    const screen = () => t.screens[viewOf(t.table(), IDS[0]!).waitingFor[0]!]!;

    await press(screen(), "Taglia qui");
    expect(t.table().phase).toBe("deal");
    while (t.table().phase === "deal") await press(screen(), "Dai la mandata");
    await screen().find('[data-suit="coppe"]').trigger("click");
    await nextTick();
    expect(t.table().trump).toBe("coppe");

    let tricks = 0;
    while (t.table().phase === "play") {
      const s = t.table();
      if (s.trick.length === 4) {
        await press(screen(), "Prendi");
        tricks++;
        continue;
      }
      const seat = viewOf(s, IDS[0]!).waitingFor[0]!;
      const card = playable(s.hands[seat], s.trick[0] ? suitOf(s.trick[0].card) : null)[0]!;
      await t.screens[seat]!.find(`[data-card="${card}"]`).trigger("click");
      await press(t.screens[seat]!, "Gioca");
    }
    expect(tricks).toBe(10);
    expect(t.sent.filter((m) => m.type === "play")).toHaveLength(40);
    expect(t.screens[0]!.text()).toContain("La conta");
    await press(screen(), "Mescola");
    expect(t.table().phase).toBe("cut");
  });

  it("deals after a knock as the dealer chooses, all in a row", async () => {
    vi.useFakeTimers();
    const t = match();
    const cutter = () => t.screens[viewOf(t.table(), IDS[0]!).waitingFor[0]!]!;
    await press(cutter(), "Bussa");
    const dealer = t.screens[t.table().dealer]!;
    await press(dealer, "Dai così");
    expect(t.table().dealing).toEqual({ direction: -1, first: (t.table().dealer + 1) % 4, batches: [1, 2, 3, 4] });
    await press(dealer, "Dai tutte");
    for (let i = 0; i < 20; i++) await vi.advanceTimersByTimeAsync(250);
    expect(t.table().phase).toBe("trumps");
    expect(t.sent.filter((m) => m.type === "throw_batch")).toHaveLength(16);
  });

  it("offers only true calls and declares the maraffa with the ace", async () => {
    const t = match();
    const rest = ["denari_4", "denari_5", "denari_6", "denari_7", "denari_8", "denari_9", "spade_4"] as const;
    t.set({
      phase: "play",
      trump: "coppe",
      manoSeat: 0,
      leader: 0,
      hands: [["coppe_1", "coppe_2", "coppe_3", ...rest], [], [], []],
    });
    await nextTick();
    const mine = t.screens[0]!;
    expect(mine.text()).toContain("Hai la maraffa");
    await mine.find('[data-card="spade_4"]').trigger("click");
    expect(mine.find('[data-call="volo"]').attributes("disabled")).toBeUndefined();
    expect(mine.find('[data-call="striscio"]').exists()).toBe(false);
    const call = async (c: string) => {
      await mine.find(`[data-call="${c}"]`).trigger("click");
      return mine.findAll('[data-call][aria-pressed="true"]').map((b) => b.attributes("data-call"));
    };
    expect(await call("volo")).toEqual(["volo"]);
    expect(await call("busso")).toEqual(["busso"]);
    await mine.find('[data-card="coppe_1"]').trigger("click");
    expect(await call("maraffa")).toEqual(["maraffa"]);
    await press(mine, "Gioca · Maraffa!");
    expect(t.sent.at(-1)).toEqual({ type: "play", card: "coppe_1", calls: ["maraffa"] });
  });

  it("plays a card thrown upwards, but not one let go too soon or a maraffa undeclared", async () => {
    const t = match();
    t.set({
      phase: "play",
      trump: "coppe",
      manoSeat: 0,
      leader: 0,
      hands: [["coppe_1", "coppe_2", "coppe_3", "denari_4"], [], [], []],
    });
    await nextTick();
    const swipe = async (card: string, up: number) => {
      const button = t.screens[0]!.find(`[data-card="${card}"]`).element;
      const finger = (type: string, clientY: number) =>
        button.dispatchEvent(new MouseEvent(type, { bubbles: true, clientX: 100, clientY }));
      finger("pointerdown", 500);
      finger("pointermove", 500 - up);
      finger("pointerup", 500 - up);
      await nextTick();
    };
    await swipe("denari_4", 50);
    await swipe("coppe_1", 150);
    expect(t.sent).toHaveLength(0);
    expect(t.screens[0]!.text()).toContain("se non la dichiari ora non vale");
    await swipe("denari_4", 150);
    expect(t.sent).toEqual([{ type: "play", card: "denari_4", calls: [] }]);
  });

  it("teases: a phrase for all, a throw at one, and shows both", async () => {
    const t = match();
    const sheet = async (text: string) => {
      [...document.querySelectorAll<HTMLButtonElement>(".sheet button")].find((b) => b.textContent!.includes(text))!.click();
      await nextTick();
    };
    await press(t.screens[0]!, "Dì la tua");
    await sheet("Te sbrighi?");
    expect(t.sent.at(-1)).toEqual({ type: "say", phrase: "Te sbrighi?" });
    await t.screens[2]!.find('[data-seat="1"]').trigger("click");
    await sheet("Mattone");
    expect(t.sent.at(-1)).toEqual({ type: "throw", what: "mattone", at: 1 });

    t.phones[3]!.state.teases.push(
      { type: "say", by: 0, phrase: "Te sbrighi?", n: 1 },
      { type: "throw", by: 2, what: "mattone", at: 1, n: 2 },
    );
    await nextTick();
    expect(t.screens[3]!.text()).toContain("Te sbrighi?");
    expect(t.screens[3]!.text()).toContain("carla tira un mattone a bruno");
  });

  it("shows the last trick, wakes the slow and counts out a set", async () => {
    vi.useFakeTimers();
    const t = match();
    const trick = [0, 1, 2, 3].map((seat) => ({ seat: seat as Seat, card: `denari_${(seat + 4) as 4}` as const, calls: [] }));
    t.set({ phase: "play", trump: "coppe", manoSeat: 1, leader: 1, lastTrick: trick });
    await nextTick();
    await press(t.screens[0]!, "Vedi l'ultima");
    expect(t.screens[0]!.text()).toContain("L'ultima presa");
    expect(t.screens[2]!.text()).not.toContain("L'ultima presa");
    expect(t.sent).toHaveLength(0);
    await press(t.screens[0]!, "Chiudi l'ultima presa");
    expect(t.screens[0]!.text()).not.toContain("L'ultima presa");

    await vi.advanceTimersByTimeAsync(20_000);
    await press(t.screens[0]!, "Sveglia!");
    expect(t.sent.at(-1)).toEqual({ type: "wake", seat: 1 });
    t.phones[1]!.state.wake = { by: 0, seat: 1, n: 1 };
    await nextTick();
    expect(t.screens[1]!.text()).toContain("anna bussa: tocca a te!");

    t.phones[0]!.state.online = [0, 1, 2];
    await vi.advanceTimersByTimeAsync(180_000);
    await press(t.screens[0]!, "Metti in pausa");
    expect(t.table().paused).not.toBeNull();

    t.set({ paused: null, phase: "set_over", sets: [{ target: 31, hands: Array(3).fill({ manoSeat: 0, points: [11, 0], maraffa: false }) }] });
    await nextTick();
    expect(t.screens[0]!.text()).toContain("Set 1 vinto da");
    await press(t.screens[0]!, "Set a 41");
    await press(t.screens[1]!, "Ci sto: 41");
    expect(t.table().proposal).toEqual({ target: 41, yes: [0, 1] });
    await press(t.screens[2]!, "Fine partita");
    expect(t.table().phase).toBe("set_over");
    await press(t.screens[2]!, "Sì, finiamo");
    expect(t.table().phase).toBe("ended");
  });
});

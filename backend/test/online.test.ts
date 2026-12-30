import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  CLOSED_NOT_SEATED,
  playable,
  suitOf,
  type FromTable,
  type LfgDTO,
  type LiveMatchDTO,
  type MatchSummaryDTO,
  type OnlineTableDTO,
  type TableView,
  type ToTable,
} from "@maraffometro/shared";
import type { Bindings } from "../src/env";
import { OnlineTable } from "../src/online/table";
import { Device, stubPushService, vapidSecrets } from "./pushDevice";
import { board, call, compagnia, env, guest, json, login, resetEnv, type Session } from "./helpers";

/** A phone, as the table's end of its socket. */
class Phone {
  readyState: number = WebSocket.OPEN;
  closedWith: number | null = null;
  heard: FromTable[] = [];
  constructor(
    readonly player: string,
    readonly table: Harness,
  ) {}
  send(m: string) {
    this.heard.push(JSON.parse(m) as FromTable);
  }
  close(code: number) {
    this.readyState = WebSocket.CLOSED;
    this.closedWith = code;
  }
  async says(m: ToTable) {
    await this.table.object.webSocketMessage(this as unknown as WebSocket, JSON.stringify(m));
  }
  async hangsUp() {
    this.close(1006);
    await this.table.object.webSocketClose();
  }
  last<T extends FromTable["type"]>(type: T) {
    return this.heard.filter((m) => m.type === type).at(-1) as Extract<FromTable, { type: T }> | undefined;
  }
  get view(): TableView {
    return this.last("view")!.view;
  }
}

/** A Durable Object with its storage and sockets in memory; `wake` rebuilds it as after hibernation. */
class Harness {
  stored = new Map<string, unknown>();
  alarmAt: number | null = null;
  sockets: { socket: Phone; tags: string[] }[] = [];
  work: Promise<unknown>[] = [];
  object!: OnlineTable;
  /** The runtime holds every call until the stored state is loaded. */
  ready: Promise<void> = Promise.resolve();

  constructor() {
    this.wake();
  }

  wake() {
    const ctx = {
      storage: {
        get: async (k: string) => structuredClone(this.stored.get(k)),
        put: async (k: string, v: unknown) => void this.stored.set(k, structuredClone(v)),
        setAlarm: async (at: number) => void (this.alarmAt = at),
        deleteAll: async () => this.stored.clear(),
      },
      blockConcurrencyWhile: (f: () => Promise<void>) => (this.ready = f()),
      setWebSocketAutoResponse: () => {},
      getWebSocketAutoResponseTimestamp: () => null,
      acceptWebSocket: (socket: Phone, tags: string[]) => this.sockets.push({ socket, tags }),
      getWebSockets: () => this.sockets.map((s) => s.socket),
      getTags: (socket: Phone) => this.sockets.find((s) => s.socket === socket)!.tags,
      waitUntil: (p: Promise<unknown>) => this.work.push(p),
    };
    this.object = new OnlineTable(ctx as unknown as DurableObjectState, env as unknown as Bindings);
    return this.ready;
  }

  async phone(player: string) {
    const phone = new Phone(player, this);
    await this.object.join(phone as unknown as WebSocket, player);
    return phone;
  }
}

vi.stubGlobal("WebSocketRequestResponsePair", class {});

let tables: Map<string, Harness>;
let players: Session[];
let group: { id: string };

beforeEach(async () => {
  resetEnv();
  tables = new Map();
  env.TABLES = {
    idFromName: (name: string) => name,
    get: (name: string) => {
      if (!tables.has(name)) tables.set(name, new Harness());
      const table = tables.get(name)!;
      return {
        open: async (...args: Parameters<OnlineTable["open"]>) => (await table.ready, table.object.open(...args)),
        about: async () => (await table.ready, table.object.about()),
      };
    },
  };
  players = [];
  for (const name of ["Anna", "Bruno", "Carla", "Dino"]) players.push(await login(name));
  group = await compagnia("Poli", players[0]!, players.slice(1));
});

async function opened() {
  const { id } = await json<{ id: string }>(call("POST", "/online", players[0]!.cookie, { groupId: group.id }));
  const table = tables.get(id)!;
  const phones: Phone[] = [];
  for (const p of players) phones.push(await table.phone(p.me.id));
  return { id, table, phones };
}

async function started() {
  const t = await opened();
  for (const p of t.phones.slice(1)) await p.says({ type: "sit" });
  await t.phones[0]!.says({ type: "start" });
  return t;
}

/** Whoever the table waits for does the obvious thing, until `done`. Phones only use what they see. */
async function playUntil(phones: Phone[], done: (v: TableView) => boolean) {
  for (let i = 0; i < 5000; i++) {
    const v = phones[0]!.view;
    if (done(v)) return;
    const phone = phones.find((p) => p.view.mySeat === v.waitingFor[0])!;
    const mine = phone.view;
    const led = mine.trick[0] ? suitOf(mine.trick[0].card) : null;
    const move: Partial<Record<TableView["phase"], ToTable>> = {
      cut: { type: "cut", at: 20 },
      deal: { type: "throw_batch" },
      trumps: { type: "trump", suit: "spade" },
      play:
        mine.trick.length === 4 ? { type: "collect" } : { type: "play", card: playable(mine.myHand, led)[0]!, calls: [] },
      count: { type: "next_hand" },
    };
    await phone.says(move[v.phase]!);
  }
  throw new Error("the match never got there");
}

describe("opening and joining", () => {
  it("is for the compagnia's members", async () => {
    const eva = await login("Eva");
    expect((await call("POST", "/online", eva.cookie, { groupId: group.id })).status).toBe(403);
    expect((await call("POST", "/online", undefined, { groupId: group.id })).status).toBe(401);
    const { id } = await opened();
    expect(await json<OnlineTableDTO>(call("GET", `/online/${id}`, eva.cookie))).toMatchObject({ id, member: false, group });
    expect((await json<OnlineTableDTO>(call("GET", `/online/${id}`, players[1]!.cookie))).member).toBe(true);
  });

  it("doesn't know tables nobody opened", async () => {
    for (const id of [crypto.randomUUID(), "nope"]) {
      expect((await call("GET", `/online/${id}`, players[0]!.cookie)).status).toBe(404);
    }
  });

  it("lets a socket in only from our own pages, and only for members", async () => {
    const { id } = await opened();
    const { app } = await import("./helpers");
    const socket = (cookie: string, origin: string) =>
      app.request(`/api/v1/online/${id}/socket`, { headers: { cookie, origin, upgrade: "websocket" } }, env);
    expect((await socket(players[0]!.cookie, "https://evil.example")).status).toBe(400);
    expect((await socket((await login("Eva")).cookie, "http://localhost:5173")).status).toBe(403);
  });

  it("turns away whoever isn't seated once it has started", async () => {
    const { table } = await started();
    const late = await table.phone("someone-else");
    expect(late.closedWith).toBe(CLOSED_NOT_SEATED);
    expect(late.heard).toEqual([]);
  });

  it("says whether anyone else is seated", async () => {
    const { id, phones } = await opened();
    const about = () => json<OnlineTableDTO>(call("GET", `/online/${id}`, players[0]!.cookie));
    expect(await about()).toMatchObject({ others: false, over: false });
    await phones[1]!.says({ type: "sit" });
    expect((await about()).others).toBe(true);
    await phones[1]!.says({ type: "unseat", seat: 1 });
    expect((await about()).others).toBe(false);
  });

  it("sends away whoever was only looking when it starts", async () => {
    const { table, phones } = await opened();
    const fifth = await table.phone("someone-else");
    for (const p of phones.slice(1)) await p.says({ type: "sit" });
    await phones[0]!.says({ type: "start" });
    expect(fifth.closedWith).toBe(CLOSED_NOT_SEATED);
    expect(fifth.view.phase).toBe("lobby");
    expect(phones.map((p) => p.closedWith)).toEqual([null, null, null, null]);
  });
});

describe("a search for an online match", () => {
  const post = (path: string, body: unknown, who = players[0]!) => call("POST", path, who.cookie, body);
  const ids = () => players.map((p) => p.me.id);
  async function searching() {
    const s = await json<LfgDTO>(post("/lfg", { groupId: group.id, present: ids().slice(0, 2), place: "al bar", online: true }));
    for (const p of players.slice(2)) await call("PUT", `/lfg/${s.id}/reply`, p.cookie, { answer: "yes" });
    return { s, take: (i: number) => post(`/lfg/${s.id}/take`, { playerId: ids()[i] }) };
  }

  it("opens the table when it fills up, everyone seated and told", async () => {
    Object.assign(env, await vapidSecrets());
    const devices: Device[] = [];
    for (const p of players) {
      const device = await Device.create(p.me.name);
      await call("PUT", "/push/subscription", p.cookie, device.subscription);
      devices.push(device);
    }
    stubPushService(devices);
    const { s, take } = await searching();
    expect(s).toMatchObject({ online: true, place: null });
    expect((await json<LfgDTO>(take(2))).status).toBe("open");
    expect(tables.has(s.id) && tables.get(s.id)!.stored.size).toBeFalsy();
    expect((await json<LfgDTO>(take(3))).status).toBe("full");

    const phones = await Promise.all(ids().map((id) => tables.get(s.id)!.phone(id)));
    expect(phones[0]!.view).toMatchObject({ phase: "lobby", openerId: ids()[0], seats: ids() });
    expect(devices.map((d) => d.titles)).toEqual([
      ["Carla: ci sono", "Dino: ci sono"],
      ["Il tavolo è pronto!"],
      ["Anna cerca 2 giocatori online", "Sei dentro!", "Il tavolo è pronto!"],
      ["Anna cerca 2 giocatori online", "Il tavolo è pronto!"],
    ]);
    expect(devices[3]!.received.at(-1)!.url).toBe(`/online/${s.id}`);
  });

  it("can be tried again if the table doesn't open", async () => {
    const { s, take } = await searching();
    await take(2);
    const { get } = env.TABLES as { get: unknown };
    const quiet = vi.spyOn(console, "error").mockImplementation(() => {});
    Object.assign(env.TABLES as object, { get: () => ({ open: () => Promise.reject(new Error("down")) }) });
    expect((await take(3)).status).toBe(500);
    Object.assign(env.TABLES as object, { get });
    quiet.mockRestore();
    expect((await json<LfgDTO>(call("GET", `/lfg/${s.id}`, players[0]!.cookie))).missing).toBe(1);
    expect((await json<LfgDTO>(take(3))).status).toBe("full");
  });

  it("is refused with a guest at the table", async () => {
    const { id } = await guest(players[0]!.cookie, "Pal");
    const refusal = await json<{ error: string }>(post("/lfg", { groupId: group.id, present: [ids()[0], id], online: true }));
    expect(refusal.error).toBe("lfg_online_guest");
  });
});

describe("a match", () => {
  it("is played by four phones, recorded once, rated and badged", async () => {
    const { id, table, phones } = await started();
    await playUntil(phones, (v) => v.phase === "set_over");
    await Promise.all(table.work);
    expect(await json<LiveMatchDTO[]>(call("GET", `/live?group=${group.id}`))).toHaveLength(1);

    await phones[2]!.says({ type: "finish" });
    expect(phones[3]!.last("view")!.recorded).toBe(true);
    const matches = await json<MatchSummaryDTO[]>(call("GET", `/matches?group=${group.id}`));
    expect(matches).toMatchObject([{ id, online: true, seats: players.map((p) => ({ id: p.me.id })) }]);
    expect(await board(players[0]!.cookie, group.id)).toHaveLength(4);
    expect(await json<LiveMatchDTO[]>(call("GET", `/live?group=${group.id}`))).toEqual([]);
  });

  it("is recorded later if the database fails at the end", async () => {
    const { table, phones } = await started();
    await playUntil(phones, (v) => v.phase === "set_over");
    await Promise.all(table.work);
    const db = env.db as D1Database;
    const batch = db.batch.bind(db);
    const quiet = vi.spyOn(console, "error").mockImplementation(() => {});
    db.batch = () => Promise.reject(new Error("D1 is down"));
    await phones[0]!.says({ type: "finish" });
    quiet.mockRestore();
    expect(phones[0]!.last("view")!.recorded).toBe(false);

    db.batch = batch;
    await table.object.alarm();
    await table.object.alarm();
    expect(phones[0]!.last("view")!.recorded).toBe(true);
    expect(await json<MatchSummaryDTO[]>(call("GET", `/matches?group=${group.id}`))).toHaveLength(1);
  });

  it("leaves nothing behind if ended before a hand was finished", async () => {
    const { phones } = await started();
    for (const p of phones) await p.says({ type: "want_end", on: true });
    expect(phones[0]!.view.phase).toBe("ended");
    expect((await json<OnlineTableDTO>(call("GET", `/online/${phones[0]!.view.id}`, players[0]!.cookie))).over).toBe(true);
    expect(await json<MatchSummaryDTO[]>(call("GET", `/matches?group=${group.id}`))).toEqual([]);
  });

  it("gives back the same cards after a drop, even if the table slept", async () => {
    const { table, phones } = await started();
    await playUntil(phones, (v) => v.phase === "trumps");
    const before = phones[1]!.view.myHand;
    await phones[1]!.hangsUp();
    expect(phones[0]!.last("view")!.online).toEqual([0, 2, 3]);
    await table.wake();
    const again = await table.phone(players[1]!.me.id);
    expect(again.view.myHand).toEqual(before);
    expect(phones[0]!.last("view")!.online).toEqual([0, 1, 2, 3]);
  });

  it("goes on if the names can't be read after a sleep", async () => {
    const { table, phones } = await started();
    await table.wake();
    const db = env.db as D1Database;
    const prepare = db.prepare;
    const quiet = vi.spyOn(console, "error").mockImplementation(() => {});
    db.prepare = () => {
      throw new Error("D1 is down");
    };
    try {
      await phones.find((p) => p.view.waitingFor[0] === p.view.mySeat)!.says({ type: "cut", at: 20 });
    } finally {
      db.prepare = prepare;
      quiet.mockRestore();
    }
    for (const p of phones) expect(p.view.phase).toBe("deal");
  });

  it("pushes the turn only to a player who is away", async () => {
    Object.assign(env, await vapidSecrets());
    const devices: Device[] = [];
    for (const p of players) {
      const device = await Device.create(p.me.name);
      await call("PUT", "/push/subscription", p.cookie, device.subscription);
      devices.push(device);
    }
    stubPushService(devices);
    const { id, table, phones } = await started();
    const cutter = phones[0]!.view.waitingFor[0]!;
    const dealer = phones[0]!.view.dealer;
    await phones[dealer]!.hangsUp();
    await phones[cutter]!.says({ type: "cut", at: 20 });
    await Promise.all(table.work);
    expect(devices[dealer]!.received).toMatchObject([{ title: "Tocca a te!", url: `/online/${id}` }]);
    expect(devices.flatMap((d) => d.received)).toHaveLength(1);
  });

  it("is forgotten after a week without a move, and counts nothing", async () => {
    const { id, table, phones } = await started();
    await playUntil(phones, (v) => v.phase === "count");
    await phones[0]!.says({ type: "pause" });
    vi.useFakeTimers({ now: Date.now() + 6 * 86_400_000, toFake: ["Date"] });
    try {
      await table.object.alarm();
      expect(table.stored.size).toBe(1);
      vi.setSystemTime(Date.now() + 2 * 86_400_000);
      await table.object.alarm();
    } finally {
      vi.useRealTimers();
    }
    expect(table.stored.size).toBe(0);
    expect((await call("GET", `/online/${id}`, players[0]!.cookie)).status).toBe(404);
    expect(await json<MatchSummaryDTO[]>(call("GET", `/matches?group=${group.id}`))).toEqual([]);
  });
});

describe("messages", () => {
  it("ignores rubbish and refuses moves out of turn, telling only the sender", async () => {
    const { table, phones } = await started();
    const heard = phones.map((p) => p.heard.length);
    for (const raw of ["", "{", "[]", '{"type":"cut"}', '{"type":"trump","suit":"cuori"}']) {
      await table.object.webSocketMessage(phones[0] as unknown as WebSocket, raw);
    }
    expect(phones.map((p) => p.heard.length)).toEqual(heard);
    const idle = phones.find((p) => !p.view.waitingFor.includes(p.view.mySeat!))!;
    await idle.says({ type: "knock" });
    expect(idle.last("refused")!.refusal).toBe("not_your_turn");
    expect(phones.filter((p) => p.last("refused"))).toEqual([idle]);
  });

  it("passes on phrases and throws, not one after the other", async () => {
    const { phones } = await started();
    const [anna, bruno, carla] = phones as [Phone, Phone, Phone];
    await anna.says({ type: "say", phrase: "Te sbrighi?" });
    await anna.says({ type: "throw", what: "mattone", at: 1 });
    await bruno.says({ type: "throw", what: "pomodoro", at: 0 });
    await bruno.says({ type: "say", phrase: "gioca denari" } as unknown as ToTable);
    for (const p of phones) expect(p.last("say")).toEqual({ type: "say", by: 0, phrase: "Te sbrighi?" });
    expect(carla.heard.filter((m) => m.type === "throw")).toEqual([{ type: "throw", by: 1, what: "pomodoro", at: 0 }]);
  });

  it("chats only while no hand is being played", async () => {
    const { phones, table } = await opened();
    await phones[1]!.says({ type: "chat", text: "chi manca?" });
    expect(phones[1]!.last("refused")).toBeDefined(); // not seated yet
    for (const p of phones.slice(1)) await p.says({ type: "sit" });
    await phones[1]!.says({ type: "chat", text: "  eccomi " });
    await phones[1]!.says({ type: "chat", text: "   " });
    await phones[0]!.says({ type: "start" });
    await playUntil(phones, (v) => v.phase === "play");
    await phones[2]!.says({ type: "chat", text: "ho il tre" });
    const said = () => phones[3]!.view.chat.map((c) => c.text);
    expect(said()).toEqual(["eccomi"]);
    await playUntil(phones, (v) => v.phase === "count");
    for (let i = 0; i < 60; i++) await phones[2]!.says({ type: "chat", text: `${i}` });
    expect(said()).toHaveLength(50);
    expect(said().at(-1)).toBe("59");

    // A table stored before there was a chat.
    delete (table.stored.get("table") as { state: Partial<TableView> }).state.chat;
    await table.wake();
    await phones[0]!.says({ type: "chat", text: "ancora qui" });
    expect(said()).toEqual(["ancora qui"]);
  });

  it("shows the cutter's finger to the others only", async () => {
    const { phones } = await started();
    const cutter = phones.find((p) => p.view.waitingFor[0] === p.view.mySeat)!;
    await cutter.says({ type: "cutting", at: 12 });
    for (const p of phones) expect(p.last("cutting")?.at).toBe(p === cutter ? undefined : 12);
  });
});

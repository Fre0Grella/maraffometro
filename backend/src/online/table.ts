/**
 * One online table: a Durable Object that keeps the state, applies what the
 * phones send through the shared rules, and shows each phone its own view.
 * Sockets hibernate, so a table where everyone is thinking costs nothing.
 * See docs/design/online-matches.md.
 */
import { DurableObject } from "cloudflare:workers";
import {
  act,
  CLOSED_NOT_SEATED,
  cutterOf,
  newTable,
  SEATS,
  TEASE_MS,
  viewOf,
  waitingFor,
  type FromTable,
  type PlayerDTO,
  type Seat,
  type TableAction,
  type TableState,
  type ToTable,
} from "@maraffometro/shared";
import type { Bindings } from "../env";
import { endLive } from "../services/live";
import { playersById, toPlayerDTO } from "../services/players";
import { pushToPlayers } from "../services/push";
import { parseMessage } from "./messages";
import { recordTable, showLive } from "./record";

const MINUTE = 60_000;
/** An idle lobby, or a table over and recorded. */
const FORGET_MS = 60 * MINUTE;
/** A match nobody goes on with. */
const KEEP_MS = 7 * 24 * 60 * MINUTE;
const RECORD_RETRY_MS = MINUTE;
/** Phones ping every 15 s; one silent for this long has lost the line. */
const SILENT_MS = 45_000;

interface Saved {
  state: TableState;
  recorded: boolean;
  /** When someone last did something. */
  touchedAt: number;
}

/** Fair and unpredictable, unlike Math.random. */
const random = () => crypto.getRandomValues(new Uint32Array(1))[0]! / 2 ** 32;

export class OnlineTable extends DurableObject<Bindings> {
  private saved: Saved | null = null;
  private people: Record<string, PlayerDTO> = {};
  private recording = false;
  /** When each player last teased someone. */
  private teasedAt = new Map<string, number>();

  constructor(ctx: DurableObjectState, env: Bindings) {
    super(ctx, env);
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair("ping", "pong"));
    void ctx.blockConcurrencyWhile(async () => {
      this.saved = (await ctx.storage.get<Saved>("table")) ?? null;
      // Tables stored before there was a chat.
      if (this.saved) this.saved.state.chat ??= [];
    });
  }

  // ── Called by the routes ─────────────────────────────────────────────────

  /** Safe to repeat: a table opens once. */
  async open(id: string, groupId: string, openerId: string, others: string[] = []): Promise<void> {
    if (this.saved) return;
    this.saved = { state: newTable(id, groupId, openerId, others), recorded: false, touchedAt: 0 };
    this.save();
    await this.ctx.storage.setAlarm(Date.now() + FORGET_MS);
  }

  /** What the routes need to know of the table; null if there is no such table. */
  async about(): Promise<{ groupId: string; others: boolean; over: boolean } | null> {
    const s = this.saved?.state;
    return s ? { groupId: s.groupId, others: s.seats.filter(Boolean).length > 1, over: s.phase === "ended" } : null;
  }

  /** A phone's socket. The route has already checked who it is. */
  override async fetch(request: Request): Promise<Response> {
    const { 0: phone, 1: socket } = new WebSocketPair();
    await this.join(socket, request.headers.get(PLAYER_HEADER)!);
    return new Response(null, { status: 101, webSocket: phone });
  }

  async join(socket: WebSocket, playerId: string): Promise<void> {
    this.ctx.acceptWebSocket(socket, [playerId]);
    const s = this.saved?.state;
    if (!s || (s.phase !== "lobby" && !s.seats.includes(playerId))) {
      socket.close(CLOSED_NOT_SEATED, "not seated");
      return;
    }
    await this.showEveryone();
  }

  // ── The phones ───────────────────────────────────────────────────────────

  override async webSocketMessage(socket: WebSocket, raw: string | ArrayBuffer): Promise<void> {
    const message = parseMessage(raw);
    if (!message || !this.saved) return;
    const playerId = this.playerOf(socket);
    switch (message.type) {
      case "cutting":
      case "wake":
      case "say":
      case "throw":
        return this.moment(this.saved.state, playerId, message);
      default:
        return this.action(this.saved, socket, playerId, message);
    }
  }

  override async webSocketClose(): Promise<void> {
    await this.showEveryone();
  }

  override async webSocketError(): Promise<void> {
    await this.showEveryone();
  }

  /** The state changes and is stored before anything is awaited, so two moves can't cross. */
  private async action(saved: Saved, socket: WebSocket, playerId: string, action: TableAction): Promise<void> {
    const before = saved.state;
    const outcome = act(before, playerId, action, random, new Date().toISOString());
    if (!outcome.ok) {
      this.send(socket, { type: "refused", refusal: outcome.refusal });
      return;
    }
    const after = (saved.state = outcome.state);
    this.save();
    if (action.type === "start") this.dismissUnseated(after);
    await this.showEveryone();
    if (after.phase === "ended") {
      if (after.startedAt) await this.close();
      return;
    }
    if (after.startedAt && handsPlayed(after) + after.sets.length !== handsPlayed(before) + before.sets.length) {
      this.inBackground(showLive(this.env.db, after));
    }
    this.callAbsent(before, after);
  }

  /** Whoever was only looking at the lobby: a match has no spectators. */
  private dismissUnseated(s: TableState): void {
    for (const socket of this.sockets()) {
      if (!s.seats.includes(this.playerOf(socket))) socket.close(CLOSED_NOT_SEATED, "not seated");
    }
  }

  private async moment(s: TableState, playerId: string, m: Exclude<ToTable, TableAction>): Promise<void> {
    const by = s.seats.indexOf(playerId) as Seat;
    if (by < 0 || s.paused) return;
    switch (m.type) {
      case "cutting":
        if (s.phase === "cut" && by === cutterOf(s.dealer)) this.tellAll({ type: "cutting", at: m.at }, playerId);
        return;
      case "wake":
        if (!waitingFor(s).includes(m.seat)) return;
        this.tellAll({ type: "wake", by, seat: m.seat });
        if (!this.online(s).includes(m.seat)) this.pushTurn(s, m.seat);
        return;
      case "say":
      case "throw":
        if (Date.now() - (this.teasedAt.get(playerId) ?? 0) < TEASE_MS) return;
        this.teasedAt.set(playerId, Date.now());
        this.tellAll({ ...m, by });
        return;
    }
  }

  // ── Ending and forgetting ────────────────────────────────────────────────

  /** Over: into the history, or nowhere if no hand was finished. Tried again by the alarm. */
  private async close(): Promise<void> {
    const saved = this.saved!;
    if (saved.recorded || this.recording) return;
    this.recording = true;
    try {
      if (saved.state.sets.length > 0) {
        await recordTable(this.env.db, saved.state);
        saved.recorded = true;
        this.save();
        await this.showEveryone();
      } else {
        await endLive(this.env.db, saved.state.id, saved.state.openerId).run();
      }
      await this.ctx.storage.setAlarm(Date.now() + FORGET_MS);
    } catch (e) {
      console.error("[online] not recorded yet", saved.state.id, e);
      await this.ctx.storage.setAlarm(Date.now() + RECORD_RETRY_MS);
    } finally {
      this.recording = false;
    }
  }

  override async alarm(): Promise<void> {
    if (!this.saved) return;
    const { state, recorded, touchedAt } = this.saved;
    const unrecorded = state.phase === "ended" && state.sets.length > 0 && !recorded;
    if (unrecorded) return this.close();
    const forget = state.phase === "lobby" || state.phase === "ended" ? FORGET_MS : KEEP_MS;
    const waitingInLobby = state.phase === "lobby" && this.sockets().length > 0;
    const due = waitingInLobby ? Date.now() + FORGET_MS : touchedAt + forget;
    if (due > Date.now()) {
      await this.ctx.storage.setAlarm(due);
      return;
    }
    this.saved = null;
    for (const socket of this.sockets()) socket.close(1000, "table forgotten");
    await this.ctx.storage.deleteAll();
  }

  /** One row per move. Not awaited: the runtime holds back messages until it's written. */
  private save(): void {
    this.saved!.touchedAt = Date.now();
    void this.ctx.storage.put("table", this.saved);
  }

  // ── Telling the phones ───────────────────────────────────────────────────

  private playerOf(socket: WebSocket): string {
    return this.ctx.getTags(socket)[0]!;
  }

  private sockets(): WebSocket[] {
    return this.ctx.getWebSockets().filter((socket) => socket.readyState === WebSocket.OPEN);
  }

  private online(s: TableState): Seat[] {
    const here = new Set(this.sockets().filter((x) => !this.silent(x)).map((x) => this.playerOf(x)));
    return SEATS.filter((seat) => here.has(s.seats[seat] ?? ""));
  }

  private silent(socket: WebSocket): boolean {
    const heard = this.ctx.getWebSocketAutoResponseTimestamp(socket);
    return heard !== null && Date.now() - heard.getTime() > SILENT_MS;
  }

  private send(socket: WebSocket, message: FromTable): void {
    try {
      socket.send(JSON.stringify(message));
    } catch {
      // Gone in the meantime: it gets a whole view when it comes back.
    }
  }

  private tellAll(message: FromTable, exceptPlayer?: string): void {
    for (const socket of this.sockets()) if (this.playerOf(socket) !== exceptPlayer) this.send(socket, message);
  }

  private async showEveryone(): Promise<void> {
    if (!this.saved) return;
    await this.meet(this.saved.state);
    // Read again: someone may have moved while the names were loading.
    const saved = this.saved;
    if (!saved) return;
    const online = this.online(saved.state);
    for (const socket of this.sockets()) {
      const view = viewOf(saved.state, this.playerOf(socket));
      this.send(socket, { type: "view", view, players: this.people, online, recorded: saved.recorded });
    }
  }

  /** Loads who is seated, once each. Without their names the game still goes on. */
  private async meet(s: TableState): Promise<void> {
    const unknown = s.seats.filter((id): id is string => id !== null && !this.people[id]);
    if (unknown.length === 0) return;
    try {
      for (const [id, row] of await playersById(this.env.db, unknown)) this.people[id] = toPlayerDTO(row);
    } catch (e) {
      console.error("[online] names not loaded", e);
    }
  }

  /** A push to whoever has just become the one awaited, if their phone isn't connected. */
  private callAbsent(before: TableState, after: TableState): void {
    if (after.paused || after.phase === "set_over") return;
    const online = this.online(after);
    const already = waitingFor(before);
    for (const seat of waitingFor(after)) if (!already.includes(seat) && !online.includes(seat)) this.pushTurn(after, seat);
  }

  private pushTurn(s: TableState, seat: Seat): void {
    const message = { title: "Tocca a te!", body: "Ti aspettano al tavolo online.", tag: `online-${s.id}`, url: `/online/${s.id}` };
    const options = { ttl: 600, urgency: "high" as const, topic: `o${s.id.replace(/-/g, "")}`.slice(0, 32) };
    this.inBackground(pushToPlayers(this.env, [s.seats[seat]!], message, options));
  }

  /** Courtesies that must never hold up or break the game. */
  private inBackground(work: Promise<unknown>): void {
    this.ctx.waitUntil(work.catch((e) => console.error("[online]", e)));
  }
}

export const tableOf = (env: Bindings, id: string) => env.TABLES.get(env.TABLES.idFromName(id));

/** Set by the route from the session, never by the phone. */
export const PLAYER_HEADER = "x-player-id";

const handsPlayed = (s: TableState) => s.sets.reduce((n, set) => n + set.hands.length, 0);

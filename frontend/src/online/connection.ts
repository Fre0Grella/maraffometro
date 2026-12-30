import { onScopeDispose, reactive, readonly } from "vue";
import {
  CLOSED_NOT_SEATED,
  type FromTable,
  type PlayerDTO,
  type Seat,
  type TableRefusal,
  type TableView,
  type ToTable,
} from "@maraffometro/shared";

const RETRY_MS = [500, 1000, 2000, 5000];
/** A phone that lost signal often isn't told: no answer to a ping by the next one means the line is dead. */
const PING_MS = 15_000;

interface TableConnectionState {
  /** `closed`: the match is on and this player isn't in it. */
  status: "connecting" | "open" | "closed";
  /** Null until the first message; afterwards the latest, also while reconnecting. */
  view: TableView | null;
  players: Record<string, PlayerDTO>;
  /** Seats whose phone is connected. */
  online: Seat[];
  /** The finished match is in the history, under the table's id. */
  recorded: boolean;
  /** Where the cutter's finger is on the deck, 1 to 39; null when nobody is cutting. */
  cuttingAt: number | null;
  /** The last knock for someone slow; `n` tells two in a row apart. */
  wake: { by: Seat; seat: Seat; n: number } | null;
  refusal: { code: TableRefusal; n: number } | null;
  /** Phrases and throws of the last few seconds, oldest first. */
  teases: Tease[];
}

export type Tease = Extract<FromTable, { type: "say" | "throw" }> & { n: number };
const TEASE_SHOWN_MS = 4000;

/** This phone's line to an online table. Reconnects by itself: every view is whole, so nothing is missed. */
export function useTable(id: string) {
  const state = reactive<TableConnectionState>({
    status: "connecting",
    view: null,
    players: {},
    online: [],
    recorded: false,
    cuttingAt: null,
    wake: null,
    refusal: null,
    teases: [],
  });
  let socket: WebSocket | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let answered = true;
  let attempts = 0;
  let n = 0;

  function receive(m: FromTable) {
    switch (m.type) {
      case "view":
        if (m.view.phase !== "cut") state.cuttingAt = null;
        state.view = m.view;
        state.players = m.players;
        state.online = m.online;
        state.recorded = m.recorded;
        break;
      case "cutting":
        state.cuttingAt = m.at;
        break;
      case "wake":
        state.wake = { by: m.by, seat: m.seat, n: ++n };
        break;
      case "say":
      case "throw":
        state.teases.push({ ...m, n: ++n });
        setTimeout(() => state.teases.shift(), TEASE_SHOWN_MS);
        break;
      case "refused":
        state.refusal = { code: m.refusal, n: ++n };
        break;
    }
  }

  function connect() {
    clearTimeout(timer);
    const ws = new WebSocket(`${location.origin.replace(/^http/, "ws")}/api/v1/online/${id}/socket`);
    socket = ws;
    ws.onopen = () => {
      attempts = 0;
      answered = true;
      state.status = "open";
    };
    ws.onmessage = (e) => {
      answered = true;
      if (e.data !== "pong") receive(JSON.parse(e.data as string) as FromTable);
    };
    ws.onclose = (e) => {
      if (socket !== ws) return;
      if (e.code !== CLOSED_NOT_SEATED) return reconnect();
      socket = null;
      state.status = "closed";
    };
  }

  function reconnect() {
    socket = null;
    state.status = "connecting";
    timer = setTimeout(connect, RETRY_MS[Math.min(attempts++, RETRY_MS.length - 1)]);
  }

  function ping() {
    if (socket?.readyState !== WebSocket.OPEN) return;
    if (!answered) {
      const dead = socket;
      reconnect();
      dead.close();
      return;
    }
    answered = false;
    socket.send("ping");
  }

  /** Back in the app, or the signal is back: don't wait for the next retry. */
  function retryNow() {
    if (document.visibilityState === "visible" && !socket && state.status === "connecting") connect();
  }

  function send(message: ToTable): void {
    if (socket?.readyState === WebSocket.OPEN) socket.send(JSON.stringify(message));
  }

  connect();
  const pinging = setInterval(ping, PING_MS);
  document.addEventListener("visibilitychange", retryNow);
  window.addEventListener("online", retryNow);
  onScopeDispose(() => {
    document.removeEventListener("visibilitychange", retryNow);
    window.removeEventListener("online", retryNow);
    clearInterval(pinging);
    clearTimeout(timer);
    const ws = socket;
    socket = null;
    ws?.close();
  });

  return {
    state: readonly(state) as Readonly<TableConnectionState>,
    send,
  };
}

export type TableConnection = ReturnType<typeof useTable>;

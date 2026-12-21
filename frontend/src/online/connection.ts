import { onScopeDispose, reactive, readonly } from "vue";
import {
  CLOSED_NOT_SEATED,
  type FromTable,
  type PlayedCard,
  type PlayerDTO,
  type Seat,
  type TableRefusal,
  type TableView,
  type ToTable,
} from "@maraffometro/shared";

const RETRY_MS = [500, 1000, 2000, 5000];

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
  /** Shown to everyone when someone asks; `dismissLastTrick` hides it here. */
  lastTrick: { by: Seat; trick: PlayedCard[] } | null;
  /** The last knock for someone slow; `n` tells two in a row apart. */
  wake: { by: Seat; seat: Seat; n: number } | null;
  refusal: { code: TableRefusal; n: number } | null;
}

/** This phone's line to an online table. Reconnects by itself: every view is whole, so nothing is missed. */
export function useTable(id: string) {
  const state = reactive<TableConnectionState>({
    status: "connecting",
    view: null,
    players: {},
    online: [],
    recorded: false,
    cuttingAt: null,
    lastTrick: null,
    wake: null,
    refusal: null,
  });
  let socket: WebSocket | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;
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
      case "last_trick":
        state.lastTrick = { by: m.by, trick: m.trick };
        break;
      case "wake":
        state.wake = { by: m.by, seat: m.seat, n: ++n };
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
      state.status = "open";
    };
    ws.onmessage = (e) => receive(JSON.parse(e.data as string) as FromTable);
    ws.onclose = (e) => {
      if (socket !== ws) return;
      socket = null;
      if (e.code === CLOSED_NOT_SEATED) {
        state.status = "closed";
        return;
      }
      state.status = "connecting";
      timer = setTimeout(connect, RETRY_MS[Math.min(attempts++, RETRY_MS.length - 1)]);
    };
  }

  /** Back in the app, or the signal is back: don't wait for the next retry. */
  function retryNow() {
    if (document.visibilityState === "visible" && !socket && state.status === "connecting") connect();
  }

  function send(message: ToTable): void {
    if (socket?.readyState === WebSocket.OPEN) socket.send(JSON.stringify(message));
  }

  connect();
  document.addEventListener("visibilitychange", retryNow);
  window.addEventListener("online", retryNow);
  onScopeDispose(() => {
    document.removeEventListener("visibilitychange", retryNow);
    window.removeEventListener("online", retryNow);
    clearTimeout(timer);
    const ws = socket;
    socket = null;
    ws?.close();
  });

  return {
    state: readonly(state) as Readonly<TableConnectionState>,
    send,
    dismissLastTrick: () => {
      state.lastTrick = null;
    },
  };
}

export type TableConnection = ReturnType<typeof useTable>;

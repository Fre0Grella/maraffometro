/**
 * An online table, from the lobby to the last set, as a pure function:
 * `act` takes the state and what a player does, and answers the next state
 * or why not. The Durable Object keeps the state and carries messages; it
 * knows no rules. See docs/design/online-matches.md.
 */
import { CHAT_KEPT, type ChatLine, type Phrase, type Throwable } from "./teasing";
import {
  callsAllowed,
  playable,
  shuffled,
  suitOf,
  thirdsOf,
  trueCalls,
  winningCard,
  type Call,
  type Card,
  type Suit,
} from "./cards";
import type { GroupRefDTO, PlayerDTO } from "./dto";
import {
  handScore,
  nextManoSeat,
  scoreMatch,
  scoreSet,
  SEATS,
  teamOfSeat,
  type Hand,
  type Seat,
  type SetRecord,
  type SetTarget,
} from "./rules";

/**
 * - `lobby`: finding seats
 * - `cut`: the cutter cuts the deck or knocks on it
 * - `deal`: the dealer throws the batches (after a knock, first says how)
 * - `trumps`: the player di mano names trumps
 * - `play`: the ten tricks
 * - `count`: the hand is over and counted; the next dealer gathers the cards
 * - `set_over`: play another set, or stop
 * - `ended`: over; recorded if anything was played
 */
export type TablePhase = "lobby" | "cut" | "deal" | "trumps" | "play" | "count" | "set_over" | "ended";

export const CARDS_EACH = 10;

/** How the cards go round: everyone gets the first batch, then everyone the second… */
export interface Dealing {
  /** 1 is counterclockwise, the direction of play. */
  direction: 1 | -1;
  first: Seat;
  /** Cards per batch; they add up to 10. */
  batches: number[];
}

export interface PlayedCard {
  seat: Seat;
  card: Card;
  calls: Call[];
}

export interface TableState {
  id: string;
  groupId: string;
  openerId: string;
  /** When the first hand started; null in the lobby. */
  startedAt: string | null;
  phase: TablePhase;
  /** Player ids. */
  seats: [string | null, string | null, string | null, string | null];
  target: SetTarget;
  /** The match is on hold; who is ready to go on. */
  paused: { ready: Seat[] } | null;
  dealer: Seat;
  /** Null until the cards are dealt, when whoever has the 4 of denari leads. */
  manoSeat: Seat | null;
  /** Cards not dealt yet, top first. */
  deck: Card[];
  /** Null after a knock, until the dealer chooses. */
  dealing: Dealing | null;
  /** Batches already thrown, counted one player at a time. */
  thrown: number;
  hands: [Card[], Card[], Card[], Card[]];
  trump: Suit | null;
  leader: Seat;
  trick: PlayedCard[];
  lastTrick: PlayedCard[] | null;
  /** Tricks taken and their value in thirds, by team. */
  piles: [{ tricks: number; thirds: number }, { tricks: number; thirds: number }];
  maraffa: boolean;
  /** The sets so far, the current one last. */
  sets: SetRecord[];
  /** Another set, once all four agree on its target. */
  proposal: { target: SetTarget; yes: Seat[] } | null;
  /** Who wants to end the match early. */
  wantEnd: Seat[];
  /** The latest lines, oldest first; gone with the table. */
  chat: ChatLine[];
}

export type TableAction =
  | { type: "sit" }
  | { type: "unseat"; seat: Seat }
  | { type: "swap"; a: Seat; b: Seat }
  | { type: "target"; target: SetTarget }
  | { type: "start" }
  | { type: "cut"; at: number }
  | { type: "knock" }
  | { type: "dealing"; dealing: Dealing }
  | { type: "throw_batch" }
  | { type: "trump"; suit: Suit }
  | { type: "play"; card: Card; calls: Call[] }
  | { type: "collect" }
  | { type: "next_hand" }
  | { type: "another_set"; target: SetTarget }
  | { type: "finish" }
  | { type: "want_end"; on: boolean }
  | { type: "chat"; text: string }
  | { type: "pause" }
  | { type: "resume" };

/** Why an action is refused. Mostly a phone acting on a view that just changed. */
export type TableRefusal = "not_seated" | "not_opener" | "table_full" | "not_now" | "not_your_turn" | "illegal";

export type TableOutcome = { ok: true; state: TableState } | { ok: false; refusal: TableRefusal };

/** `others` are seated already, when a search for players filled the table. */
export function newTable(id: string, groupId: string, openerId: string, others: string[] = []): TableState {
  return {
    id,
    groupId,
    openerId,
    startedAt: null,
    phase: "lobby",
    seats: [openerId, others[0] ?? null, others[1] ?? null, others[2] ?? null],
    target: 41,
    paused: null,
    dealer: 0,
    sets: [],
    proposal: null,
    wantEnd: [],
    chat: [],
    ...clearedHand([]),
  };
}

/** Everything that starts afresh with each hand. */
function clearedHand(deck: Card[]) {
  return {
    manoSeat: null as Seat | null,
    deck,
    dealing: null as Dealing | null,
    thrown: 0,
    hands: [[], [], [], []] as TableState["hands"],
    trump: null as Suit | null,
    leader: 0 as Seat,
    trick: [] as PlayedCard[],
    lastTrick: null as PlayedCard[] | null,
    piles: [
      { tricks: 0, thirds: 0 },
      { tricks: 0, thirds: 0 },
    ] as TableState["piles"],
    maraffa: false,
  };
}

const seatAt = (n: number) => (((n % 4) + 4) % 4) as Seat;
/** Sits on the dealer's left, the player who has just played before them. */
export const cutterOf = (dealer: Seat) => seatAt(dealer - 1);
/** Who gets the batch thrown after `thrown` others. */
export const recipientOf = (d: Dealing, thrown: number) => seatAt(d.first + d.direction * (thrown % 4));

/** Whom the table is waiting for; everybody at the end of a set. */
export function waitingFor(s: TableState): Seat[] {
  switch (s.phase) {
    case "cut":
      return [cutterOf(s.dealer)];
    case "deal":
      return [s.dealer];
    case "trumps":
      return [s.manoSeat!];
    case "play":
      return [s.trick.length === 4 ? trickWinner(s) : seatAt(s.leader + s.trick.length)];
    case "count":
      return [nextDealer(s)];
    case "set_over":
      return SEATS.filter((seat) => !s.proposal?.yes.includes(seat));
    case "lobby":
    case "ended":
      return [];
  }
}

/** No writing to each other with a hand's cards already seen and still to play. */
export const canChat = (s: Pick<TableState, "phase" | "paused">) =>
  !!s.paused || (s.phase !== "deal" && s.phase !== "trumps" && s.phase !== "play");

function trickWinner(s: TableState): Seat {
  return s.trick[winningCard(s.trick.map((p) => p.card), s.trump!)]!.seat;
}

/** The player di mano of a hand deals the next one. */
const nextDealer = (s: TableState) => s.manoSeat!;

function validDealing(d: Dealing): boolean {
  return d.batches.every((n) => Number.isInteger(n) && n > 0) && d.batches.reduce((a, b) => a + b, 0) === CARDS_EACH;
}

export function act(before: TableState, playerId: string, action: TableAction, random: () => number, now: string): TableOutcome {
  const s = JSON.parse(JSON.stringify(before)) as TableState;
  const refuse = (refusal: TableRefusal): TableOutcome => ({ ok: false, refusal });
  const done: TableOutcome = { ok: true, state: s };
  const at = s.seats.indexOf(playerId);
  const opener = playerId === s.openerId;

  if (action.type === "sit") {
    if (s.phase !== "lobby") return refuse("not_now");
    if (at >= 0) return done;
    const free = s.seats.indexOf(null);
    if (free < 0) return refuse("table_full");
    s.seats[free] = playerId;
    return done;
  }

  if (at < 0) return refuse("not_seated");
  const seat = at as Seat;

  switch (action.type) {
    // The lobby
    case "unseat":
      if (s.phase !== "lobby") return refuse("not_now");
      if (action.seat !== seat && !opener) return refuse("not_opener");
      if (s.seats[action.seat] === s.openerId) return refuse("illegal");
      s.seats[action.seat] = null;
      return done;
    case "swap":
      if (s.phase !== "lobby") return refuse("not_now");
      if (!opener) return refuse("not_opener");
      [s.seats[action.a], s.seats[action.b]] = [s.seats[action.b], s.seats[action.a]];
      return done;
    case "target":
      if (s.phase !== "lobby") return refuse("not_now");
      if (!opener) return refuse("not_opener");
      s.target = action.target;
      return done;
    case "start":
      if (s.phase !== "lobby" || s.seats.includes(null)) return refuse("not_now");
      if (!opener) return refuse("not_opener");
      s.startedAt = now;
      startSet(s, s.target, seatAt(Math.floor(random() * 4)), random);
      return done;

    case "chat":
      if (!canChat(s)) return refuse("not_now");
      s.chat = [...s.chat, { by: playerId, text: action.text, at: now }].slice(-CHAT_KEPT);
      return done;

    // Holding and ending: open to anyone seated, whoever's turn it is
    case "pause":
      if (s.phase === "lobby" || s.phase === "ended" || s.paused) return refuse("not_now");
      s.paused = { ready: [] };
      return done;
    case "resume":
      if (!s.paused) return refuse("not_now");
      s.paused.ready = withSeat(s.paused.ready, seat);
      if (s.paused.ready.length === 4) s.paused = null;
      return done;
    case "want_end":
      if (s.phase === "lobby" || s.phase === "ended") return refuse("not_now");
      s.wantEnd = action.on ? withSeat(s.wantEnd, seat) : s.wantEnd.filter((x) => x !== seat);
      if (s.wantEnd.length === 4) end(s);
      return done;
  }

  if (s.paused) return refuse("not_now");
  if (s.phase !== PHASE_OF[action.type]) return refuse("not_now");
  if (!waitingFor(s).includes(seat) && s.phase !== "set_over") return refuse("not_your_turn");

  switch (action.type) {
    case "cut":
      if (!Number.isInteger(action.at) || action.at < 1 || action.at >= s.deck.length) return refuse("illegal");
      s.deck = [...s.deck.slice(action.at), ...s.deck.slice(0, action.at)];
      s.dealing = { direction: 1, first: nextManoSeat(s.dealer), batches: [5, 5] };
      s.phase = "deal";
      return done;
    case "knock":
      s.phase = "deal";
      return done;
    case "dealing":
      if (s.dealing) return refuse("not_now");
      if (!validDealing(action.dealing)) return refuse("illegal");
      s.dealing = action.dealing;
      return done;
    case "throw_batch": {
      if (!s.dealing) return refuse("not_now");
      const size = s.dealing.batches[Math.floor(s.thrown / 4)]!;
      s.hands[recipientOf(s.dealing, s.thrown)].push(...s.deck.splice(0, size));
      s.thrown++;
      if (s.deck.length === 0) {
        s.manoSeat ??= s.hands.findIndex((h) => h.includes("denari_4")) as Seat;
        s.leader = s.manoSeat;
        s.phase = "trumps";
      }
      return done;
    }
    case "trump":
      s.trump = action.suit;
      s.phase = "play";
      return done;
    case "play": {
      if (s.trick.length === 4) return refuse("not_now");
      const hand = s.hands[seat];
      const led = s.trick[0] ? suitOf(s.trick[0].card) : null;
      if (!playable(hand, led).includes(action.card)) return refuse("illegal");
      const opening = s.piles[0].tricks + s.piles[1].tricks === 0;
      const possible = led ? [] : trueCalls(hand, action.card, s.trump!, opening);
      if (!callsAllowed(action.calls, possible)) return refuse("illegal");
      s.trick.push({ seat, card: action.card, calls: action.calls });
      s.hands[seat] = hand.filter((c) => c !== action.card);
      if (action.calls.includes("maraffa")) s.maraffa = true;
      return done;
    }
    case "collect": {
      if (s.trick.length < 4) return refuse("not_now");
      const pile = s.piles[teamOfSeat(seat)];
      pile.tricks++;
      for (const p of s.trick) pile.thirds += thirdsOf(p.card);
      s.lastTrick = s.trick;
      s.trick = [];
      s.leader = seat;
      if (s.hands[seat].length === 0) {
        pile.thirds += 3; // the last trick is worth a point
        endHand(s);
      }
      return done;
    }
    case "next_hand":
      startHand(s, nextDealer(s), nextManoSeat(s.manoSeat!), random);
      return done;
    case "another_set":
      if (s.proposal?.target !== action.target) s.proposal = { target: action.target, yes: [] };
      s.proposal.yes = withSeat(s.proposal.yes, seat);
      if (s.proposal.yes.length === 4) startSet(s, action.target, nextDealer(s), random);
      return done;
    case "finish":
      end(s);
      return done;
  }
}

const PHASE_OF = {
  cut: "cut",
  knock: "cut",
  dealing: "deal",
  throw_batch: "deal",
  trump: "trumps",
  play: "play",
  collect: "play",
  next_hand: "count",
  another_set: "set_over",
  finish: "set_over",
} as const satisfies Partial<Record<TableAction["type"], TablePhase>>;

const withSeat = (seats: Seat[], seat: Seat) => (seats.includes(seat) ? seats : [...seats, seat]);

function startHand(s: TableState, dealer: Seat, mano: Seat | null, random: () => number): void {
  Object.assign(s, clearedHand(shuffled(random)), { dealer, manoSeat: mano, phase: "cut" });
}

/** With the sets level (the first, a decider) the 4 of denari says who leads; otherwise the rotation carries on. */
function startSet(s: TableState, target: SetTarget, dealer: Seat, random: () => number): void {
  const [a, b] = scoreMatch(s).setsWon;
  s.sets.push({ target, hands: [] });
  s.proposal = null;
  startHand(s, dealer, a === b ? null : nextManoSeat(dealer), random);
}

function endHand(s: TableState): void {
  const set = s.sets.at(-1)!;
  set.hands.push({
    manoSeat: s.manoSeat!,
    points: [Math.floor(s.piles[0].thirds / 3), Math.floor(s.piles[1].thirds / 3)],
    maraffa: s.maraffa,
  });
  s.phase = scoreSet(set).winner === null ? "count" : "set_over";
}

function end(s: TableState): void {
  s.phase = "ended";
  s.paused = null;
  s.sets = s.sets.filter((set) => set.hands.length > 0);
}

// ── What each phone sees ───────────────────────────────────────────────────

/** A table as one player may see it: their own cards, and only how many the others hold. */
export interface TableView
  extends Omit<TableState, "deck" | "hands" | "piles" | "maraffa" | "leader"> {
  mySeat: Seat | null;
  myHand: Card[];
  handSizes: [number, number, number, number];
  /** Tricks taken by each team; what they're worth stays hidden until the count. */
  tricksTaken: [number, number];
  /** Whom the table is waiting for. */
  waitingFor: Seat[];
  /** The current set's score, up to the last finished hand. */
  score: [number, number];
  setsWon: [number, number];
  /** The hand just finished, to count it out: at `count` and `set_over`. */
  lastHand: { hand: Hand; score: [number, number] } | null;
}

export function viewOf(s: TableState, playerId: string): TableView {
  const { deck: _deck, hands, piles, maraffa: _maraffa, leader: _leader, ...open } = s;
  const at = s.seats.indexOf(playerId);
  const set = s.sets.at(-1);
  const counting = s.phase === "count" || s.phase === "set_over";
  const hand = counting ? set!.hands.at(-1)! : null;
  return {
    ...open,
    mySeat: at < 0 ? null : (at as Seat),
    myHand: hands[at] ?? [],
    handSizes: hands.map((h) => h.length) as TableView["handSizes"],
    tricksTaken: [piles[0].tricks, piles[1].tricks],
    waitingFor: waitingFor(s),
    score: set ? scoreSet(set).score : [0, 0],
    setsWon: scoreMatch(s).setsWon,
    lastHand: hand && { hand, score: handScore(hand) },
  };
}

// ── Messages on the socket ─────────────────────────────────────────────────

/** Passing moments: shown to whoever is there, never part of the state. */
export type TableMoment =
  /** Where the cutter's finger is on the deck, 1 to 39. */
  | { type: "cutting"; at: number }
  /** A knock on the table for whoever is slow. */
  | { type: "wake"; seat: Seat }
  | { type: "say"; phrase: Phrase }
  | { type: "throw"; what: Throwable; at: Seat };

export type ToTable = TableAction | TableMoment;

export type FromTable =
  | { type: "view"; view: TableView; players: Record<string, PlayerDTO>; online: Seat[]; recorded: boolean }
  | { type: "refused"; refusal: TableRefusal }
  | { type: "cutting"; at: number }
  | { type: "wake"; by: Seat; seat: Seat }
  | { type: "say"; by: Seat; phrase: Phrase }
  | { type: "throw"; by: Seat; what: Throwable; at: Seat };

/** The socket's close code for someone who isn't at a table already playing: no use reconnecting. */
export const CLOSED_NOT_SEATED = 4001;

/** `GET /online/:id`: what the link shows before the socket opens. */
export interface OnlineTableDTO {
  id: string;
  group: GroupRefDTO;
  /** The caller belongs to that compagnia: only members can open the socket. */
  member: boolean;
  /** Not just its opener: someone else is seated too. */
  others: boolean;
  over: boolean;
}

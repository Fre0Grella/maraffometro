/**
 * What the phones are told about a search for players, and who is told.
 * Deliberately few pushes: the count going down and the end reach only those
 * who asked to hear it; everyone else sees the live state when they open the
 * notification. See docs/design/lfg.md, "Which pushes are sent".
 */
import { answerText, missingText, playersText, type LfgDTO, type LfgReplyDTO } from "@maraffometro/shared";
import type { Bindings } from "../env";
import { pushToPlayers, type PushMessage } from "./push";

const HALF_HOUR = 30 * 60;

const page = (s: LfgDTO) => `/lfg/${s.id}`;
/** One notification per search on the phone: each replaces the last. */
const tag = (s: LfgDTO) => `lfg-${s.id}`;
/** The searcher's own, so answers don't replace the call. */
const repliesTag = (s: LfgDTO) => `lfg-${s.id}-replies`;
/** Push-service topic (≤ 32 characters): an undelivered older message is dropped. */
const topic = (s: LfgDTO, kind: string) => `${kind}${s.id.replace(/-/g, "")}`.slice(0, 32);

/** The call, to everyone in `to`. Kept by the push service until the search expires. */
export function callPlayers(env: Bindings, s: LfgDTO, to: string[], now = Date.now()): Promise<void> {
  const message: PushMessage = {
    title: `${s.searcher.name} cerca ${playersText(s.missing)}${s.online ? " online" : ""}`,
    body: `${s.place ? `${s.place} · ` : ""}${s.group.name}. Ci sei?`,
    tag: tag(s),
    url: page(s),
  };
  const ttl = Math.max(60, Math.floor((Date.parse(s.expiresAt) - now) / 1000));
  return pushToPlayers(env, to, message, { ttl, urgency: "high", topic: topic(s, "c") });
}

/** Someone answered: the searcher hears it, whatever they're doing. */
export function tellSearcher(env: Bindings, s: LfgDTO, name: string, r: LfgReplyDTO): Promise<void> {
  const message: PushMessage = {
    title: `${name}: ${answerText(r)}`,
    body: r.comment ?? (s.missing > 0 ? missingText(s.missing) : s.group.name),
    tag: repliesTag(s),
    url: page(s),
  };
  return pushToPlayers(env, [s.searcher.id], message, { ttl: HALF_HOUR, urgency: "high", topic: topic(s, "r") });
}

export function tellTaken(env: Bindings, s: LfgDTO, playerId: string): Promise<void> {
  const message: PushMessage = {
    title: "Sei dentro!",
    body: s.online
      ? `Si gioca online con ${s.searcher.name}: ti avviso quando il tavolo è pronto.`
      : `${s.searcher.name} ti aspetta${s.place ? ` ${s.place}` : ""}`,
    tag: tag(s),
    url: page(s),
  };
  return pushToPlayers(env, [playerId], message, { ttl: HALF_HOUR, urgency: "high" });
}

/** An online search is full and its table is open: everyone seated but the searcher, who opened it, goes there. */
export function tellTableReady(env: Bindings, s: LfgDTO): Promise<void> {
  const message: PushMessage = {
    title: "Il tavolo è pronto!",
    body: `Siete in quattro: ${s.searcher.name} ti aspetta al tavolo online, hai già il posto.`,
    tag: tag(s),
    url: `/online/${s.id}`,
  };
  const to = s.seats.map((x) => x.player.id).filter((id) => id !== s.searcher.id);
  return pushToPlayers(env, to, message, { ttl: HALF_HOUR, urgency: "high" });
}

/** The table filled up or the search stopped: those still waiting to come are told. */
export function tellClosed(env: Bindings, s: LfgDTO, to: string[]): Promise<void> {
  const message: PushMessage =
    s.status === "full"
      ? { title: "Tavolo al completo", body: `${s.searcher.name} ha trovato tutti. Grazie lo stesso!`, tag: tag(s), url: page(s) }
      : { title: `${s.searcher.name} ha smesso di cercare`, body: s.group.name, tag: tag(s), url: page(s) };
  return pushToPlayers(env, to, message, { ttl: HALF_HOUR, urgency: "normal" });
}

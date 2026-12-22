/**
 * Looking for players: a searcher at a table with empty seats calls the
 * compagnia, people answer, the searcher takes them until the table is full.
 * Rules and storage only; what the phones are told is in lfgNotices.ts.
 * See docs/design/lfg.md.
 */
import {
  TABLE_SEATS,
  type LfgDTO,
  type LfgReplyDTO,
  type LfgReplyEntryDTO,
  type LfgStatus,
} from "@maraffometro/shared";
import { getGroup, toGroupRef } from "./groups";
import { playersAtATable } from "./live";
import { playersById, toPlayerDTO } from "./players";

/** Searches older than this are deleted when a new one starts. */
const FORGET_MS = 30 * 86_400_000;

export interface SearchRow {
  id: string;
  group_id: string;
  searcher_id: string;
  place: string | null;
  online: number;
  status: "open" | "full" | "stopped";
  called: number;
  created_at: string;
  expires_at: string;
  closed_at: string | null;
}

interface SeatRow {
  player_id: string;
  position: number;
  taken_at: string | null;
}

interface ReplyRow {
  player_id: string;
  answer: LfgReplyDTO["answer"];
  eta_minutes: number | null;
  comment: string | null;
  updated_at: string;
}

export type LfgError = "lfg_closed" | "lfg_table_full" | "lfg_not_available";
export type LfgResult = { ok: true } | { ok: false; error: LfgError };

/** Changes are for open searches only. */
async function whileOpen(search: SearchRow, now: number, write: () => Promise<unknown>): Promise<LfgResult> {
  if (statusOf(search, now) !== "open") return { ok: false, error: "lfg_closed" };
  await write();
  return { ok: true };
}

export function statusOf(s: SearchRow, now = Date.now()): LfgStatus {
  return s.status === "open" && Date.parse(s.expires_at) <= now ? "expired" : s.status;
}

export async function getSearch(db: D1Database, id: string): Promise<SearchRow | null> {
  return db.prepare("SELECT * FROM lfg_searches WHERE id = ?").bind(id).first<SearchRow>();
}

async function seatsOf(db: D1Database, searchId: string): Promise<SeatRow[]> {
  const { results } = await db
    .prepare("SELECT player_id, position, taken_at FROM lfg_seats WHERE search_id = ? ORDER BY position")
    .bind(searchId)
    .all<SeatRow>();
  return results;
}

async function repliesOf(db: D1Database, searchId: string): Promise<ReplyRow[]> {
  const { results } = await db
    .prepare("SELECT player_id, answer, eta_minutes, comment, updated_at FROM lfg_replies WHERE search_id = ?")
    .bind(searchId)
    .all<ReplyRow>();
  return results;
}

/** The searcher's open searches; a new one replaces them. */
async function openSearchesBy(db: D1Database, searcherId: string, now: number): Promise<SearchRow[]> {
  const { results } = await db
    .prepare("SELECT * FROM lfg_searches WHERE searcher_id = ? AND status = 'open' AND expires_at > ?")
    .bind(searcherId, new Date(now).toISOString())
    .all<SearchRow>();
  return results;
}

/**
 * Starts a search with `present` at the table (already checked as seatable),
 * stopping the searcher's previous one. Answers the new search and the ones
 * it stopped.
 */
export async function startSearch(
  db: D1Database,
  input: { groupId: string; searcherId: string; present: string[]; place: string | null; online: boolean; minutes: number },
  now = Date.now(),
): Promise<{ search: SearchRow; stopped: SearchRow[] }> {
  const stopped = await openSearchesBy(db, input.searcherId, now);
  const at = new Date(now).toISOString();
  const search: SearchRow = {
    id: crypto.randomUUID(),
    group_id: input.groupId,
    searcher_id: input.searcherId,
    place: input.online ? null : input.place,
    online: input.online ? 1 : 0,
    status: "open",
    called: 0,
    created_at: at,
    expires_at: new Date(now + input.minutes * 60_000).toISOString(),
    closed_at: null,
  };
  await db.batch([
    db
      .prepare("UPDATE lfg_searches SET status = 'stopped', closed_at = ?1 WHERE searcher_id = ?2 AND status = 'open'")
      .bind(at, input.searcherId),
    db.prepare("DELETE FROM lfg_searches WHERE created_at < ?").bind(new Date(now - FORGET_MS).toISOString()),
    db
      .prepare(
        `INSERT INTO lfg_searches (id, group_id, searcher_id, place, online, status, created_at, expires_at)
         VALUES (?, ?, ?, ?, ?, 'open', ?, ?)`,
      )
      .bind(search.id, search.group_id, search.searcher_id, search.place, search.online, search.created_at, search.expires_at),
    db
      .prepare(
        `INSERT INTO lfg_seats (search_id, player_id, position)
         SELECT ?1, value, key FROM json_each(?2)`,
      )
      .bind(search.id, JSON.stringify(input.present)),
  ]);
  return { search, stopped: stopped.map((s) => ({ ...s, status: "stopped", closed_at: at })) };
}

/**
 * Who a search calls: the compagnia's registered members who want its calls
 * and have a device to get them on; not those at this table, nor anyone at a
 * table right now.
 */
export async function whoToCall(db: D1Database, search: SearchRow, now = Date.now()): Promise<string[]> {
  const seated = new Set((await seatsOf(db, search.id)).map((s) => s.player_id));
  const busy = await playersAtATable(db, now);
  const { results } = await db
    .prepare(
      `SELECT gm.player_id FROM group_members gm JOIN players p ON p.id = gm.player_id
        WHERE gm.group_id = ? AND gm.removed_at IS NULL AND gm.lfg_push = 1
          AND p.google_sub IS NOT NULL AND p.deleted_at IS NULL
          AND EXISTS (SELECT 1 FROM push_subscriptions s WHERE s.player_id = p.id)`,
    )
    .bind(search.group_id)
    .all<{ player_id: string }>();
  return results.map((r) => r.player_id).filter((id) => id !== search.searcher_id && !seated.has(id) && !busy.has(id));
}

export async function recordCalled(db: D1Database, searchId: string, called: number): Promise<void> {
  await db.prepare("UPDATE lfg_searches SET called = ? WHERE id = ?").bind(called, searchId).run();
}

/**
 * Stores the player's answer, replacing any earlier one. Someone taken who
 * now says no (or takes back their answer) frees their seat.
 */
export async function reply(
  db: D1Database,
  search: SearchRow,
  playerId: string,
  r: LfgReplyDTO,
  now = Date.now(),
): Promise<LfgResult> {
  const stmts = [
    db
      .prepare(
        `INSERT INTO lfg_replies (search_id, player_id, answer, eta_minutes, comment, updated_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6)
         ON CONFLICT (search_id, player_id) DO UPDATE SET answer = ?3, eta_minutes = ?4, comment = ?5, updated_at = ?6`,
      )
      .bind(search.id, playerId, r.answer, r.etaMinutes, r.comment, new Date(now).toISOString()),
  ];
  if (r.answer !== "yes" && r.answer !== "later") stmts.push(releaseStatement(db, search.id, playerId));
  return whileOpen(search, now, () => db.batch(stmts));
}

function releaseStatement(db: D1Database, searchId: string, playerId: string): D1PreparedStatement {
  return db
    .prepare("DELETE FROM lfg_seats WHERE search_id = ? AND player_id = ? AND taken_at IS NOT NULL")
    .bind(searchId, playerId);
}

/**
 * The searcher takes someone who said they're coming. Taking the last
 * missing player closes the search as full, after `onFull` has worked: if it
 * fails nothing is stored, and taking them again retries it.
 */
export async function take(
  db: D1Database,
  search: SearchRow,
  playerId: string,
  onFull: (seated: string[]) => Promise<void>,
  now = Date.now(),
): Promise<{ ok: true; added: boolean; full: boolean } | { ok: false; error: LfgError }> {
  if (statusOf(search, now) !== "open") return { ok: false, error: "lfg_closed" };
  const seats = await seatsOf(db, search.id);
  if (seats.some((s) => s.player_id === playerId)) return { ok: true, added: false, full: false };
  if (seats.length >= TABLE_SEATS) return { ok: false, error: "lfg_table_full" };
  const answer = (await repliesOf(db, search.id)).find((r) => r.player_id === playerId)?.answer;
  if (answer !== "yes" && answer !== "later") return { ok: false, error: "lfg_not_available" };

  const full = seats.length + 1 === TABLE_SEATS;
  const at = new Date(now).toISOString();
  const taken = new Set(seats.map((s) => s.position));
  const position = [...Array(TABLE_SEATS).keys()].find((p) => !taken.has(p))!;
  const stmts = [
    db
      .prepare("INSERT INTO lfg_seats (search_id, player_id, position, taken_at) VALUES (?, ?, ?, ?)")
      .bind(search.id, playerId, position, at),
  ];
  if (full) {
    stmts.push(closeStatement(db, search.id, "full", at));
    await onFull([...seats.map((s) => s.player_id), playerId]);
  }
  await db.batch(stmts);
  return { ok: true, added: true, full };
}

/** The searcher gives a taken seat back, while the search is open. */
export function untake(db: D1Database, search: SearchRow, playerId: string, now = Date.now()): Promise<LfgResult> {
  return whileOpen(search, now, () => releaseStatement(db, search.id, playerId).run());
}

function closeStatement(db: D1Database, searchId: string, status: "full" | "stopped", at: string): D1PreparedStatement {
  return db
    .prepare("UPDATE lfg_searches SET status = ?, closed_at = ? WHERE id = ? AND status = 'open'")
    .bind(status, at, searchId);
}

export function stop(db: D1Database, search: SearchRow, now = Date.now()): Promise<LfgResult> {
  return whileOpen(search, now, () => closeStatement(db, search.id, "stopped", new Date(now).toISOString()).run());
}

export function setPlace(db: D1Database, search: SearchRow, place: string | null, now = Date.now()): Promise<LfgResult> {
  return whileOpen(search, now, () =>
    db.prepare("UPDATE lfg_searches SET place = ? WHERE id = ?").bind(place, search.id).run(),
  );
}

/** Those who said they'd come and weren't taken: they're owed the outcome. */
export async function leftWaiting(db: D1Database, searchId: string): Promise<string[]> {
  const seated = new Set((await seatsOf(db, searchId)).map((s) => s.player_id));
  return (await repliesOf(db, searchId))
    .filter((r) => (r.answer === "yes" || r.answer === "later") && !seated.has(r.player_id))
    .map((r) => r.player_id);
}

/** Order of the answers on the page: coming now, coming later (soonest first), comments, not coming. */
function replyOrder(r: ReplyRow): number {
  switch (r.answer) {
    case "yes":
      return 0;
    case "later":
      return 1 + (r.eta_minutes ?? 0) / 1000;
    case null:
      return 2;
    case "no":
      return 3;
  }
}

export async function searchDetail(db: D1Database, s: SearchRow, viewerId: string, now = Date.now()): Promise<LfgDTO> {
  const [seats, replies, group] = await Promise.all([seatsOf(db, s.id), repliesOf(db, s.id), getGroup(db, s.group_id)]);
  const people = await playersById(db, [s.searcher_id, ...seats.map((x) => x.player_id), ...replies.map((r) => r.player_id)]);
  const takenIds = new Set(seats.filter((x) => x.taken_at).map((x) => x.player_id));
  return {
    id: s.id,
    group: toGroupRef(group!),
    searcher: toPlayerDTO(people.get(s.searcher_id)!),
    place: s.place,
    online: s.online === 1,
    status: statusOf(s, now),
    missing: TABLE_SEATS - seats.length,
    seats: seats.flatMap((x) => {
      const p = people.get(x.player_id);
      return p ? [{ player: toPlayerDTO(p), taken: x.taken_at !== null }] : [];
    }),
    replies: [...replies]
      .sort((a, b) => replyOrder(a) - replyOrder(b) || a.updated_at.localeCompare(b.updated_at))
      .flatMap((r): LfgReplyEntryDTO[] => {
        const p = people.get(r.player_id);
        if (!p) return [];
        return [
          {
            player: toPlayerDTO(p),
            answer: r.answer,
            etaMinutes: r.eta_minutes,
            comment: r.comment,
            updatedAt: r.updated_at,
            taken: takenIds.has(r.player_id),
          },
        ];
      }),
    called: s.called,
    createdAt: s.created_at,
    expiresAt: s.expires_at,
    mine: s.searcher_id === viewerId,
  };
}

/** The compagnia's searches still open, newest first. */
export async function openSearches(db: D1Database, groupId: string, viewerId: string, now = Date.now()): Promise<LfgDTO[]> {
  const { results } = await db
    .prepare("SELECT * FROM lfg_searches WHERE group_id = ? AND status = 'open' AND expires_at > ? ORDER BY created_at DESC")
    .bind(groupId, new Date(now).toISOString())
    .all<SearchRow>();
  return Promise.all(results.map((s) => searchDetail(db, s, viewerId, now)));
}

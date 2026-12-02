/**
 * Compagnie: who belongs where. A compagnia is unlisted: anyone with its link
 * sees its leaderboard, matches and members; playing, renaming and voting are
 * for members.
 */
import type { GroupDetailDTO, GroupRefDTO, MyGroupDTO, PickablePlayerDTO, PlayerDTO } from "@maraffometro/shared";
import { toPlayerDTO, type PlayerRow } from "./players";
import { openRemovals } from "./removals";

export interface GroupRow {
  id: string;
  slug: string;
  name: string;
  created_by: string | null;
  created_at: string;
}

export type Membership = "member" | "removed" | "none";

export const GROUP_NAME_MAX = 40;

export function toGroupRef(g: GroupRow): GroupRefDTO {
  return { id: g.id, slug: g.slug, name: g.name };
}

const SLUG_SUFFIX = "abcdefghjkmnpqrstuvwxyz23456789";

/** "Pallavolo del giovedì" → "pallavolo-del-giovedi-k3f9": readable, and not guessable from the name. */
export function newSlug(name: string): string {
  const base =
    name
      .normalize("NFD")
      .replace(/[̀-ͯ]/g, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 24)
      .replace(/-+$/, "") || "compagnia";
  const bytes = crypto.getRandomValues(new Uint8Array(4));
  return `${base}-${[...bytes].map((b) => SLUG_SUFFIX[b % SLUG_SUFFIX.length]).join("")}`;
}

/** The statements that create a compagnia with its creator in it, for a batch. */
export function createGroupStatements(
  db: D1Database,
  name: string,
  creatorId: string,
): { group: GroupRow; statements: D1PreparedStatement[] } {
  const group: GroupRow = {
    id: crypto.randomUUID(),
    slug: newSlug(name),
    name,
    created_by: creatorId,
    created_at: new Date().toISOString(),
  };
  return {
    group,
    statements: [
      db
        .prepare("INSERT INTO groups (id, slug, name, created_by, created_at) VALUES (?, ?, ?, ?, ?)")
        .bind(group.id, group.slug, group.name, creatorId, group.created_at),
      addMembers(db, group.id, [creatorId]),
    ],
  };
}

/** Makes players members, leaving anyone already in (or removed from) it as they are. */
export function addMembers(db: D1Database, groupId: string, playerIds: string[]): D1PreparedStatement {
  return db
    .prepare(
      `INSERT OR IGNORE INTO group_members (group_id, player_id)
       SELECT ?1, value FROM json_each(?2)`,
    )
    .bind(groupId, JSON.stringify(playerIds));
}

export async function getGroup(db: D1Database, id: string): Promise<GroupRow | null> {
  return db.prepare("SELECT * FROM groups WHERE id = ?").bind(id).first<GroupRow>();
}

export async function getGroupBySlug(db: D1Database, slug: string): Promise<GroupRow | null> {
  return db.prepare("SELECT * FROM groups WHERE slug = ?").bind(slug).first<GroupRow>();
}

export async function membership(db: D1Database, groupId: string, playerId: string): Promise<Membership> {
  const row = await db
    .prepare("SELECT removed_at FROM group_members WHERE group_id = ? AND player_id = ?")
    .bind(groupId, playerId)
    .first<{ removed_at: string | null }>();
  return !row ? "none" : row.removed_at ? "removed" : "member";
}

interface MyGroupRow extends GroupRow {
  member_count: number;
  last_played_at: string | null;
  rating: number | null;
  lfg_push: 0 | 1;
}

/** The compagnie a player is in, with what the switcher and the default rule need. */
export async function myGroups(db: D1Database, playerId: string): Promise<MyGroupDTO[]> {
  const { results } = await db
    .prepare(
      `SELECT g.*, gm.lfg_push,
         (SELECT COUNT(*) FROM group_members x JOIN players p ON p.id = x.player_id
           WHERE x.group_id = g.id AND x.removed_at IS NULL AND p.deleted_at IS NULL) AS member_count,
         (SELECT MAX(m.played_at) FROM matches m JOIN match_players mp ON mp.match_id = m.id
           WHERE m.group_id = g.id AND mp.player_id = ?1 AND m.voided_at IS NULL) AS last_played_at,
         (SELECT r.rating FROM ratings r WHERE r.group_id = g.id AND r.player_id = ?1) AS rating
       FROM groups g JOIN group_members gm ON gm.group_id = g.id
      WHERE gm.player_id = ?1 AND gm.removed_at IS NULL
      ORDER BY g.name COLLATE NOCASE`,
    )
    .bind(playerId)
    .all<MyGroupRow>();
  return results.map((g) => ({
    ...toGroupRef(g),
    memberCount: g.member_count,
    createdAt: g.created_at,
    lastPlayedAt: g.last_played_at,
    rating: g.rating === null ? null : Math.round(g.rating),
    lfgPush: g.lfg_push === 1,
  }));
}

/** SQL: player `a` and player `b` are both current members of some compagnia. */
const SHARE_A_GROUP = `EXISTS (SELECT 1 FROM group_members ga JOIN group_members gb ON gb.group_id = ga.group_id
                        WHERE ga.player_id = %A AND ga.removed_at IS NULL AND gb.player_id = %B AND gb.removed_at IS NULL)`;
const shareAGroup = (a: string, b: string) => SHARE_A_GROUP.replace("%A", a).replace("%B", b);

/**
 * Who the caller can seat: everyone in their compagnie, each with the
 * compagnie they share, plus guests the caller created who haven't played yet
 * (they join a compagnia with their first match).
 */
export async function pickablePlayers(db: D1Database, viewerId: string): Promise<PickablePlayerDTO[]> {
  const { results } = await db
    .prepare(
      `SELECT p.*,
         (SELECT json_group_array(ga.group_id) FROM group_members ga JOIN group_members gb ON gb.group_id = ga.group_id
           WHERE ga.player_id = p.id AND ga.removed_at IS NULL AND gb.player_id = ?1 AND gb.removed_at IS NULL) AS group_ids
       FROM players p
      WHERE p.deleted_at IS NULL
        AND (p.id = ?1 OR ${shareAGroup("p.id", "?1")}
             OR (p.created_by = ?1 AND p.google_sub IS NULL
                 AND NOT EXISTS (SELECT 1 FROM group_members gc WHERE gc.player_id = p.id)))
      ORDER BY p.name COLLATE NOCASE`,
    )
    .bind(viewerId)
    .all<PlayerRow & { group_ids: string }>();
  return results.map((r) => ({ ...toPlayerDTO(r), groupIds: JSON.parse(r.group_ids) as string[] }));
}

interface SeatCheck {
  id: string;
  google_sub: string | null;
  created_by: string | null;
  deleted_at: string | null;
  /** Shares a compagnia with the recorder. */
  shares: 0 | 1;
  /** Was removed from the compagnia the match goes in. */
  removed_here: 0 | 1;
}

/** What it takes to decide whether the recorder may seat these players in `groupId`. */
async function checkSeats(
  db: D1Database,
  seats: readonly string[],
  recorderId: string,
  groupId: string | null,
): Promise<SeatCheck[]> {
  const { results } = await db
    .prepare(
      `SELECT p.id, p.google_sub, p.created_by, p.deleted_at,
         ${shareAGroup("p.id", "?1")} AS shares,
         EXISTS (SELECT 1 FROM group_members gr WHERE gr.player_id = p.id AND gr.group_id = ?2 AND gr.removed_at IS NOT NULL) AS removed_here
       FROM players p WHERE p.id IN (SELECT value FROM json_each(?3))`,
    )
    .bind(recorderId, groupId, JSON.stringify(seats))
    .all<SeatCheck>();
  return results;
}

/** A seated player is someone the recorder plays with, or a guest of theirs. */
function maySeat(p: SeatCheck, recorderId: string): boolean {
  return p.id === recorderId || p.shares === 1 || (p.google_sub === null && p.created_by === recorderId);
}

/**
 * Why the recorder can't put these players at a table of `groupId` (null: a
 * compagnia being created with the match), or null if they can. The one rule
 * for recording a match, reporting one in progress, and looking for players.
 */
export async function seatProblem(
  db: D1Database,
  seats: readonly string[],
  recorderId: string,
  groupId: string | null,
): Promise<"unknown_player" | "player_removed" | "seat_forbidden" | null> {
  const seated = await checkSeats(db, seats, recorderId, groupId);
  if (seated.length !== new Set(seats).size) return "unknown_player";
  if (seated.some((p) => p.removed_here)) return "player_removed";
  if (!seated.every((p) => maySeat(p, recorderId))) return "seat_forbidden";
  return null;
}

/** Why a player can't act as a member of a compagnia, or null if they can. */
export function membershipProblem(m: Membership): "removed_from_group" | "not_a_member" | null {
  return m === "removed" ? "removed_from_group" : m === "none" ? "not_a_member" : null;
}

/** The compagnie both are in that the viewer may look at: all of the player's for an admin. */
export async function sharedGroups(
  db: D1Database,
  viewerId: string,
  playerId: string,
  viewerIsAdmin: boolean,
): Promise<GroupRow[]> {
  const { results } = await db
    .prepare(
      `SELECT g.* FROM groups g JOIN group_members gp ON gp.group_id = g.id AND gp.player_id = ?2
        WHERE ?3 = 1 OR EXISTS (SELECT 1 FROM group_members gv
                                 WHERE gv.group_id = g.id AND gv.player_id = ?1 AND gv.removed_at IS NULL)
        ORDER BY g.name COLLATE NOCASE`,
    )
    .bind(viewerId, playerId, viewerIsAdmin ? 1 : 0)
    .all<GroupRow>();
  return results;
}

/** Registered members still in the compagnia: who votes, and who hears about it. */
export async function registeredMembers(db: D1Database, groupId: string): Promise<string[]> {
  const { results } = await db
    .prepare(
      `SELECT gm.player_id FROM group_members gm JOIN players p ON p.id = gm.player_id
        WHERE gm.group_id = ? AND gm.removed_at IS NULL AND p.google_sub IS NOT NULL AND p.deleted_at IS NULL`,
    )
    .bind(groupId)
    .all<{ player_id: string }>();
  return results.map((r) => r.player_id);
}

export async function groupDetail(
  db: D1Database,
  g: GroupRow,
  viewerId: string | null,
  viewerIsAdmin: boolean,
): Promise<GroupDetailDTO> {
  const mine = viewerId ? await membership(db, g.id, viewerId) : "none";
  const { results } = await db
    .prepare(
      `SELECT p.* FROM group_members gm JOIN players p ON p.id = gm.player_id
        WHERE gm.group_id = ? AND gm.removed_at IS NULL AND p.deleted_at IS NULL
        ORDER BY p.name COLLATE NOCASE`,
    )
    .bind(g.id)
    .all<PlayerRow>();
  const members: PlayerDTO[] = results.map(toPlayerDTO);
  return {
    ...toGroupRef(g),
    memberCount: members.length,
    membership: mine,
    members,
    removals: mine === "member" || viewerIsAdmin ? await openRemovals(db, g.id, viewerId) : [],
    canManage: mine === "member",
    canAdminRemove: viewerIsAdmin,
  };
}

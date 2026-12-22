/**
 * What crosses the wire between the Worker and the app. Field names are what
 * the frontend reads; the Worker maps its rows onto them.
 */
import type { Hand, SetTarget, Team } from "./rules";

export interface PlayerDTO {
  id: string;
  name: string;
  emoji: string;
  color: string;
  motto: string;
  /** A profile someone added for a friend who has not signed in yet. */
  isGuest: boolean;
  /** The player deleted their account; only their seat in past matches remains. */
  deleted: boolean;
}

export interface MeDTO extends PlayerDTO {
  email: string | null;
  pictureUrl: string | null;
  /** The compagnie the player belongs to (not those they were removed from). */
  groups: MyGroupDTO[];
}

/** A player as the picker sees them: with the compagnie they share with the caller. */
export interface PickablePlayerDTO extends PlayerDTO {
  groupIds: string[];
}

// ── Compagnie ──────────────────────────────────────────────────────────────

export interface GroupRefDTO {
  id: string;
  slug: string;
  name: string;
}

export interface MyGroupDTO extends GroupRefDTO {
  memberCount: number;
  createdAt: string;
  /** The caller's latest match in it; null if none. */
  lastPlayedAt: string | null;
  /** The caller's rating in it; null before their first finished set there. */
  rating: number | null;
  /** The caller gets a push when someone in it looks for players. */
  lfgPush: boolean;
}

export interface GroupCreateDTO {
  name: string;
}

export interface RemovalDTO {
  id: string;
  target: PlayerDTO;
  proposedBy: PlayerDTO;
  createdAt: string;
  yes: number;
  no: number;
  /** Registered members when the proposal opened, the target excluded. */
  eligible: number;
  needed: number;
  myVote: Vote | null;
  canVote: boolean;
}

/** The compagnia page, for anyone with the link; votes only for members (and site admins). */
export interface GroupDetailDTO extends GroupRefDTO {
  memberCount: number;
  membership: "member" | "removed" | "none";
  members: PlayerDTO[];
  /** Open removal votes; empty unless the caller is a member or an admin. */
  removals: RemovalDTO[];
  /** The caller is a registered member: may rename and propose removals. */
  canManage: boolean;
  /** The caller is a site admin and may remove a member outright. */
  canAdminRemove: boolean;
}

export interface PlayerUpdateDTO {
  name: string;
  emoji: string;
  color: string;
  motto: string;
}

export interface GuestCreateDTO {
  name: string;
}

export interface ClaimCodeDTO {
  code: string;
  expiresAt: string;
}

export interface LeaderboardEntryDTO {
  /** Position by rating, 1-based, provisional players included. */
  rank: number;
  /** Position among non-provisional players only; null when provisional. */
  definitiveRank: number | null;
  player: PlayerDTO;
  /** Elo-like scale, 1500 is the group average. */
  rating: number;
  /** One standard deviation of the estimate, same scale as rating. */
  uncertainty: number;
  /** Change at the player's last match, if any. */
  lastChange: number | null;
  /** Fewer than 8 finished sets: the position is shown as temporary. */
  provisional: boolean;
  setsPlayed: number;
  setsWon: number;
  matchesPlayed: number;
  matchesWon: number;
}

export interface SetSummaryDTO {
  target: SetTarget;
  score: [number, number];
  winner: Team | null;
}

export interface MatchSummaryDTO {
  id: string;
  playedAt: string;
  /** Indexed by seat: 0 and 2 are team A, 1 and 3 team B. */
  seats: [PlayerDTO, PlayerDTO, PlayerDTO, PlayerDTO];
  sets: SetSummaryDTO[];
  setsWon: [number, number];
  winner: Team | null;
  recordedBy: PlayerDTO;
  voided: boolean;
  groupId: string;
  /** Played in the app instead of scored at a real table. */
  online: boolean;
}

export interface RatingChangeDTO {
  playerId: string;
  before: number;
  after: number;
}

export interface MatchDetailDTO extends MatchSummaryDTO {
  group: GroupRefDTO;
  hands: Hand[][];
  ratingChanges: RatingChangeDTO[];
  /** The latest deletion proposal, open or settled; null if there never was one. */
  deletion: DeletionProposalDTO | null;
  /** The caller is a registered player of the match and nothing is under way. */
  canProposeDeletion: boolean;
  /** The caller is an admin (ADMIN_EMAILS) and may delete it outright. */
  canAdminVoid: boolean;
}

export type Vote = "yes" | "no";

export interface DeletionProposalDTO {
  id: string;
  status: "open" | "approved" | "rejected";
  proposedBy: PlayerDTO;
  createdAt: string;
  yes: number;
  no: number;
  /** Registered players of the match when the proposal opened. */
  eligible: number;
  /** Yes votes it takes: a strict majority of `eligible`. */
  needed: number;
  myVote: Vote | null;
  /** The caller is one of the voters and the proposal is still open. */
  canVote: boolean;
}

export type NotificationType =
  | "deletion_proposed"
  | "match_deleted"
  | "deletion_rejected"
  | "group_renamed"
  | "removal_proposed"
  | "member_removed"
  | "removal_rejected";

export interface NotificationDTO {
  id: string;
  type: NotificationType;
  createdAt: string;
  read: boolean;
  /** Who caused it, e.g. the player proposing a deletion. */
  actor: PlayerDTO | null;
  match: { id: string; playedAt: string } | null;
  group: GroupRefDTO | null;
  /** Who a removal vote is about. */
  target: PlayerDTO | null;
}

export interface NotificationsDTO {
  unread: number;
  items: NotificationDTO[];
}

export interface MatchSubmitDTO {
  /** Generated by the client, so a retried submission is recognised. */
  id: string;
  playedAt: string;
  /** Player ids by seat. */
  seats: [string, string, string, string];
  sets: { target: SetTarget; hands: Hand[] }[];
  /**
   * The compagnia it goes in. Absent (an app from before compagnie): the
   * recorder's most recent one.
   */
  groupId?: string;
  /** Instead of `groupId`: create a compagnia with this name for it. */
  newGroup?: string;
}

export interface PartnerStatDTO {
  player: PlayerDTO;
  sets: number;
  setsWon: number;
}

export interface BestSetDTO {
  matchId: string;
  playedAt: string;
  target: SetTarget;
  /** The player's pair first. */
  score: [number, number];
  margin: number;
}

export interface PlayerStatsDTO {
  player: PlayerDTO;
  /** The compagnia the stats cover, or "all": every compagnia the caller shares with the player. */
  scope: string;
  /** The compagnie the caller shares with the player, for the selector. */
  groups: GroupRefDTO[];
  /** Null with scope "all": a rating only exists within a compagnia. */
  leaderboard: LeaderboardEntryDTO | null;
  matchesPlayed: number;
  matchesWon: number;
  matchesDrawn: number;
  setsPlayed: number;
  setsWon: number;
  handsPlayed: number;
  maraffas: number;
  maraffasAgainst: number;
  /** Hands the player's pair won 11–0: every card point, no maraffa. */
  elevenZero: number;
  /** Hands the player's pair won 14–0: every card point plus their maraffa. */
  fourteenZero: number;
  /** The set won by the widest margin; score is the player's pair first. */
  bestSet: BestSetDTO | null;
  /** Card points per hand while the player's pair was di mano. */
  avgPointsMano: number | null;
  /** Card points per hand while the other pair was di mano. */
  avgPointsFuoriMano: number | null;
  /** Most sets won together. */
  bestPartner: PartnerStatDTO | null;
  /** Lowest set win rate together, among partners with enough sets. */
  worstPartner: PartnerStatDTO | null;
  /** The opponent the player beats least, among those faced enough. */
  nemesis: PartnerStatDTO | null;
  /** Last matches, newest first: W, L or D. */
  form: ("W" | "L" | "D")[];
  recentMatches: MatchSummaryDTO[];
}

// ── Matches in progress ────────────────────────────────────────────────────

/** What the scorekeeper's phone reports while a match is played; display only. */
export interface LiveSnapshotDTO {
  setsWon: [number, number];
  /** The set being played; null between sets. */
  current: { target: SetTarget; points: [number, number] } | null;
  hands: number;
}

export interface LiveMatchSubmitDTO extends LiveSnapshotDTO {
  groupId: string;
  playedAt: string;
  /** Player ids by seat. */
  seats: [string, string, string, string];
}

export interface LiveMatchDTO extends LiveSnapshotDTO {
  id: string;
  groupId: string;
  seats: [PlayerDTO, PlayerDTO, PlayerDTO, PlayerDTO];
  recorder: PlayerDTO;
  startedAt: string;
  updatedAt: string;
}

// ── Looking for players ────────────────────────────────────────────────────

export type LfgStatus = "open" | "full" | "stopped" | "expired";
export type LfgAnswer = "yes" | "later" | "no";

export interface LfgCreateDTO {
  groupId: string;
  /** Who is at the table already, the searcher included; 1 to 3 players. */
  present: string[];
  place?: string;
  /** Everyone on their own phone; no guests, no place. */
  online?: boolean;
  minutes?: number;
}

export interface LfgReplyDTO {
  answer: LfgAnswer | null;
  etaMinutes: number | null;
  comment: string | null;
}

export interface LfgSeatDTO {
  player: PlayerDTO;
  /** Taken from the answers, rather than present at the start. */
  taken: boolean;
}

export interface LfgReplyEntryDTO extends LfgReplyDTO {
  player: PlayerDTO;
  updatedAt: string;
  taken: boolean;
}

export interface LfgDTO {
  id: string;
  group: GroupRefDTO;
  searcher: PlayerDTO;
  place: string | null;
  /** For an online match: once full, its table is at `/online/:id`, with the search's id. */
  online: boolean;
  status: LfgStatus;
  /** Seats still empty. */
  missing: number;
  seats: LfgSeatDTO[];
  replies: LfgReplyEntryDTO[];
  /** How many got the push when it started. */
  called: number;
  createdAt: string;
  expiresAt: string;
  /** The caller started it. */
  mine: boolean;
}

/**
 * Removing a member from a compagnia by vote, the way a match is deleted. A
 * registered member proposes it; the electorate is the compagnia's
 * registered members at that moment, the target excluded; a strict majority
 * of yes removes, and enough no that yes can't get there rejects it.
 *
 * A removed member leaves the switcher, the picker and the leaderboard, and
 * the link can't bring them back. Their past matches stay, in the history and
 * in the ratings.
 */
import type { RemovalDTO, Vote } from "@maraffometro/shared";
import { majority } from "./deletions";
import { registeredMembers, membership } from "./groups";
import { notify } from "./notifications";
import { getPlayer, playersById, toPlayerDTO } from "./players";

export type RemovalError = "member_not_found" | "cannot_remove_self" | "not_a_group_voter" | "removal_open" | "no_open_removal";

interface ProposalRow {
  id: string;
  group_id: string;
  target_id: string;
  proposed_by: string;
  status: "open" | "approved" | "rejected";
  created_at: string;
}

interface VoteRow {
  proposal_id: string;
  player_id: string;
  vote: Vote | null;
}

async function votesOf(db: D1Database, proposalIds: string[]): Promise<VoteRow[]> {
  const { results } = await db
    .prepare("SELECT proposal_id, player_id, vote FROM removal_votes WHERE proposal_id IN (SELECT value FROM json_each(?))")
    .bind(JSON.stringify(proposalIds))
    .all<VoteRow>();
  return results;
}

async function isRegisteredTarget(db: D1Database, playerId: string): Promise<boolean> {
  const p = await getPlayer(db, playerId);
  return !!p && p.google_sub !== null && p.deleted_at === null;
}

/** Takes the member out: the row stays, marked, so the link can't let them back in. */
function removeStatement(db: D1Database, groupId: string, playerId: string, at: string): D1PreparedStatement {
  return db
    .prepare("UPDATE group_members SET removed_at = ? WHERE group_id = ? AND player_id = ? AND removed_at IS NULL")
    .bind(at, groupId, playerId);
}

async function settle(db: D1Database, p: ProposalRow): Promise<ProposalRow["status"]> {
  const votes = await votesOf(db, [p.id]);
  const needed = majority(votes.length);
  const yes = votes.filter((v) => v.vote === "yes").length;
  const no = votes.filter((v) => v.vote === "no").length;
  const voters = votes.map((v) => v.player_id);
  const now = new Date().toISOString();
  const about = { groupId: p.group_id, targetId: p.target_id };

  if (yes >= needed) {
    // The removed player hears about it too, if they have an account to hear it with.
    const told = (await isRegisteredTarget(db, p.target_id)) ? [...voters, p.target_id] : voters;
    await db.batch([
      db.prepare("UPDATE removal_proposals SET status = 'approved', resolved_at = ? WHERE id = ?").bind(now, p.id),
      removeStatement(db, p.group_id, p.target_id, now),
      notify(db, told, "member_removed", about),
    ]);
    return "approved";
  }
  if (no > votes.length - needed) {
    await db.batch([
      db.prepare("UPDATE removal_proposals SET status = 'rejected', resolved_at = ? WHERE id = ?").bind(now, p.id),
      notify(db, voters, "removal_rejected", about),
    ]);
    return "rejected";
  }
  return "open";
}

export async function proposeRemoval(
  db: D1Database,
  groupId: string,
  targetId: string,
  proposerId: string,
): Promise<{ ok: true; status: ProposalRow["status"] } | { ok: false; error: RemovalError }> {
  if (targetId === proposerId) return { ok: false, error: "cannot_remove_self" };
  if ((await membership(db, groupId, targetId)) !== "member") return { ok: false, error: "member_not_found" };
  const voters = (await registeredMembers(db, groupId)).filter((id) => id !== targetId);
  if (!voters.includes(proposerId)) return { ok: false, error: "not_a_group_voter" };
  const open = await db
    .prepare("SELECT 1 FROM removal_proposals WHERE group_id = ? AND target_id = ? AND status = 'open'")
    .bind(groupId, targetId)
    .first();
  if (open) return { ok: false, error: "removal_open" };

  const p: ProposalRow = {
    id: crypto.randomUUID(),
    group_id: groupId,
    target_id: targetId,
    proposed_by: proposerId,
    status: "open",
    created_at: new Date().toISOString(),
  };
  // The proposer votes yes by proposing; everyone else is asked.
  const ballots = voters.map((id) => ({ id, vote: id === proposerId ? "yes" : null }));
  const others = voters.filter((id) => id !== proposerId);
  const stmts: D1PreparedStatement[] = [
    db
      .prepare("INSERT INTO removal_proposals (id, group_id, target_id, proposed_by, created_at) VALUES (?, ?, ?, ?, ?)")
      .bind(p.id, groupId, targetId, proposerId, p.created_at),
    db
      .prepare(
        `INSERT INTO removal_votes (proposal_id, player_id, vote, voted_at)
         SELECT ?1, json_extract(value, '$.id'), json_extract(value, '$.vote'),
                CASE WHEN json_extract(value, '$.vote') IS NULL THEN NULL ELSE ?2 END
           FROM json_each(?3)`,
      )
      .bind(p.id, p.created_at, JSON.stringify(ballots)),
  ];
  if (others.length) {
    stmts.push(notify(db, others, "removal_proposed", { groupId, targetId, actorId: proposerId }));
  }
  await db.batch(stmts);
  return { ok: true, status: await settle(db, p) };
}

export async function castRemovalVote(
  db: D1Database,
  groupId: string,
  proposalId: string,
  voterId: string,
  vote: Vote,
): Promise<{ ok: true; status: ProposalRow["status"] } | { ok: false; error: RemovalError }> {
  const p = await db
    .prepare("SELECT * FROM removal_proposals WHERE id = ? AND group_id = ? AND status = 'open'")
    .bind(proposalId, groupId)
    .first<ProposalRow>();
  if (!p) return { ok: false, error: "no_open_removal" };
  if (!(await votesOf(db, [p.id])).some((v) => v.player_id === voterId)) return { ok: false, error: "not_a_group_voter" };
  // A voter may change their mind while the proposal is open.
  await db
    .prepare("UPDATE removal_votes SET vote = ?, voted_at = ? WHERE proposal_id = ? AND player_id = ?")
    .bind(vote, new Date().toISOString(), p.id, voterId)
    .run();
  return { ok: true, status: await settle(db, p) };
}

/** The site admin's way out, for a fake member no vote would reach. Closes any vote under way. */
export async function adminRemove(
  db: D1Database,
  groupId: string,
  targetId: string,
  adminId: string,
): Promise<{ ok: true } | { ok: false; error: RemovalError }> {
  if ((await membership(db, groupId, targetId)) !== "member") return { ok: false, error: "member_not_found" };
  const now = new Date().toISOString();
  const stmts = [
    db
      .prepare(
        "UPDATE removal_proposals SET status = 'approved', resolved_at = ? WHERE group_id = ? AND target_id = ? AND status = 'open'",
      )
      .bind(now, groupId, targetId),
    removeStatement(db, groupId, targetId, now),
  ];
  if (await isRegisteredTarget(db, targetId)) {
    stmts.push(notify(db, [targetId], "member_removed", { groupId, targetId, actorId: adminId }));
  }
  await db.batch(stmts);
  return { ok: true };
}

/** The votes under way in a compagnia, as the viewer sees them. */
export async function openRemovals(db: D1Database, groupId: string, viewerId: string | null): Promise<RemovalDTO[]> {
  const { results: proposals } = await db
    .prepare("SELECT * FROM removal_proposals WHERE group_id = ? AND status = 'open' ORDER BY created_at")
    .bind(groupId)
    .all<ProposalRow>();
  if (!proposals.length) return [];
  const votes = await votesOf(
    db,
    proposals.map((p) => p.id),
  );
  const people = await playersById(
    db,
    proposals.flatMap((p) => [p.target_id, p.proposed_by]),
  );
  return proposals.map((p) => {
    const mine = votes.filter((v) => v.proposal_id === p.id);
    const my = mine.find((v) => v.player_id === viewerId);
    return {
      id: p.id,
      target: toPlayerDTO(people.get(p.target_id)!),
      proposedBy: toPlayerDTO(people.get(p.proposed_by)!),
      createdAt: p.created_at,
      yes: mine.filter((v) => v.vote === "yes").length,
      no: mine.filter((v) => v.vote === "no").length,
      eligible: mine.length,
      needed: majority(mine.length),
      myVote: my?.vote ?? null,
      canVote: my !== undefined,
    };
  });
}

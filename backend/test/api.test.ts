import { beforeEach, describe, expect, it } from "vitest";
import {
  handFromManoPoints,
  type GroupDetailDTO,
  type Hand,
  type LeaderboardEntryDTO,
  type MatchDetailDTO,
  type MatchSummaryDTO,
  type MeDTO,
  type PickablePlayerDTO,
  type PlayerDTO,
  type PlayerStatsDTO,
  type Seat,
} from "@maraffometro/shared";
import {
  app,
  env,
  resetEnv,
  login,
  me,
  call,
  json,
  guest,
  groupOf,
  compagnia,
  board,
  stats,
  detail,
  bell,
  setWonBy,
  match,
} from "./helpers";
const db = () => env.db as D1Database;
import { createTestD1, queryCount } from "./d1";
import { insertMatch } from "../src/services/matches";

beforeEach(resetEnv);

describe("recording a match", () => {
  it("stores it, rates it, and recognises a resubmission", async () => {
    const { cookie, me } = await login("Marco");
    const [g1, g2, g3] = [await guest(cookie, "Ale"), await guest(cookie, "Bea"), await guest(cookie, "Cico")];
    const m = match([me.id, g1.id, g2.id, g3.id], [setWonBy(0, 41), setWonBy(1, 31), setWonBy(0, 41)]);

    const first = await call("POST", "/matches", cookie, m);
    expect(first.status).toBe(201);
    const again = await call("POST", "/matches", cookie, m);
    expect(again.status).toBe(200);
    expect(await again.json()).toEqual({ id: m.id, duplicate: true });

    const entries = await board(cookie, await groupOf(cookie));
    expect(entries).toHaveLength(4);
    const mine = entries.find((e) => e.player.id === me.id)!;
    expect(mine.rating).toBeGreaterThan(1500);
    expect(mine.provisional).toBe(true);
    // Ranked from the first set, provisional or not.
    expect(entries.map((e) => e.rank)).toEqual([1, 2, 3, 4]);
    expect(mine.rank).toBeLessThanOrEqual(2);
    expect(mine.matchesWon).toBe(1);
    expect(mine.setsWon).toBe(2);

    const d = await detail(cookie, m.id);
    expect(d.setsWon).toEqual([2, 1]);
    expect(d.winner).toBe(0);
    expect(d.hands).toHaveLength(3);
    expect(d.ratingChanges).toHaveLength(4);
    expect(d.canProposeDeletion).toBe(true);
  });

  it("charges a match only with what it did, not with a change to the formula", async () => {
    const { cookie, me } = await login("Marco");
    const [a, b, c] = [await guest(cookie, "A"), await guest(cookie, "B"), await guest(cookie, "C")];
    const first = match([me.id, a.id, b.id, c.id], [setWonBy(0, 41)]);
    const groupId = (await json<{ groupId: string }>(call("POST", "/matches", cookie, first))).groupId;
    const rating = (await board(cookie, groupId)).find((e) => e.player.id === me.id)!.rating;
    // As if a deploy changed the formula: the stored ratings no longer match a refit.
    await (env.db as D1Database).prepare("UPDATE ratings SET rating = rating + 100").run();
    const second = match([me.id, a.id, b.id, c.id], [setWonBy(1, 41)], { groupId });
    await call("POST", "/matches", cookie, second);
    expect((await detail(cookie, second.id)).ratingChanges.find((x) => x.playerId === me.id)!.before).toBe(rating);
  });

  it("computes the player's stats", async () => {
    const { cookie, me } = await login("Marco");
    const [g1, g2, g3] = [await guest(cookie, "Ale"), await guest(cookie, "Bea"), await guest(cookie, "Cico")];
    await call("POST", "/matches", cookie, match([me.id, g1.id, g2.id, g3.id], [setWonBy(0, 31), setWonBy(0, 31)]));
    await call("POST", "/matches", cookie, match([me.id, g2.id, g3.id, g1.id], [setWonBy(1, 31), setWonBy(1, 31)]));
    await call("POST", "/matches", cookie, match([me.id, g1.id, g3.id, g2.id], [setWonBy(0, 31), setWonBy(1, 31)]));

    const s = await stats(cookie, me.id);
    expect(s.matchesPlayed).toBe(3);
    expect(s.matchesWon).toBe(1);
    expect(s.matchesDrawn).toBe(1);
    expect(s.setsPlayed).toBe(6);
    expect(s.setsWon).toBe(3);
    // Seat 0 holds the maraffa in each set team A wins: three of them.
    expect(s.maraffas).toBe(3);
    expect(s.maraffasAgainst).toBe(3);
    // Bea partnered Marco in the 2–0 win: the most sets won together.
    expect(s.bestPartner?.player.name).toBe("Bea");
    expect(s.form).toEqual(["D", "L", "W"]);
    expect(s.avgPointsMano).not.toBeNull();
    expect(s.avgPointsMano! + s.avgPointsFuoriMano!).toBeGreaterThan(0);
  });

  it("counts 11-0 and 14-0 hands and finds the best set won", async () => {
    const { cookie, me } = await login("Marco");
    const gs = [await guest(cookie, "Ale"), await guest(cookie, "Bea"), await guest(cookie, "Cico")];
    const h = (manoSeat: Seat, a: number, b: number, maraffa = false): Hand => ({ manoSeat, points: [a, b], maraffa });
    // Set 1, Marco's pair (A) wins 36–0: a 14-0 (their maraffa) and two 11-0.
    const whitewash = { target: 31 as const, hands: [h(0, 11, 0, true), h(1, 11, 0), h(2, 11, 0)] };
    // Set 2, B wins 33–8 with two 11-0 of their own, which Marco suffered: not counted for him.
    const lost = { target: 31 as const, hands: [h(3, 0, 11), h(0, 4, 7), h(1, 0, 11), h(2, 4, 4)] };
    // Set 3, A wins 41–33 (B ends on a maraffa): a narrower win, so set 1 stays the best.
    const close = {
      target: 41 as const,
      hands: [h(3, 6, 5), h(0, 6, 5), h(1, 6, 5), h(2, 6, 5), h(3, 6, 5), h(0, 6, 5), h(1, 5, 0, true)],
    };
    const m = match([me.id, ...gs.map((g) => g.id)], [whitewash, lost, close]);
    expect((await call("POST", "/matches", cookie, m)).status).toBe(201);

    const s = await stats(cookie, me.id);
    expect(s.fourteenZero).toBe(1);
    expect(s.elevenZero).toBe(2);
    expect(s.bestSet).toMatchObject({ matchId: m.id, score: [36, 0], margin: 36, target: 31 });

    // From the other side of the table, the two 11-0 in set 2 are theirs and the best set is 33–8.
    const theirs = await stats(cookie, gs[0]!.id);
    expect(theirs.elevenZero).toBe(2);
    expect(theirs.fourteenZero).toBe(0);
    expect(theirs.bestSet).toMatchObject({ score: [33, 8], margin: 25 });
  });

  it("saves a long best-of-three within D1's 50 queries per request", async () => {
    const { cookie, me } = await login("Marco");
    const gs: PlayerDTO[] = [];
    for (let i = 0; i < 20; i++) gs.push(await guest(cookie, `G${i}`)); // a bigger group to rate
    for (let i = 0; i < 6; i++) {
      await call("POST", "/matches", cookie, match([me.id, gs[i]!.id, gs[i + 6]!.id, gs[i + 12]!.id], [setWonBy(0, 31)]));
    }
    const groupId = await groupOf(cookie);
    const long = match([me.id, gs[0]!.id, gs[1]!.id, gs[2]!.id], [setWonBy(0, 51), setWonBy(1, 51), setWonBy(0, 51)], { groupId });
    queryCount.value = 0;
    expect((await call("POST", "/matches", cookie, long)).status).toBe(201);
    expect(queryCount.value).toBeLessThan(20);
  });

  it("refuses a match the recorder did not play in", async () => {
    const { cookie } = await login("Marco");
    const gs = [await guest(cookie, "A"), await guest(cookie, "B"), await guest(cookie, "C"), await guest(cookie, "D")];
    const res = await call("POST", "/matches", cookie, match(gs.map((g) => g.id), [setWonBy(0, 31)]));
    expect(res.status).toBe(403);
  });

  it("refuses a match that cannot have been played", async () => {
    const { cookie, me } = await login("Marco");
    const gs = [await guest(cookie, "A"), await guest(cookie, "B"), await guest(cookie, "C")];
    const unfinished = { target: 41 as const, hands: [handFromManoPoints(0, 6)] };
    const res = await call("POST", "/matches", cookie, match([me.id, ...gs.map((g) => g.id)], [unfinished, setWonBy(0, 31)]));
    expect(res.status).toBe(400);
    const body = (await res.json()) as { error: string; message: string };
    expect(body.error).toBe("invalid_match");
    expect(body.message).toMatch(/not finished/);
  });

  it("requires a session to write", async () => {
    expect((await call("POST", "/players/guests", undefined, { name: "X" })).status).toBe(401);
  });

  it("deletes at once when the proposer is the only registered player", async () => {
    const { cookie, me } = await login("Marco");
    const gs = [await guest(cookie, "A"), await guest(cookie, "B"), await guest(cookie, "C")];
    const m = match([me.id, ...gs.map((g) => g.id)], [setWonBy(0, 31)]);
    await call("POST", "/matches", cookie, m);
    const groupId = await groupOf(cookie);
    expect(await board(cookie, groupId)).toHaveLength(4);

    const { cookie: stranger } = await login("Intruso");
    expect((await call("POST", `/matches/${m.id}/deletion`, stranger)).status).toBe(403);
    // Direct voiding is for admins only now.
    expect((await call("POST", `/matches/${m.id}/void`, cookie)).status).toBe(403);

    const res = await call("POST", `/matches/${m.id}/deletion`, cookie);
    expect(await res.json()).toEqual({ status: "approved" });
    expect(await board(cookie, groupId)).toHaveLength(0);
  });
});

describe("deleting a match by vote", () => {
  /** Four registered players of one compagnia around one table, and a recorded match. */
  async function table() {
    const players = [await login("Marco"), await login("Nico"), await login("Ale"), await login("Bea")];
    const g = await compagnia("Poli", players[0]!, players.slice(1));
    const m = match(
      players.map((p) => p.me.id),
      [setWonBy(0, 31)],
      { groupId: g.id },
    );
    expect((await call("POST", "/matches", players[0]!.cookie, m)).status).toBe(201);
    return { players, m };
  }

  it("needs a majority of the registered players", async () => {
    const { players, m } = await table();
    const [marco, nico, ale] = players;

    expect((await call("POST", `/matches/${m.id}/deletion`, marco!.cookie)).status).toBe(201);
    expect((await call("POST", `/matches/${m.id}/deletion`, nico!.cookie)).status).toBe(409); // one at a time

    let d = await detail(nico!.cookie, m.id);
    expect(d.deletion).toMatchObject({ status: "open", yes: 1, no: 0, eligible: 4, needed: 3, myVote: null, canVote: true });
    expect(d.canProposeDeletion).toBe(false);

    // The others were told, the proposer wasn't.
    expect((await bell(nico!.cookie)).unread).toBe(1);
    expect((await bell(nico!.cookie)).items[0]).toMatchObject({ type: "deletion_proposed", actor: { id: marco!.me.id }, match: { id: m.id } });
    expect((await bell(marco!.cookie)).unread).toBe(0);

    await call("POST", `/matches/${m.id}/deletion/vote`, nico!.cookie, { vote: "yes" });
    expect((await detail(marco!.cookie, m.id)).voided).toBe(false); // 2 of 3 needed
    const last = await call("POST", `/matches/${m.id}/deletion/vote`, ale!.cookie, { vote: "yes" });
    expect(await last.json()).toEqual({ status: "approved" });

    d = await detail(marco!.cookie, m.id);
    expect(d.voided).toBe(true);
    expect(d.deletion?.status).toBe("approved");
    expect((await bell(marco!.cookie)).items[0]?.type).toBe("match_deleted");
  });

  it("is rejected once yes can no longer win", async () => {
    const { players, m } = await table();
    const [marco, nico, ale] = players;
    await call("POST", `/matches/${m.id}/deletion`, marco!.cookie);
    await call("POST", `/matches/${m.id}/deletion/vote`, nico!.cookie, { vote: "no" });
    expect((await detail(marco!.cookie, m.id)).deletion?.status).toBe("open"); // 1 yes, 1 no, 2 to vote
    const res = await call("POST", `/matches/${m.id}/deletion/vote`, ale!.cookie, { vote: "no" });
    expect(await res.json()).toEqual({ status: "rejected" });
    expect((await detail(marco!.cookie, m.id)).voided).toBe(false);
    expect((await bell(marco!.cookie)).items[0]?.type).toBe("deletion_rejected");
    // A new proposal can be made after a rejected one.
    expect((await detail(nico!.cookie, m.id)).canProposeDeletion).toBe(true);
  });

  it("only lets the match's players vote", async () => {
    const { players, m } = await table();
    await call("POST", `/matches/${m.id}/deletion`, players[0]!.cookie);
    const stranger = await login("Intruso");
    expect((await call("POST", `/matches/${m.id}/deletion/vote`, stranger.cookie, { vote: "yes" })).status).toBe(403);
  });

  it("leaves the rating changes of later matches as they were", async () => {
    const { players, m } = await table();
    const cookie = players[0]!.cookie;
    const later = match(
      players.map((p) => p.me.id),
      [setWonBy(1, 31)],
      { groupId: m.groupId },
    );
    await call("POST", "/matches", cookie, later);
    const before = (await detail(cookie, later.id)).ratingChanges;

    await call("POST", `/matches/${m.id}/deletion`, cookie);
    await call("POST", `/matches/${m.id}/deletion/vote`, players[1]!.cookie, { vote: "yes" });
    await call("POST", `/matches/${m.id}/deletion/vote`, players[2]!.cookie, { vote: "yes" });
    expect((await detail(cookie, m.id)).voided).toBe(true);
    expect((await detail(cookie, later.id)).ratingChanges).toEqual(before);
  });

  it("marks notifications read", async () => {
    const { players, m } = await table();
    await call("POST", `/matches/${m.id}/deletion`, players[0]!.cookie);
    const nico = players[1]!;
    const { items } = await bell(nico.cookie);
    await call("POST", "/notifications/read", nico.cookie, { ids: [items[0]!.id] });
    expect((await bell(nico.cookie)).unread).toBe(0);
    expect((await bell(nico.cookie)).items[0]?.read).toBe(true);
  });
});

describe("admins", () => {
  it("can see and void any match", async () => {
    env.ADMIN_EMAILS = "boss@demo.local, other@example.com";
    const { cookie, me } = await login("Marco");
    const gs = [await guest(cookie, "A"), await guest(cookie, "B"), await guest(cookie, "C")];
    const m = match([me.id, ...gs.map((g) => g.id)], [setWonBy(0, 31)]);
    await call("POST", "/matches", cookie, m);

    const boss = await login("Boss");
    const d = await detail(boss.cookie, m.id);
    expect(d.canAdminVoid).toBe(true);
    expect((await call("POST", `/matches/${m.id}/void`, boss.cookie)).status).toBe(200);
  });
});

describe("guests", () => {
  it("can be claimed with a code from someone who played with them", async () => {
    const marco = await login("Marco");
    const ale = await guest(marco.cookie, "Ale");
    const others = [await guest(marco.cookie, "Bea"), await guest(marco.cookie, "Cico")];
    await call("POST", "/matches", marco.cookie, match([marco.me.id, ale.id, others[0]!.id, others[1]!.id], [setWonBy(1, 31)]));

    const stranger = await login("Intruso");
    expect((await call("POST", `/players/${ale.id}/claim-code`, stranger.cookie)).status).toBe(403);

    const { code } = await json<{ code: string }>(call("POST", `/players/${ale.id}/claim-code`, marco.cookie));
    expect(code).toMatch(/^[A-Z2-9]{6}$/);

    const realAle = await login("Alessandro");
    const claim = await call("POST", "/me/claim", realAle.cookie, { code: code.toLowerCase() });
    expect(claim.status).toBe(200);

    // The guest's compagnia, history and rating there are now Alessandro's.
    const groupId = await groupOf(marco.cookie);
    expect((await me(realAle.cookie)).groups.map((g) => g.id)).toEqual([groupId]);
    expect((await stats(realAle.cookie, realAle.me.id)).matchesWon).toBe(1);
    expect((await board(realAle.cookie, groupId)).map((e) => e.player.id)).toContain(realAle.me.id);
    expect((await call("GET", `/players/${ale.id}/stats`, marco.cookie)).status).toBe(404);
    // The code is spent with the guest.
    expect((await call("POST", "/me/claim", stranger.cookie, { code })).status).toBe(404);
  });

  it("cannot be claimed by someone who sat at the same table", async () => {
    const marco = await login("Marco");
    const ale = await guest(marco.cookie, "Ale");
    const others = [await guest(marco.cookie, "Bea"), await guest(marco.cookie, "Cico")];
    await call("POST", "/matches", marco.cookie, match([marco.me.id, ale.id, others[0]!.id, others[1]!.id], [setWonBy(1, 31)]));
    const { code } = await json<{ code: string }>(call("POST", `/players/${ale.id}/claim-code`, marco.cookie));
    expect((await call("POST", "/me/claim", marco.cookie, { code })).status).toBe(409);
  });
});

describe("profile", () => {
  it("lets players customise themselves", async () => {
    const { cookie } = await login("Marco");
    const res = await call("PUT", "/me", cookie, { name: "Il Marco", emoji: "🐓", color: "#2f6b4f", motto: "Busso!" });
    expect(res.status).toBe(200);
    expect(((await res.json()) as MeDTO).name).toBe("Il Marco");
    expect((await call("PUT", "/me", cookie, { name: "", emoji: "🐓", color: "red", motto: "" })).status).toBe(400);
  });
});

describe("deleting an account", () => {
  it("wipes personal data but keeps the matches the others played", async () => {
    const marco = await login("Marco");
    const nico = await login("Nico");
    const g = await compagnia("Poli", marco, [nico]);
    const gs = [await guest(marco.cookie, "A"), await guest(marco.cookie, "B")];
    const m = match([marco.me.id, nico.me.id, ...gs.map((x) => x.id)], [setWonBy(0, 31)], { groupId: g.id });
    await call("POST", "/matches", marco.cookie, m);

    expect((await call("DELETE", "/me", marco.cookie)).status).toBe(200);
    expect((await call("GET", "/me", marco.cookie)).status).toBe(401);

    const d = await detail(nico.cookie, m.id);
    expect(d.seats[0].deleted).toBe(true);
    expect(d.seats[0].name).toBe("Deleted player");
    expect((await board(nico.cookie, g.id)).map((e) => e.player.id)).not.toContain(marco.me.id);
    const players = await json<PlayerDTO[]>(call("GET", "/players", nico.cookie));
    expect(players.map((p) => p.id)).not.toContain(marco.me.id);

    // Signing in again is a fresh start, not the old profile.
    const again = await login("Marco");
    expect(again.me.id).not.toBe(marco.me.id);
    expect(again.me.groups).toEqual([]);
  });
});

describe("compagnie", () => {
  it("are born with a first match, named after the recorder unless named", async () => {
    const marco = await login("Marco");
    expect(marco.me.groups).toEqual([]);
    const gs = [await guest(marco.cookie, "A"), await guest(marco.cookie, "B"), await guest(marco.cookie, "C")];
    const res = await call("POST", "/matches", marco.cookie, match([marco.me.id, ...gs.map((g) => g.id)], [setWonBy(0, 31)]));
    const { groupId } = (await res.json()) as { groupId: string };

    const [mine] = (await me(marco.cookie)).groups;
    expect(mine).toMatchObject({ id: groupId, name: "Compagnia di Marco", memberCount: 4 });
    expect(mine!.slug).toMatch(/^compagnia-di-marco-[a-z2-9]{4}$/);
    expect(mine!.lastPlayedAt).not.toBeNull();
    expect(mine!.rating).toBeGreaterThan(1500);

    const named = match([marco.me.id, ...gs.map((g) => g.id)], [setWonBy(1, 31)], { newGroup: "Pallavolo del giovedì" });
    expect((await call("POST", "/matches", marco.cookie, named)).status).toBe(201);
    const volley = (await me(marco.cookie)).groups.find((g) => g.name === "Pallavolo del giovedì");
    expect(volley?.slug).toMatch(/^pallavolo-del-giovedi-/);
    // Resubmitting the same match doesn't start another compagnia.
    await call("POST", "/matches", marco.cookie, named);
    expect((await me(marco.cookie)).groups).toHaveLength(2);
  });

  it("can be read by anyone with the link; playing in one takes being a member", async () => {
    const marco = await login("Marco");
    const gs = [await guest(marco.cookie, "A"), await guest(marco.cookie, "B"), await guest(marco.cookie, "C")];
    const m = match([marco.me.id, ...gs.map((g) => g.id)], [setWonBy(0, 31)]);
    await call("POST", "/matches", marco.cookie, m);
    const groupId = await groupOf(marco.cookie);
    const slug = (await me(marco.cookie)).groups[0]!.slug;

    // Signed out, with the link: everything there is to see.
    const page = await json<GroupDetailDTO>(call("GET", `/groups/${slug}`));
    expect(page).toMatchObject({ name: "Compagnia di Marco", memberCount: 4, membership: "none", canManage: false });
    expect(page.members).toHaveLength(4);
    expect(await json<LeaderboardEntryDTO[]>(call("GET", `/leaderboard?group=${groupId}`))).toHaveLength(4);
    expect(await json<MatchSummaryDTO[]>(call("GET", `/matches?group=${groupId}`))).toHaveLength(1);
    expect((await json<MatchDetailDTO>(call("GET", `/matches/${m.id}`))).group.slug).toBe(slug);
    const s = await json<PlayerStatsDTO>(call("GET", `/players/${marco.me.id}/stats?group=${groupId}`));
    expect(s).toMatchObject({ scope: groupId, matchesPlayed: 1 });
    // Without a compagnia to look at, there's nothing to show.
    expect((await call("GET", `/players/${marco.me.id}/stats`)).status).toBe(404);
    expect((await call("GET", "/leaderboard?group=nope")).status).toBe(404);

    // Signed in, not a member: can look, can't seat anyone from it, can't rename it.
    const luca = await login("Luca");
    expect((await call("GET", `/leaderboard?group=${groupId}`, luca.cookie)).status).toBe(200);
    expect(await json<PlayerDTO[]>(call("GET", "/players", luca.cookie))).toHaveLength(1); // only himself
    expect((await call("PUT", `/groups/${slug}`, luca.cookie, { name: "Mia" })).status).toBe(403);

    // Through the link, in.
    const joined = await json<GroupDetailDTO>(call("POST", `/groups/${slug}/join`, luca.cookie));
    expect(joined).toMatchObject({ membership: "member", memberCount: 5, canManage: true });
    expect((await json<PlayerDTO[]>(call("GET", "/players", luca.cookie))).length).toBe(5);
  });

  it("answer an old app's leaderboard with the caller's most recent compagnia", async () => {
    const marco = await login("Marco");
    const gs = [await guest(marco.cookie, "A"), await guest(marco.cookie, "B"), await guest(marco.cookie, "C")];
    await call("POST", "/matches", marco.cookie, match([marco.me.id, ...gs.map((g) => g.id)], [setWonBy(0, 31)]));
    expect(await json<LeaderboardEntryDTO[]>(call("GET", "/leaderboard", marco.cookie))).toHaveLength(4);
    expect((await call("GET", "/leaderboard")).status).toBe(404);
  });

  it("keep ratings apart: a match in one doesn't move the other", async () => {
    const marco = await login("Marco");
    const luca = await login("Luca");
    const poli = await compagnia("Poli", marco, [luca]);
    const uni = [await guest(marco.cookie, "Uno"), await guest(marco.cookie, "Due")];
    await call("POST", "/matches", marco.cookie, match([marco.me.id, uni[0]!.id, luca.me.id, uni[1]!.id], [setWonBy(0, 31), setWonBy(0, 31)], { groupId: poli.id }));
    const poliBefore = await board(marco.cookie, poli.id);

    // Marco, Luca and two volleyball players: Pallavolo starts here.
    const vb = [await guest(marco.cookie, "Sara"), await guest(marco.cookie, "Tom")];
    const res = await call("POST", "/matches", marco.cookie, match([marco.me.id, vb[0]!.id, luca.me.id, vb[1]!.id], [setWonBy(1, 31), setWonBy(1, 31)], { newGroup: "Pallavolo" }));
    const { groupId: volley } = (await res.json()) as { groupId: string };

    expect(await board(marco.cookie, poli.id)).toEqual(poliBefore);
    const volleyBoard = await board(marco.cookie, volley);
    expect(volleyBoard.map((e) => e.player.name).sort()).toEqual(["Luca", "Marco", "Sara", "Tom"]);
    expect(volleyBoard.find((e) => e.player.id === marco.me.id)!.rating).toBeLessThan(1500);

    // Luca was seated, so he's in Pallavolo too; the Poli guests aren't.
    expect((await me(luca.cookie)).groups.map((g) => g.name)).toEqual(["Pallavolo", "Poli"]);
    const picker = await json<PickablePlayerDTO[]>(call("GET", "/players", marco.cookie));
    expect(picker.find((p) => p.name === "Sara")!.groupIds).toEqual([volley]);
    expect(picker.find((p) => p.name === "Uno")!.groupIds).toEqual([poli.id]);
    expect(picker.find((p) => p.name === "Luca")!.groupIds.sort()).toEqual([poli.id, volley].sort());

    // Stats: one compagnia with its rating, or all of them without one.
    const inPoli = await stats(marco.cookie, marco.me.id, poli.id);
    expect(inPoli).toMatchObject({ scope: poli.id, matchesWon: 1 });
    expect(inPoli.leaderboard?.rating).toBeGreaterThan(1500);
    const all = await stats(marco.cookie, marco.me.id, "all");
    expect(all).toMatchObject({ scope: "all", matchesPlayed: 2, matchesWon: 1, leaderboard: null });
    expect(all.groups).toHaveLength(2);
    // Sara shares only Pallavolo with Marco: asking for Poli falls back to it.
    expect((await stats(marco.cookie, vb[0]!.id, poli.id)).scope).toBe(volley);

    // Lists are per compagnia.
    expect(await json<MatchSummaryDTO[]>(call("GET", `/matches?group=${poli.id}`, marco.cookie))).toHaveLength(1);
  });

  it("only seat people from the recorder's compagnie, or their own guests", async () => {
    const marco = await login("Marco");
    const stranger = await login("Intruso");
    const strangerGuest = await guest(stranger.cookie, "Ospite di altri");
    const gs = [await guest(marco.cookie, "A"), await guest(marco.cookie, "B")];

    let res = await call("POST", "/matches", marco.cookie, match([marco.me.id, stranger.me.id, ...gs.map((g) => g.id)], [setWonBy(0, 31)]));
    expect(res.status).toBe(403);
    expect(((await res.json()) as { error: string }).error).toBe("seat_forbidden");
    res = await call("POST", "/matches", marco.cookie, match([marco.me.id, strangerGuest.id, ...gs.map((g) => g.id)], [setWonBy(0, 31)]));
    expect(((await res.json()) as { error: string }).error).toBe("seat_forbidden");

    const theirs = await compagnia("Loro", stranger);
    res = await call("POST", "/matches", marco.cookie, match([marco.me.id, ...gs.map((g) => g.id), (await guest(marco.cookie, "C")).id], [setWonBy(0, 31)], { groupId: theirs.id }));
    expect(((await res.json()) as { error: string }).error).toBe("not_a_member");
  });

  it("go in the recorder's most recent one when an old app doesn't say", async () => {
    const marco = await login("Marco");
    const gs = [await guest(marco.cookie, "A"), await guest(marco.cookie, "B"), await guest(marco.cookie, "C")];
    const seats = [marco.me.id, ...gs.map((g) => g.id)];
    await call("POST", "/matches", marco.cookie, match(seats, [setWonBy(0, 31)], { newGroup: "Prima" }));
    await call("POST", "/matches", marco.cookie, match(seats, [setWonBy(0, 31)], { newGroup: "Seconda" }));
    const res = await call("POST", "/matches", marco.cookie, match(seats, [setWonBy(0, 31)]));
    expect(((await res.json()) as { groupId: string }).groupId).toBe(await groupOf(marco.cookie, "Seconda"));
  });

  it("can be renamed by any member, and the others are told", async () => {
    const marco = await login("Marco");
    const nico = await login("Nico");
    const g = await compagnia("Poli", marco, [nico]);
    const outsider = await login("Intruso");
    expect((await call("PUT", `/groups/${g.slug}`, outsider.cookie, { name: "Mia" })).status).toBe(403);

    const renamed = await json<GroupDetailDTO>(call("PUT", `/groups/${g.slug}`, nico.cookie, { name: "Poli Milano" }));
    expect(renamed).toMatchObject({ name: "Poli Milano", slug: g.slug });
    expect((await bell(marco.cookie)).items[0]).toMatchObject({
      type: "group_renamed",
      actor: { id: nico.me.id },
      group: { slug: g.slug, name: "Poli Milano" },
    });
    expect((await bell(nico.cookie)).unread).toBe(0);
  });

  it("remove a member by majority, for good", async () => {
    const [marco, nico, ale] = [await login("Marco"), await login("Nico"), await login("Ale")];
    const g = await compagnia("Poli", marco, [nico, ale]);
    const gs = [await guest(marco.cookie, "G1")];
    await call("POST", "/matches", marco.cookie, match([marco.me.id, nico.me.id, ale.me.id, gs[0]!.id], [setWonBy(0, 31)], { groupId: g.id }));

    expect((await call("POST", `/groups/${g.slug}/removals`, marco.cookie, { playerId: marco.me.id })).status).toBe(400);
    expect(await json(call("POST", `/groups/${g.slug}/removals`, marco.cookie, { playerId: ale.me.id }))).toEqual({ status: "open" });
    expect((await call("POST", `/groups/${g.slug}/removals`, nico.cookie, { playerId: ale.me.id })).status).toBe(409);

    // Ale doesn't vote on himself: Marco and Nico do, 2 of 2 needed.
    const page = await json<GroupDetailDTO>(call("GET", `/groups/${g.slug}`, nico.cookie));
    expect(page.removals).toHaveLength(1);
    expect(page.removals[0]).toMatchObject({ target: { id: ale.me.id }, yes: 1, eligible: 2, needed: 2, canVote: true });
    expect((await bell(nico.cookie)).items[0]).toMatchObject({ type: "removal_proposed", target: { id: ale.me.id } });
    const id = page.removals[0]!.id;
    expect((await call("POST", `/groups/${g.slug}/removals/${id}/vote`, ale.cookie, { vote: "no" })).status).toBe(403);
    expect(await json(call("POST", `/groups/${g.slug}/removals/${id}/vote`, nico.cookie, { vote: "yes" }))).toEqual({ status: "approved" });

    // Out of the switcher, the leaderboard and the picker; the link won't let him back.
    expect((await me(ale.cookie)).groups).toEqual([]);
    expect((await bell(ale.cookie)).items[0]).toMatchObject({ type: "member_removed", group: { slug: g.slug } });
    expect((await call("POST", `/groups/${g.slug}/join`, ale.cookie)).status).toBe(403);
    expect((await board(marco.cookie, g.id)).map((e) => e.player.id)).not.toContain(ale.me.id);
    expect((await json<PlayerDTO[]>(call("GET", "/players", marco.cookie))).map((p) => p.id)).not.toContain(ale.me.id);
    const res = await call("POST", "/matches", marco.cookie, match([marco.me.id, nico.me.id, ale.me.id, gs[0]!.id], [setWonBy(0, 31)], { groupId: g.id }));
    expect(((await res.json()) as { error: string }).error).toBe("player_removed");
    // His past match stays.
    expect(await json<MatchSummaryDTO[]>(call("GET", `/matches?group=${g.id}`, marco.cookie))).toHaveLength(1);
  });

  it("keep a member when the vote fails, and let the site admin remove outright", async () => {
    env.ADMIN_EMAILS = "boss@demo.local";
    const [marco, nico, ale] = [await login("Marco"), await login("Nico"), await login("Ale")];
    const g = await compagnia("Poli", marco, [nico, ale]);
    await call("POST", `/groups/${g.slug}/removals`, marco.cookie, { playerId: ale.me.id });
    const id = (await json<GroupDetailDTO>(call("GET", `/groups/${g.slug}`, marco.cookie))).removals[0]!.id;
    expect(await json(call("POST", `/groups/${g.slug}/removals/${id}/vote`, nico.cookie, { vote: "no" }))).toEqual({ status: "rejected" });
    expect((await me(ale.cookie)).groups).toHaveLength(1);

    expect((await call("POST", `/groups/${g.slug}/members/${ale.me.id}/remove`, marco.cookie)).status).toBe(403);
    const boss = await login("Boss");
    const page = await json<GroupDetailDTO>(call("GET", `/groups/${g.slug}`, boss.cookie));
    expect(page).toMatchObject({ membership: "none", canAdminRemove: true });
    expect(page.members).toHaveLength(3);
    expect((await call("POST", `/groups/${g.slug}/members/${ale.me.id}/remove`, boss.cookie)).status).toBe(200);
    expect((await me(ale.cookie)).groups).toEqual([]);
  });
});

describe("the compagnie migration", () => {
  it("puts everything already played in Poli, with everyone in it", async () => {
    env.db = createTestD1({
      before: "0004",
      run(db) {
        db.exec(`
          INSERT INTO players (id, google_sub, email, name) VALUES ('p1', 'dev-marco', 'marco@demo.local', 'Marco');
          INSERT INTO players (id, name) VALUES ('g1', 'Ale'), ('g2', 'Bea'), ('g3', 'Cico');
          INSERT INTO matches (id, played_at, recorded_by, sets_won_a, sets_won_b, winner_team)
            VALUES ('m1', '2026-10-10T12:00:00.000Z', 'p1', 1, 0, 0);
          INSERT INTO match_players (match_id, seat, team, player_id)
            VALUES ('m1', 0, 0, 'p1'), ('m1', 1, 1, 'g1'), ('m1', 2, 0, 'g2'), ('m1', 3, 1, 'g3');
          INSERT INTO match_sets (match_id, set_index, target, score_a, score_b, winner_team) VALUES ('m1', 0, 31, 33, 11, 0);
          INSERT INTO ratings (player_id, theta, rating, uncertainty, sets_rated, updated_at)
            VALUES ('p1', 0.2, 1540, 150, 1, '2026-10-10T12:00:00.000Z');
          INSERT INTO notifications (id, player_id, type, match_id) VALUES ('n1', 'p1', 'match_deleted', 'm1');
        `);
      },
    });
    const marco = await login("Marco");
    expect(marco.me.id).toBe("p1");
    expect(marco.me.groups).toHaveLength(1);
    expect(marco.me.groups[0]).toMatchObject({ name: "Poli", memberCount: 4, rating: 1540 });
    expect(marco.me.groups[0]!.slug).toMatch(/^poli-[0-9a-f]{4}$/);
    const poli = marco.me.groups[0]!.id;
    expect((await board(marco.cookie, poli))[0]).toMatchObject({ player: { id: "p1" }, rating: 1540 });
    expect((await detail(marco.cookie, "m1")).group.name).toBe("Poli");
    expect((await bell(marco.cookie)).items).toHaveLength(1);
  });
});

describe("online matches", () => {
  it("comes back online only when stored as one, never from a submission", async () => {
    const owner = await login("Marco");
    const [g1, g2, g3] = [await guest(owner.cookie, "Ale"), await guest(owner.cookie, "Bea"), await guest(owner.cookie, "Cico")];
    const g = await compagnia("Poli", owner);
    const online = match([owner.me.id, g1.id, g2.id, g3.id], [setWonBy(0, 41)], { groupId: g.id });
    await insertMatch(env.db as D1Database, online, owner.me.id, g.id, [], true);
    const sent = match([owner.me.id, g1.id, g2.id, g3.id], [setWonBy(1, 31)], { groupId: g.id });
    expect((await call("POST", "/matches", owner.cookie, { ...sent, online: true })).status).toBe(201);

    const list = await json<MatchSummaryDTO[]>(call("GET", `/matches?group=${g.id}`, owner.cookie));
    expect(list.find((m) => m.id === online.id)!.online).toBe(true);
    expect(list.find((m) => m.id === sent.id)!.online).toBe(false);
    expect((await detail(owner.cookie, online.id)).online).toBe(true);
    expect((await detail(owner.cookie, sent.id)).online).toBe(false);
  });
});

describe("migration 0006", () => {
  it("keeps every match, set and hand, and marks them all offline", async () => {
    const tables = ["matches", "match_players", "match_sets", "hands"];
    let before: Record<string, unknown[]> = {};
    env.db = createTestD1({
      before: "0006",
      run(db) {
        db.exec(`
          INSERT INTO players (id, google_sub, email, name) VALUES ('p1', 'dev-marco', 'marco@demo.local', 'Marco');
          INSERT INTO players (id, name) VALUES ('g1', 'Ale'), ('g2', 'Bea'), ('g3', 'Cico');
          INSERT INTO groups (id, slug, name, created_by) VALUES ('poli', 'poli-abcd', 'Poli', 'p1');
          INSERT INTO matches (id, group_id, played_at, recorded_by, sets_won_a, sets_won_b, winner_team)
            VALUES ('m1', 'poli', '2026-11-10T12:00:00.000Z', 'p1', 1, 0, 0);
          INSERT INTO match_players (match_id, seat, team, player_id)
            VALUES ('m1', 0, 0, 'p1'), ('m1', 1, 1, 'g1'), ('m1', 2, 0, 'g2'), ('m1', 3, 1, 'g3');
          INSERT INTO match_sets (match_id, set_index, target, score_a, score_b, winner_team) VALUES ('m1', 0, 41, 44, 20, 0);
          INSERT INTO hands (match_id, set_index, hand_index, mano_seat, points_a, points_b, maraffa)
            VALUES ('m1', 0, 0, 0, 3, 0, 1), ('m1', 0, 1, 1, 2, 1, 0);
        `);
        before = Object.fromEntries(tables.map((t) => [t, db.prepare(`SELECT * FROM ${t} ORDER BY rowid`).all()]));
      },
    });
    const all = async (sql: string) => (await db().prepare(sql).all<Record<string, unknown>>()).results;
    for (const t of tables) {
      const rows = (await all(`SELECT * FROM ${t} ORDER BY rowid`)).map(({ online: _, ...row }) => row);
      expect(rows).toEqual(before[t]);
    }
    expect(await all("SELECT DISTINCT online FROM matches")).toEqual([{ online: 0 }]);
    expect((await detail(await login("Marco").then((s) => s.cookie), "m1")).hands[0]).toHaveLength(2);
  });
});

describe("demo sign-in", () => {
  it("does not exist outside local development", async () => {
    env.ENVIRONMENT = "production";
    expect((await app.request("/auth/dev", {}, env)).status).toBe(404);
  });
});

/**
 * Hiding provisional players, matches in progress, and looking for players.
 * See docs/design/leaderboard-filter.md, live-matches.md and lfg.md.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { LfgDTO, LiveMatchDTO, LiveMatchSubmitDTO, MeDTO } from "@maraffometro/shared";
import { app, board, call, compagnia, env, guest, json, login, match, resetEnv, setWonBy, stats, type Session } from "./helpers";
import { createTestD1 } from "./d1";
import { Device, stubPushService, vapidSecrets } from "./pushDevice";

beforeEach(resetEnv);
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const db = () => env.db as D1Database;

describe("the leaderboard without provisional players", () => {
  it("ranks definitive players among themselves", async () => {
    const { cookie, me } = await login("Marco");
    const [a, b, c, d] = [await guest(cookie, "A"), await guest(cookie, "B"), await guest(cookie, "C"), await guest(cookie, "D")];
    const g = (await json<{ groupId: string }>(call("POST", "/matches", cookie, match([me.id, a.id, b.id, c.id], [setWonBy(0, 41)])))).groupId;
    await call("POST", "/matches", cookie, match([me.id, a.id, b.id, d.id], [setWonBy(0, 41)], { groupId: g }));
    // Set the ratings by hand: 1st and 2nd definitive, 3rd and 4th provisional, 5th definitive.
    const order: [string, number, number][] = [
      [me.id, 1700, 20],
      [a.id, 1650, 12],
      [b.id, 1600, 3],
      [c.id, 1550, 5],
      [d.id, 1500, 9],
    ];
    for (const [id, rating, sets] of order) {
      await db().prepare("UPDATE ratings SET rating = ?, sets_rated = ? WHERE player_id = ?").bind(rating, sets, id).run();
    }
    const entries = await board(cookie, g);
    expect(entries.map((e) => e.rank)).toEqual([1, 2, 3, 4, 5]);
    expect(entries.map((e) => e.definitiveRank)).toEqual([1, 2, null, null, 3]);
    expect((await stats(cookie, d.id, g)).leaderboard?.definitiveRank).toBe(3);
    expect((await stats(cookie, b.id, g)).leaderboard?.definitiveRank).toBeNull();
  });
});

/** Marco, Luca, Sara and Tom, all in Poli. */
async function table() {
  const [marco, luca, sara, tom] = [await login("Marco"), await login("Luca"), await login("Sara"), await login("Tom")];
  const g = await compagnia("Poli", marco, [luca, sara, tom]);
  return { marco, luca, sara, tom, g };
}

function snapshot(groupId: string, seats: string[], points: [number, number] = [12, 7]): LiveMatchSubmitDTO {
  return {
    groupId,
    playedAt: new Date().toISOString(),
    seats: seats as LiveMatchSubmitDTO["seats"],
    setsWon: [0, 0],
    current: { target: 41, points },
    hands: 3,
  };
}

const liveIn = (groupId: string, cookie?: string) => json<LiveMatchDTO[]>(call("GET", `/live?group=${groupId}`, cookie));

describe("matches in progress", () => {
  it("are reported by the scorekeeper and shown to anyone with the compagnia", async () => {
    const { marco, luca, sara, tom, g } = await table();
    const id = crypto.randomUUID();
    const seats = [marco.me.id, luca.me.id, sara.me.id, tom.me.id];
    expect((await call("PUT", `/live/${id}`, marco.cookie, snapshot(g.id, seats))).status).toBe(200);
    expect((await call("PUT", `/live/${id}`, marco.cookie, snapshot(g.id, seats, [20, 18]))).status).toBe(200);

    const shown = await liveIn(g.id);
    expect(shown).toHaveLength(1);
    expect(shown[0]!.seats.map((p) => p.name)).toEqual(["Marco", "Luca", "Sara", "Tom"]);
    expect(shown[0]!.current).toEqual({ target: 41, points: [20, 18] });
    expect(shown[0]!.recorder.id).toBe(marco.me.id);
  });

  it("follow the rules of who may record the match", async () => {
    const { marco, luca, sara, tom, g } = await table();
    const outsider = await login("Ugo");
    const seats = [marco.me.id, luca.me.id, sara.me.id, tom.me.id];
    const id = crypto.randomUUID();
    const refusal = async (s: Session, body: LiveMatchSubmitDTO, liveId = crypto.randomUUID()) =>
      (await json<{ error: string }>(call("PUT", `/live/${liveId}`, s.cookie, body))).error;
    expect(await refusal(outsider, snapshot(g.id, seats))).toBe("not_seated");
    expect(await refusal(outsider, snapshot(g.id, [outsider.me.id, luca.me.id, sara.me.id, tom.me.id]))).toBe("not_a_member");
    expect(await refusal(marco, snapshot(g.id, [marco.me.id, outsider.me.id, sara.me.id, tom.me.id]))).toBe("seat_forbidden");
    await call("PUT", `/live/${id}`, marco.cookie, snapshot(g.id, seats));
    expect(await refusal(luca, snapshot(g.id, seats), id)).toBe("live_not_recorder");
  });

  it("disappear after 15 minutes without news, and come back with the next one", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(Date.parse("2026-12-02T12:00:00Z"));
    const { marco, luca, sara, tom, g } = await table();
    const id = crypto.randomUUID();
    const seats = [marco.me.id, luca.me.id, sara.me.id, tom.me.id];
    await call("PUT", `/live/${id}`, marco.cookie, snapshot(g.id, seats));
    vi.setSystemTime(Date.parse("2026-12-02T12:14:00Z"));
    expect(await liveIn(g.id)).toHaveLength(1);
    vi.setSystemTime(Date.parse("2026-12-02T12:16:00Z"));
    expect(await liveIn(g.id)).toHaveLength(0);
    await call("PUT", `/live/${id}`, marco.cookie, snapshot(g.id, seats, [30, 25]));
    expect((await liveIn(g.id))[0]!.current?.points).toEqual([30, 25]);
  });

  it("end when the match is recorded or discarded", async () => {
    const { marco, luca, sara, tom, g } = await table();
    const seats = [marco.me.id, luca.me.id, sara.me.id, tom.me.id];
    const m = match(seats, [setWonBy(0, 41)], { groupId: g.id });
    await call("PUT", `/live/${m.id}`, marco.cookie, snapshot(g.id, seats));
    const other = crypto.randomUUID();
    await call("PUT", `/live/${other}`, marco.cookie, snapshot(g.id, seats));
    expect(await liveIn(g.id)).toHaveLength(2);

    expect((await call("POST", "/matches", marco.cookie, m)).status).toBe(201);
    expect((await liveIn(g.id)).map((l) => l.id)).toEqual([other]);
    // Only the scorekeeper discards.
    await call("DELETE", `/live/${other}`, luca.cookie);
    expect(await liveIn(g.id)).toHaveLength(1);
    await call("DELETE", `/live/${other}`, marco.cookie);
    expect(await liveIn(g.id)).toHaveLength(0);
  });
});

describe("looking for players", () => {
  /**
   * Marco is at a table with a guest. Luca, Sara, Tom and Giulia are in Poli
   * with a phone each; Giulia turned Poli's calls off; Ugo is in Pallavolo only.
   */
  async function scene() {
    Object.assign(env, await vapidSecrets());
    const { marco, luca, sara, tom, g } = await table();
    const giulia = await login("Giulia");
    const ugo = await login("Ugo");
    await call("POST", `/groups/${g.slug}/join`, giulia.cookie);
    await compagnia("Pallavolo", ugo);
    const devices = new Map<string, Device>();
    for (const s of [marco, luca, sara, tom, giulia, ugo]) {
      const d = await Device.create(s.me.name);
      devices.set(s.me.name, d);
      expect((await call("PUT", "/push/subscription", s.cookie, d.subscription)).status).toBe(200);
    }
    stubPushService([...devices.values()]);
    expect((await call("PUT", `/groups/${g.slug}/lfg-push`, giulia.cookie, { on: false })).status).toBe(200);
    const pal = await guest(marco.cookie, "Pal");
    const phone = (name: string) => devices.get(name)!;
    const start = (body: Record<string, unknown> = {}) =>
      json<LfgDTO>(call("POST", "/lfg", marco.cookie, { groupId: g.id, present: [marco.me.id, pal.id], place: "al bar", ...body }));
    return { marco, luca, sara, tom, giulia, ugo, g, pal, phone, start };
  }

  const replyTo = (s: Session, id: string, body: unknown) => call("PUT", `/lfg/${id}/reply`, s.cookie, body);

  it("calls the compagnia's members who want calls, and not those at a table", async () => {
    const { marco, luca, tom, giulia, g, phone, start } = await scene();
    // Tom is at another table right now, with three friends of his.
    const busy = [tom.me.id, ...(await Promise.all(["T1", "T2", "T3"].map(async (n) => (await guest(tom.cookie, n)).id)))];
    expect((await call("PUT", `/live/${crypto.randomUUID()}`, tom.cookie, snapshot(g.id, busy))).status).toBe(200);

    const s = await start();
    expect(s).toMatchObject({ status: "open", missing: 2, place: "al bar", called: 2, mine: true });
    expect(phone("Luca").received).toEqual([
      expect.objectContaining({ title: "Marco cerca 2 giocatori", body: "al bar · Poli. Ci sei?", url: `/lfg/${s.id}` }),
    ]);
    expect(phone("Luca").received[0]!.headers.urgency).toBe("high");
    expect(phone("Sara").titles).toEqual(["Marco cerca 2 giocatori"]);
    expect(phone("Tom").received).toEqual([]);
    expect(phone("Giulia").received).toEqual([]);
    expect(phone("Ugo").received).toEqual([]);
    expect(phone("Marco").received).toEqual([]);

    // Not pushed, but still in the app: on the home page, and answerable.
    expect((await json<LfgDTO[]>(call("GET", `/lfg?group=${g.id}`, giulia.cookie))).map((x) => x.id)).toEqual([s.id]);
    expect((await replyTo(tom, s.id, { answer: "no" })).status).toBe(200);
    expect((await call("GET", `/lfg/${s.id}`, luca.cookie)).status).toBe(200);
    expect(marco.me.id).toBe(s.searcher.id);
  });

  it("keeps it in the compagnia", async () => {
    const { ugo, g, start } = await scene();
    const s = await start();
    expect((await json<{ error: string }>(call("GET", `/lfg/${s.id}`, ugo.cookie))).error).toBe("not_a_member");
    expect((await json<{ error: string }>(replyTo(ugo, s.id, { answer: "yes" }))).error).toBe("not_a_member");
    expect(await json(call("GET", `/lfg?group=${g.id}`, ugo.cookie))).toEqual([]);
  });

  it("refuses a table it can't be", async () => {
    const { marco, luca, sara, tom, g, start } = await scene();
    const err = async (body: Record<string, unknown>) => (await json<{ error: string }>(call("POST", "/lfg", marco.cookie, { groupId: g.id, ...body }))).error;
    expect(await err({ present: [luca.me.id] })).toBe("lfg_needs_a_seat");
    expect(await err({ present: [marco.me.id, luca.me.id, sara.me.id, tom.me.id] })).toBe("invalid_request");
    expect(await err({ present: [marco.me.id], minutes: 20 })).toBe("invalid_request");
    expect(await err({ present: [marco.me.id, (await login("Ugo2")).me.id] })).toBe("seat_forbidden");
    expect((await start({ minutes: 60 })).status).toBe("open");
  });

  it("brings the answers to the searcher and lets them fill the table", async () => {
    const { marco, luca, sara, tom, giulia, phone, start } = await scene();
    const s = await start();

    await replyTo(luca, s.id, { answer: "yes" });
    await replyTo(sara, s.id, { answer: "later", etaMinutes: 15, comment: "finisco l'esercitazione" });
    await replyTo(tom, s.id, { answer: null, comment: "domani!" });
    await replyTo(giulia, s.id, { answer: "yes" });
    expect(phone("Marco").received.map((r) => [r.title, r.body])).toEqual([
      ["Luca: ci sono", "Ne mancano 2"],
      ["Sara: arrivo tra 15 min", "finisco l'esercitazione"],
      ["Tom: ha scritto", "domani!"],
      ["Giulia: ci sono", "Ne mancano 2"],
    ]);
    expect(new Set(phone("Marco").received.map((r) => r.tag))).toEqual(new Set([`lfg-${s.id}-replies`]));

    const take = (id: string, who = marco) => call("POST", `/lfg/${s.id}/take`, who.cookie, { playerId: id });
    expect((await json<{ error: string }>(take(tom.me.id))).error).toBe("lfg_not_available");
    expect((await json<{ error: string }>(take(sara.me.id, luca))).error).toBe("lfg_not_searcher");
    expect((await json<{ error: string }>(replyTo(marco, s.id, { answer: "yes" }))).error).toBe("lfg_own_search");

    let now = await json<LfgDTO>(take(luca.me.id));
    expect(now.missing).toBe(1);
    expect(phone("Luca").titles).toEqual(["Marco cerca 2 giocatori", "Sei dentro!"]);
    expect(phone("Luca").received[1]!.body).toBe("Marco ti aspetta al bar");
    // Taking someone already seated tells them nothing new.
    await take(luca.me.id);
    expect(phone("Luca").titles).toHaveLength(2);

    now = await json<LfgDTO>(call("POST", `/lfg/${s.id}/untake`, marco.cookie, { playerId: luca.me.id }));
    expect(now.missing).toBe(2);
    await take(luca.me.id);
    now = await json<LfgDTO>(take(sara.me.id));
    expect(now).toMatchObject({ status: "full", missing: 0 });
    expect(now.seats.map((x) => [x.player.name, x.taken])).toEqual([
      ["Marco", false],
      ["Pal", false],
      ["Luca", true],
      ["Sara", true],
    ]);
    expect(now.replies.map((r) => r.player.name)).toEqual(["Luca", "Giulia", "Sara", "Tom"]);
    // Giulia said yes and wasn't taken: she hears the table is full. Tom only commented.
    expect(phone("Giulia").titles).toEqual(["Tavolo al completo"]);
    expect(phone("Tom").titles).toEqual(["Marco cerca 2 giocatori"]);
    expect((await json<{ error: string }>(replyTo(tom, s.id, { answer: "yes" }))).error).toBe("lfg_closed");
  });

  it("frees the seat of someone taken who then says no", async () => {
    const { marco, luca, start } = await scene();
    const s = await start();
    await replyTo(luca, s.id, { answer: "yes" });
    await call("POST", `/lfg/${s.id}/take`, marco.cookie, { playerId: luca.me.id });
    const now = await json<LfgDTO>(replyTo(luca, s.id, { answer: "no", comment: "scusate" }));
    expect(now.missing).toBe(2);
  });

  it("tells those coming when the searcher stops, or starts another search", async () => {
    const { marco, luca, sara, phone, start } = await scene();
    const first = await start();
    await replyTo(luca, first.id, { answer: "later", etaMinutes: 5 });
    const second = await start({ place: "in Poli" });
    expect((await json<LfgDTO>(call("GET", `/lfg/${first.id}`, marco.cookie))).status).toBe("stopped");
    expect(phone("Luca").titles).toEqual(["Marco cerca 2 giocatori", "Marco ha smesso di cercare", "Marco cerca 2 giocatori"]);

    await replyTo(sara, second.id, { answer: "yes" });
    expect((await json<LfgDTO>(call("PATCH", `/lfg/${second.id}`, marco.cookie, { place: "al bar" }))).place).toBe("al bar");
    expect((await json<LfgDTO>(call("POST", `/lfg/${second.id}/stop`, marco.cookie))).status).toBe("stopped");
    expect(phone("Sara").titles.at(-1)).toBe("Marco ha smesso di cercare");
  });

  it("expires after the time the searcher chose", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(Date.parse("2026-12-02T12:00:00Z"));
    const { luca, g, start } = await scene();
    const s = await start({ minutes: 15 });
    expect(s.expiresAt).toBe("2026-12-02T12:15:00.000Z");
    vi.setSystemTime(Date.parse("2026-12-02T12:16:00Z"));
    expect((await json<LfgDTO>(call("GET", `/lfg/${s.id}`, luca.cookie))).status).toBe("expired");
    expect((await json<{ error: string }>(replyTo(luca, s.id, { answer: "yes" }))).error).toBe("lfg_closed");
    expect(await json(call("GET", `/lfg?group=${g.id}`, luca.cookie))).toEqual([]);
  });

  it("forgets a phone the push service says is gone", async () => {
    const { luca, phone, start } = await scene();
    phone("Luca").status = 410;
    await start();
    const left = await db()
      .prepare("SELECT COUNT(*) AS n FROM push_subscriptions WHERE player_id = ?")
      .bind(luca.me.id)
      .first<{ n: number }>();
    expect(left!.n).toBe(0);
  });

  it("calls nobody when this server has no keys, and says so", async () => {
    const { luca } = await table();
    expect((await json<{ error: string }>(call("GET", "/push/key", luca.cookie))).error).toBe("push_unavailable");
    Object.assign(env, await vapidSecrets());
    expect((await json<{ publicKey: string }>(call("GET", "/push/key"))).publicKey).toBe(env.VAPID_PUBLIC_KEY);
  });

  it("shows each compagnia's switch on the profile", async () => {
    const { giulia, g } = await scene();
    const groups = (await json<MeDTO>(call("GET", "/me", giulia.cookie))).groups;
    expect(groups.find((x) => x.id === g.id)!.lfgPush).toBe(false);
  });
});

describe("migration 0005", () => {
  /** Every row of every table, by table, minus the column 0005 adds. */
  function snapshot(all: (sql: string) => Record<string, unknown>[]) {
    const tables = all("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name");
    return Object.fromEntries(
      tables.map(({ name }) => [
        name,
        all(`SELECT * FROM "${name}" ORDER BY rowid`).map(({ lfg_push: _, ...row }) => row),
      ]),
    );
  }

  it("keeps every row already there, and turns calls on for every member", async () => {
    let before: Record<string, unknown> = {};
    env.db = createTestD1({
      before: "0005",
      run(db) {
        db.exec(`
          INSERT INTO players (id, google_sub, email, name) VALUES ('p1', 'dev-marco', 'marco@demo.local', 'Marco'),
            ('p2', 'dev-luca', 'luca@demo.local', 'Luca');
          INSERT INTO players (id, name, created_by) VALUES ('g1', 'Ale', 'p1'), ('g2', 'Bea', 'p1');
          INSERT INTO groups (id, slug, name, created_by) VALUES ('poli', 'poli-abcd', 'Poli', 'p1');
          INSERT INTO group_members (group_id, player_id) VALUES ('poli', 'p1'), ('poli', 'p2'), ('poli', 'g1');
          INSERT INTO group_members (group_id, player_id, removed_at) VALUES ('poli', 'g2', '2026-11-20T10:00:00.000Z');
          INSERT INTO matches (id, group_id, played_at, recorded_by, sets_won_a, sets_won_b, winner_team)
            VALUES ('m1', 'poli', '2026-11-10T12:00:00.000Z', 'p1', 1, 0, 0);
          INSERT INTO match_players (match_id, seat, team, player_id)
            VALUES ('m1', 0, 0, 'p1'), ('m1', 1, 1, 'p2'), ('m1', 2, 0, 'g1'), ('m1', 3, 1, 'g2');
          INSERT INTO match_sets (match_id, set_index, target, score_a, score_b, winner_team) VALUES ('m1', 0, 41, 44, 20, 0);
          INSERT INTO ratings (group_id, player_id, theta, rating, uncertainty, sets_rated, updated_at)
            VALUES ('poli', 'p1', 0.2, 1540, 150, 9, '2026-11-10T12:00:00.000Z');
          INSERT INTO rating_changes (match_id, player_id, rating_before, rating_after) VALUES ('m1', 'p1', 1500, 1540);
          INSERT INTO notifications (id, player_id, type, group_id, actor_id) VALUES ('n1', 'p2', 'group_renamed', 'poli', 'p1');
          INSERT INTO deletion_proposals (id, match_id, proposed_by, status) VALUES ('d1', 'm1', 'p2', 'rejected');
          INSERT INTO deletion_votes (proposal_id, player_id, vote) VALUES ('d1', 'p1', 'no');
        `);
        before = snapshot((sql) => db.prepare(sql).all() as Record<string, unknown>[]);
      },
    });
    const all = async (sql: string) => (await db().prepare(sql).all<Record<string, unknown>>()).results;
    const after: Record<string, unknown> = {};
    for (const name of Object.keys(before)) {
      after[name] = (await all(`SELECT * FROM "${name}" ORDER BY rowid`)).map(({ lfg_push: _, online: __, ...row }) => row);
    }
    expect(after).toEqual(before);
    expect((before.players as unknown[]).length).toBe(4);
    expect(await all("SELECT DISTINCT lfg_push FROM group_members")).toEqual([{ lfg_push: 1 }]);

    // And the app reads it as before.
    const marco = await login("Marco");
    expect(marco.me.groups).toMatchObject([{ id: "poli", name: "Poli", rating: 1540, lfgPush: true }]);
    expect((await board(marco.cookie, "poli"))[0]).toMatchObject({ player: { id: "p1" }, rating: 1540, definitiveRank: 1 });
  });
});

describe("pushing to a large compagnia", () => {
  it("splits the devices into batches, each in a call of its own", async () => {
    Object.assign(env, await vapidSecrets());
    const { marco, luca, g } = await table();
    // Luca has many devices: 45 subscriptions make 15 batches of 3.
    const devices = await Promise.all(Array.from({ length: 45 }, (_, i) => Device.create(`luca${i}`)));
    for (const d of devices) await call("PUT", "/push/subscription", luca.cookie, d.subscription);
    stubPushService(devices);
    const batches: number[] = [];
    env.SELF = {
      fetch: async (url: string, init: RequestInit) => {
        batches.push((JSON.parse(init.body as string) as { subscriptions: unknown[] }).subscriptions.length);
        return app.request(new URL(url).pathname, init, env);
      },
    };
    await call("POST", "/lfg", marco.cookie, { groupId: g.id, present: [marco.me.id] });
    expect(batches).toEqual(Array(15).fill(3));
    expect(devices.every((d) => d.titles.length === 1)).toBe(true);
  });

  it("sends a small compagnia's as one batch, still in a call of its own", async () => {
    Object.assign(env, await vapidSecrets());
    const { marco, luca, g } = await table();
    const phone = await Device.create("luca");
    await call("PUT", "/push/subscription", luca.cookie, phone.subscription);
    stubPushService([phone]);
    let calls = 0;
    env.SELF = {
      fetch: async (url: string, init: RequestInit) => {
        calls++;
        return app.request(new URL(url).pathname, init, env);
      },
    };
    await call("POST", "/lfg", marco.cookie, { groupId: g.id, present: [marco.me.id] });
    expect(calls).toBe(1);
    expect(phone.titles).toEqual(["Marco cerca 3 giocatori"]);
  });

  it("refuses a batch from outside the Worker", async () => {
    const res = await app.request("/internal/push", { method: "POST", body: "{}" }, env);
    expect(res.status).toBe(404);
  });
});

describe("explaining a match's points", () => {
  async function played() {
    const { cookie, me } = await login("Marco");
    const [a, b, c] = [await guest(cookie, "Anna"), await guest(cookie, "Bea"), await guest(cookie, "Ciro")];
    const first = match([me.id, a.id, b.id, c.id], [setWonBy(0, 41)]);
    const groupId = (await json<{ groupId: string }>(call("POST", "/matches", cookie, first))).groupId;
    const second = match([me.id, a.id, b.id, c.id], [setWonBy(1, 31), setWonBy(1, 51)], { groupId });
    await call("POST", "/matches", cookie, second);
    return { cookie, id: second.id, first: first.id, seats: [me.id, a.id, b.id, c.id], groupId };
  }

  it("explains a match as it stood then, whatever was played after", async () => {
    const { cookie, first, seats, groupId } = await played();
    const lines = async () => (await json<{ lines: string[] }>(call("POST", `/matches/${first}/explain`))).lines;
    const then = await lines();
    expect(then).toContain("Marco è alla prima partita: il sistema non sa ancora quanto vale, quindi i suoi punti si muovono di più.");
    for (let i = 0; i < 4; i++) await call("POST", "/matches", cookie, match(seats, [setWonBy(i % 2 ? 0 : 1, 41)], { groupId }));
    expect(await lines()).toEqual(then);
  });

  it("has the Vecchio retell the summary, and only that", async () => {
    const { cookie, id } = await played();
    const asked: { model: string; input: { messages: { role: string; content: string }[] } }[] = [];
    env.AI = { run: async (model: string, input: never) => (asked.push({ model, input }), { response: " Eh burdèl. " }) };
    const { text, lines } = await json<{ text: string; lines: string[] }>(call("POST", `/matches/${id}/explain`, cookie));
    expect(text).toBe("Eh burdèl.");
    expect(asked[0]!.input.messages[1]!.content).toBe(lines.join("\n"));
    // Marco and Bea won the first match, so they were favourites in the second.
    expect(lines[0]).toMatch(/^Sorpresa, vincono gli sfavoriti: Anna e Ciro battono Marco e Bea 2–0\. Il sistema dava loro solo il \d+% a set/);
    expect(lines).toContain("Vincere la partita, oltre ai set, dà qualche punto in più a Anna e Ciro.");
    expect(lines.find((l) => l.startsWith("Punti:"))).toMatch(/^Punti: Anna \+\d+, Ciro \+\d+, Marco −\d+, Bea −\d+\.$/);
  });

  it("falls back to the summary when the Vecchio can't speak", async () => {
    const { cookie, id } = await played();
    const asleep = async (cookie?: string) => {
      const res = await json<{ text: string | null; lines: string[] }>(call("POST", `/matches/${id}/explain`, cookie));
      return res.text === null && res.lines.length > 0;
    };
    let calls = 0;
    env.AI = { run: async () => (calls++, { response: "Eh." }) };
    expect(await asleep()).toBe(true); // signed out: the allocation isn't for anyone
    expect(calls).toBe(0);
    env.AI = undefined;
    expect(await asleep(cookie)).toBe(true); // not bound
    env.AI = { run: async () => ({ response: "" }) };
    expect(await asleep(cookie)).toBe(true); // empty answer
    env.AI = {
      run: async () => {
        throw new Error("4006: you have used up your daily free allocation");
      },
    };
    expect(await asleep(cookie)).toBe(true); // out of quota
  });

  it("refuses a deleted match", async () => {
    const { cookie, id } = await played();
    await db().prepare("UPDATE matches SET voided_at = ? WHERE id = ?").bind(new Date().toISOString(), id).run();
    expect((await call("POST", `/matches/${id}/explain`, cookie)).status).toBe(409);
  });
});

describe("migration 0007", () => {
  it("keeps every search and marks it as not online", async () => {
    let before: Record<string, unknown>[] = [];
    env.db = createTestD1({
      before: "0007",
      run(db) {
        db.exec(`
          INSERT INTO players (id, google_sub, email, name) VALUES ('p1', 'dev-marco', 'marco@demo.local', 'Marco');
          INSERT INTO groups (id, slug, name, created_by) VALUES ('poli', 'poli-abcd', 'Poli', 'p1');
          INSERT INTO lfg_searches (id, group_id, searcher_id, place, status, called, created_at, expires_at)
            VALUES ('s1', 'poli', 'p1', 'al bar', 'open', 3, '2026-12-20T12:00:00.000Z', '2026-12-20T12:30:00.000Z'),
                   ('s2', 'poli', 'p1', NULL, 'full', 0, '2026-12-19T12:00:00.000Z', '2026-12-19T12:30:00.000Z');
        `);
        before = db.prepare("SELECT * FROM lfg_searches ORDER BY id").all() as Record<string, unknown>[];
      },
    });
    const { results } = await (env.db as D1Database).prepare("SELECT * FROM lfg_searches ORDER BY id").all();
    expect(before).toHaveLength(2);
    expect(results).toEqual(before.map((r) => ({ ...r, online: 0 })));
  });
});

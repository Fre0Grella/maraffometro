/**
 * What every API test needs: a fresh database per test, signing in, calling
 * the routes, and matches to record.
 */
import { expect } from "vitest";
import {
  handFromManoPoints,
  nextManoSeat,
  type GroupRefDTO,
  type Hand,
  type LeaderboardEntryDTO,
  type MatchDetailDTO,
  type MatchSubmitDTO,
  type MeDTO,
  type NotificationsDTO,
  type PlayerDTO,
  type PlayerStatsDTO,
  type Seat,
} from "@maraffometro/shared";
import { createApp } from "../src/index";
import { createTestD1 } from "./d1";

export const app = createApp();
/** The Worker's bindings; tests change them in place. */
export const env: Record<string, unknown> = {};

/** A new, migrated database and the default bindings: call in beforeEach. */
export function resetEnv(): void {
  for (const k of Object.keys(env)) delete env[k];
  Object.assign(env, { db: createTestD1(), JWT_SECRET: "test-secret", FRONTEND_URL: "http://localhost:5173", ENVIRONMENT: "local" });
}

export interface Session {
  cookie: string;
  me: MeDTO;
}

export async function login(name: string): Promise<Session> {
  const res = await app.request(`/auth/dev?name=${name}`, {}, env);
  expect(res.status).toBe(302);
  const cookie = res.headers.get("set-cookie")!.split(";")[0]!;
  return { cookie, me: await me(cookie) };
}

export async function me(cookie: string): Promise<MeDTO> {
  return (await (await app.request("/api/v1/me", { headers: { cookie } }, env)).json()) as MeDTO;
}

export function call(method: string, path: string, cookie?: string, body?: unknown) {
  return app.request(
    `/api/v1${path}`,
    {
      method,
      headers: { ...(cookie ? { cookie } : {}), ...(body ? { "content-type": "application/json" } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    },
    env,
  );
}

export async function json<T>(res: Response | Promise<Response>): Promise<T> {
  return (await (await res).json()) as T;
}

export async function guest(cookie: string, name: string): Promise<PlayerDTO> {
  const res = await call("POST", "/players/guests", cookie, { name });
  expect(res.status).toBe(201);
  return (await res.json()) as PlayerDTO;
}

/** The caller's only (or named) compagnia. */
export async function groupOf(cookie: string, name?: string): Promise<string> {
  const groups = (await me(cookie)).groups;
  const g = name ? groups.find((x) => x.name === name) : groups[0];
  expect(g).toBeDefined();
  return g!.id;
}

/** A compagnia created by `owner`, joined by everyone else through the link. */
export async function compagnia(name: string, owner: Session, others: Session[] = []): Promise<GroupRefDTO> {
  const g = await json<GroupRefDTO>(call("POST", "/groups", owner.cookie, { name }));
  for (const o of others) expect((await call("POST", `/groups/${g.slug}/join`, o.cookie)).status).toBe(200);
  return g;
}

export const board = (cookie: string, groupId: string) => json<LeaderboardEntryDTO[]>(call("GET", `/leaderboard?group=${groupId}`, cookie));
export const stats = (cookie: string, playerId: string, group = "") =>
  json<PlayerStatsDTO>(call("GET", `/players/${playerId}/stats${group ? `?group=${group}` : ""}`, cookie));
export const detail = (cookie: string, id: string) => json<MatchDetailDTO>(call("GET", `/matches/${id}`, cookie));
export const bell = (cookie: string) => json<NotificationsDTO>(call("GET", "/notifications", cookie));

/**
 * A set the given team wins taking 8 of the 11 every hand. Its first hand di
 * mano declares a maraffa, the only kind there is.
 */
export function setWonBy(team: 0 | 1, target: 31 | 41 | 51, firstMano: Seat = 0): { target: 31 | 41 | 51; hands: Hand[] } {
  const hands: Hand[] = [];
  let mano = firstMano;
  let score = 0;
  let maraffaDone = false;
  while (score < target) {
    const winnerIsMano = mano % 2 === team;
    const maraffa: boolean = winnerIsMano && !maraffaDone;
    maraffaDone ||= maraffa;
    hands.push(handFromManoPoints(mano, winnerIsMano ? 8 : 3, maraffa));
    score += 8 + (maraffa ? 3 : 0);
    mano = nextManoSeat(mano);
  }
  return { target, hands };
}

let clock = Date.parse("2026-10-01T12:00:00Z");

export function match(
  seats: string[],
  sets: ReturnType<typeof setWonBy>[],
  where: { groupId?: string; newGroup?: string } = {},
): MatchSubmitDTO {
  clock += 3_600_000; // one match an hour, so "most recent" is well defined
  return {
    id: crypto.randomUUID(),
    playedAt: new Date(clock).toISOString(),
    seats: seats as MatchSubmitDTO["seats"],
    sets,
    ...where,
  };
}


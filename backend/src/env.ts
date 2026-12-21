import type { OnlineTable } from "./online/table";

export type Bindings = {
  db: D1Database;
  JWT_SECRET: string;
  GOOGLE_CLIENT_ID?: string;
  GOOGLE_CLIENT_SECRET?: string;
  FRONTEND_URL: string;
  /**
   * Comma-separated Google emails allowed to void any match: open sign-up
   * means someone could record fake matches nobody else at the table can
   * void. A secret rather than a var, so the addresses stay out of the repo.
   */
  ADMIN_EMAILS?: string;
  /**
   * Web Push (VAPID) key pair, base64url: the uncompressed public point and
   * the private scalar. Without them the app offers no notifications.
   */
  VAPID_PUBLIC_KEY?: string;
  VAPID_PRIVATE_KEY?: string;
  /**
   * This Worker, bound to itself: a large batch of pushes is split over
   * several calls, each with its own CPU budget. Absent locally and in tests.
   */
  SELF?: Fetcher;
  /** One Durable Object per online table, named by its id. */
  TABLES: DurableObjectNamespace<OnlineTable>;
  /** Workers AI, for "Perché questi punti?". Absent locally and in tests unless bound. */
  AI?: Ai;
  /** "local" only under `wrangler dev --env local`; enables the demo sign-in. */
  ENVIRONMENT: string;
};

export type Variables = {
  /** The signed-in player, or null for an anonymous read. */
  playerId: string | null;
};

export type AppEnv = { Bindings: Bindings; Variables: Variables };

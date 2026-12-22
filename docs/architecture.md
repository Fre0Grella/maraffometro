# Maraffometro architecture

Overview only; each main module's detail lives in `docs/design/`, and the
rating model in [ranking.md](ranking.md).

## 1. Goals

Maraffometro keeps the score, the history and a skill ranking for groups
of friends (compagnie) who play **Maraffa** (Beccaccino) together. Each
compagnia has its own leaderboard, history and ratings.

| Quality goal | What it means here |
| --- | --- |
| **No friction** | Open the app, sign in, and play. Nothing to set up before the first match: the first match starts the compagnia. |
| **Works at the table** | Scoring a match never needs a connection; a finished match is never lost. |
| **A fair ranking** | Ratings measure skill, not attendance, from 2v2 results. |
| **Correct scores** | The scorekeeper on the phone and the server never disagree on a result. |
| **Costs nothing to run** | Fits the free tier of one cloud provider; one person maintains it. |

## 2. Constraints

- Cloudflare (Pages, Workers, D1) on the free tier.
- TypeScript everywhere; one npm workspace.
- Sign-in with Google only; no passwords stored.
- Italian user interface; code, routes and API error codes in English.
- A phone-first PWA, installable, used mostly in a canteen with unreliable wifi.

## 3. Context

```mermaid
C4Context
  title Maraffometro: system context
  Person(player, "Player", "Signed in with Google, or just looking")
  System(app, "Maraffometro", "Scorekeeper, history, ranking")
  System_Ext(google, "Google OAuth", "Identity")
  System_Ext(gh, "GitHub Actions", "CI and deploy")
  System_Ext(ai, "Workers AI", "Explains a match's rating changes")
  Rel(player, app, "Scores matches, reads rankings", "HTTPS, PWA")
  Rel(app, google, "Signs players in", "OAuth 2.0 / OIDC")
  Rel(gh, app, "Deploys migrations, Worker, Pages")
  Rel(app, ai, "Asks why the points moved", "AI binding")
```

## 4. Solution strategy

- **One origin.** Pages serves the app and proxies `/api/*` and
  `/auth/*` to the Worker over a service binding, so the session cookie is
  first-party and there is no CORS.
- **Shared rules.** `shared/` holds the game rules and the DTOs, used by
  the scorekeeper and the API alike.
- **Offline first.** A match lives on the phone until it's sent; its id is
  generated there so a retried send is recognised.
- **Recompute, don't update.** Ratings are refitted on the whole history at
  every write, and stored so reads are plain selects.
- **Everything belongs to a compagnia.** A compagnia forms by playing; it
  is unlisted, and anyone with its link can look. Writes need a session.
- **The group governs itself.** Disputes are settled by a majority vote of
  the people concerned; a site admin is the last resort.

## 5. Building blocks

```mermaid
C4Container
  title Maraffometro: containers
  Person(player, "Player")
  Container(spa, "Web app", "Vue 3, Pinia, TanStack Query, PWA", "Scorekeeper, outbox, views")
  Container(proxy, "Pages Functions", "functions/", "Proxy /api and /auth to the Worker")
  Container(api, "API Worker", "Hono", "Auth, REST /api/v1, rating engine")
  Container(table, "Online table", "Durable Object, one per table", "Deals, applies the rules, shows each phone its own cards")
  ContainerDb(db, "D1", "SQLite", "Players, compagnie, matches, hands, ratings, votes, notifications")
  Container(shared, "shared", "TypeScript package", "Game rules, DTOs")
  Rel(player, spa, "Uses")
  Rel(spa, proxy, "fetch", "same origin")
  Rel(proxy, api, "Service binding")
  Rel(api, db, "SQL")
  Rel(api, table, "WebSocket, after checking session and membership")
  Rel(table, db, "Records the finished match")
  Rel(spa, shared, "imports")
  Rel(api, shared, "imports")
```

| Block | Contents |
| --- | --- |
| `frontend/` | Views, the live scorekeeper store (`stores/live.ts`) and its reporter, the outbox (`stores/outbox.ts`), API client and queries, push handlers (`public/push-sw.js`). |
| `frontend/src/online/` | The online table's screen and its WebSocket (`connection.ts`). |
| `frontend/functions/` | The same-origin proxy. |
| `backend/src/routes/` | `auth.ts` (Google OAuth, JWT cookie), `api.ts` (REST), error codes. |
| `backend/src/services/` | Players and guests, compagnie and removal votes, matches, ratings, stats, deletion votes, notifications, matches in progress, searches for players, push subscriptions, why a match moved the points (`pointsSummary.ts`) and the Vecchio who retells it (`explain.ts`). |
| `backend/src/online/` | The online table (`table.ts`, a Durable Object), its messages, recording its match. |
| `backend/src/push/` | Web Push protocol (encryption, VAPID) on WebCrypto. |
| `backend/src/rating/` | The Bradley–Terry engine and its weights ([ranking.md](ranking.md)). |
| `backend/migrations/` | D1 schema, applied in order by CI. |
| `shared/` | `rules.ts` (hand and set scoring, who wins), `cards.ts` and `table.ts` (the card game played online), `groups.ts` (which compagnia a new match goes in), `lfg.ts` (search limits and phrases), `dto.ts`. |

Design docs:

| Module | Doc | Status |
| --- | --- | --- |
| Compagnie (friend groups) | [design/compagnie.md](design/compagnie.md) | implemented |
| Ranking | [ranking.md](ranking.md) | implemented |
| Leaderboard: hiding provisional players | [design/leaderboard-filter.md](design/leaderboard-filter.md) | implemented |
| Ongoing matches | [design/live-matches.md](design/live-matches.md) | implemented |
| Cerca giocatori (push) | [design/lfg.md](design/lfg.md) | implemented |
| Partite online | [design/online-matches.md](design/online-matches.md) | step 1 of 2 built |

## 6. Runtime

### Recording a match

```mermaid
sequenceDiagram
  participant P as Phone (live store)
  participant O as Outbox (localStorage)
  participant W as Worker
  participant D as D1
  P->>P: seat players, pick the compagnia (shared/groups), score hands (shared/rules)
  P->>O: match finished, id generated on the phone
  loop until the server has it
    O->>W: POST /api/v1/matches
    W->>W: validate with shared/rules, check who may be seated
    W->>D: insert match, sets, hands, memberships (idempotent on id)
    W->>D: refit the compagnia's ratings, store rating changes
    W-->>O: 200
  end
  O->>O: remove the match
```

### Joining a compagnia

Usually by being seated in one of its matches. Otherwise through its link
(`/c/:slug`), which shows the compagnia to anyone: signed out, it becomes
the one the device shows, and signing in comes back to the page; signed
in, *Unisciti*.

### Deleting a match

A registered player of the match proposes it; the match's registered
players vote; a strict majority voids it (out of ratings and stats, kept in
the database); everyone is notified through the bell, which polls.

### Looking for players

```mermaid
sequenceDiagram
  participant S as Searcher's phone
  participant W as Worker
  participant D as D1
  participant P as Push services
  participant M as Members' phones
  S->>W: POST /lfg (who's at the table, where, how long)
  W->>D: store the search; who to call (members with calls on and a device, not at a table)
  W-->>S: the search
  W->>P: encrypted push per device (after the answer)
  P->>M: notification
  M->>W: open /lfg/:id, PUT reply
  W->>P: push to the searcher
  S->>W: polls GET /lfg/:id every 5 s; POST take
  W->>P: "Sei dentro!" to whoever was taken; at the end, to those left waiting
```

A match in progress is reported by the scorekeeper's phone (`PUT
/live/:id`, debounced, best-effort) and shown on the home page, polled
every 30 s ([design](design/live-matches.md)).

### An online match

```mermaid
sequenceDiagram
  participant P as Four phones
  participant W as Worker
  participant T as Table (Durable Object)
  participant D as D1
  P->>W: POST /online, then the WebSocket /online/:id/socket
  W->>T: the socket, with the player's id
  loop every move
    P->>T: action (cut, trump, play…)
    T->>T: apply shared/table, store the state
    T-->>P: each phone its own view
  end
  T->>D: match, ratings (retried until written)
```

## 7. Deployment

```mermaid
flowchart LR
  push[push to main] --> check[typecheck, test, build]
  check --> mig[D1 migrations --remote]
  mig --> worker[wrangler deploy: maraffometro-api]
  worker --> pages[wrangler pages deploy: maraffometro.pages.dev]
```

The Worker has no public URL (`workers_dev: false`); it is reached only
through the Pages service binding, and through its own `SELF` binding for
batches of pushes. Online tables are a Durable Object class of the same
Worker, created by the `migrations` in `wrangler.jsonc`. CI records a D1 restore point (Time Travel bookmark)
before applying migrations. Secrets (`JWT_SECRET`, Google client,
`ADMIN_EMAILS`, the VAPID key pair) live in GitHub and are pushed to the
Worker by CI.
Locally, `wrangler dev --env local` uses a SQLite file and a demo sign-in.

## 8. Cross-cutting concepts

- **Identity.** A `players` row per person. Signed in: a Google subject.
  Guest: none, created by a friend, claimed later with a 7-day code that
  merges its history into the claimer.
- **Session.** HS256 JWT, subject = player id, HttpOnly Lax cookie, 30 days.
- **Authorisation.** Reads are open: a compagnia is unlisted, and its link
  shows it to anyone. Writes need a session; playing in a compagnia,
  renaming it and voting need membership; votes need to be a registered
  player concerned; `ADMIN_EMAILS` voids any match and removes any member.
  Searches for players are the exception to open reads: they say where
  people are, so only the compagnia's members see them.
- **Notifications.** Two channels: the bell (rows in D1, polled, for votes
  and renames) and Web Push (for searches for players, opt-in per device
  and per compagnia, and for your turn at an online table). A push is a courtesy, never the record: the
  page it opens always shows the current state.
- **Errors.** The API answers with stable error codes; the app maps them to
  Italian messages.
- **Offline and updates.** Service worker caches the app; a new version is
  offered with a banner, never swapped mid-match; a stale chunk triggers one
  reload.
- **Privacy.** Deleting an account wipes personal data and keeps an
  anonymous row so others' matches still add up.

## 9. Decision log

| Date | Decision | Why | Alternatives rejected |
| --- | --- | --- | --- |
| 2026-10-15 | Cloudflare Pages + Worker + D1 | Free tier, one provider, same shape as FantasyWiki | A VPS with Postgres (cost, upkeep); Firebase |
| 2026-10-15 | Same-origin proxy through Pages Functions | First-party cookie, no CORS | Calling the Worker's own domain (third-party cookie, CORS) |
| 2026-10-15 | Google sign-in only, JWT in a cookie | No passwords to store; everyone has a Google account | Email and password; magic links (needs mail sending) |
| 2026-10-15 | Game rules and DTOs in a shared package | Phone and server can't disagree on a score | Validating only on the server (the offline scorekeeper would drift) |
| 2026-10-15 | Bayesian Bradley–Terry refitted on the whole history | Rates individuals from pairs, no volume bias, fair with few games ([ranking.md](ranking.md)) | Elo, Glicko-2, TrueSkill/OpenSkill |
| 2026-10-15 | Guests with claim codes | Seat a friend who hasn't signed in; they keep their history | Requiring everyone at the table to sign in first |
| 2026-10-15 | Offline-first PWA with an outbox and phone-generated match ids | Canteen wifi; a finished match must never be lost | Online-only scoring |
| 2026-10-15 | Account deletion anonymises the row | Others' history and ratings stay consistent | Hard delete (breaks matches); keeping data (privacy) |
| 2026-10-15 | Deleting a match by majority vote, admin override | The table decides; the admin handles fakes no vote would reach | Recorder deletes alone; admin only |
| 2026-11-01 | Compagnie: groups that form by playing, no league management ([design](design/compagnie.md)) | Separate friend groups without adding steps before a match | Classic leagues (create/browse pages, public/private, invite codes, choose before playing); groups inferred from the match graph (one shared player merges two groups) |
| 2026-11-01 | One rating per player per compagnia | Nothing played in one compagnia can move a rating in another | One global rating (a shared player carries changes across groups through the refit) |
| 2026-11-01 | No roles inside a compagnia: anyone renames, removal by majority vote or site admin | Same self-government as match deletion; no group gets stuck | Creator as owner (stuck when they leave; needs ownership transfer) |
| 2026-11-01 | Compagnie are unlisted, not private: anyone with the link sees leaderboard, matches and members | Same as before compagnie: a friend checks the ranking from the group chat without signing in | Members only, the link showing just the name (a forwarded link would leak nothing, but looking would need an account) |
| 2026-12-02 | Web Push with VAPID, encrypted with WebCrypto in the Worker ([design](design/lfg.md)) | Reaches a phone with the app closed, free, no third-party account | A push provider (OneSignal, FCM: account, SDK, a third party sees who gets what); bell only (needs the app open); the `web-push` package (needs Node crypto) |
| 2026-12-02 | Live state by polling, not WebSockets ([lfg](design/lfg.md), [ongoing matches](design/live-matches.md)) | Answers and scores change every few minutes; one kind of backend | Durable Objects with WebSockets |
| 2026-12-02 | A match in progress is reported best-effort by the scorekeeper's phone ([design](design/live-matches.md)) | Shows it live without making scoring depend on the network | Sending each hand through the outbox |
| 2026-12-17 | "Perché questi punti?": a summary worked out by the code (favourites, sets that cancel out, margins, the match bonus, the ± cap, the refit), behind one button: the Vecchio (Workers AI, gpt-oss-120b) only retells it in his voice, for signed-in players, not cached; when he's asleep (failing, out of the free allocation, or signed out) the summary is shown as is | The players want the real reasons, not a story: models asked to reason on the numbers (Mistral 24B, gpt-oss-120b) got who-won-what wrong on real matches; retelling a correct text under strict rules keeps the facts; Mistral Small was faithful but flat | The model reasoning on the raw numbers; bigger models (not on the Workers Free plan); caching in D1 |
| 2026-12-17 | Ratings: half-life 90 days (was 180), match bonus 1 set (was 0.5), prior τ 0.40 (was 0.35) | The group plays daily; a won 2–1 barely moved anyone; a slightly wider board without overturning the ranking they like. Simulated on the real data: ratings move by 8 points at most | 60 days (follows form too closely); τ 0.5–0.7 (newcomers swing far more) |
| 2026-12-17 | A match's "before" ratings are refitted without it, not read from the stored table | Same numbers normally; after a formula change the shift isn't charged to the first match recorded | A one-off recompute at deploy (needs an admin endpoint, and one forgotten call breaks it) |
| 2026-12-17 | A set's target can change mid-set, unless a team already passed the new one before the last hand | Players agree to lengthen or shorten at the table; the rule keeps the match valid for the server | Fixed target; allowing any target (the set would have ended earlier and `matchProblem` refuses it) |
| 2026-12-22 | Online matches on one Durable Object per table, with hibernating WebSockets ([design](design/online-matches.md)) | Real time, free, the same provider; the server deals, so no phone holds the others' cards | Peer to peer (one phone deals and hosts; a relay is still needed on some networks); polling (too slow for a card game); a hosted realtime service (another account) |
| 2026-12-22 | Online matches count in the ranking, badged in the history | Friends don't cheat; one ranking | Not rated; a separate leaderboard |

## 10. Risks and technical debt

| Risk / debt | Impact | Mitigation |
| --- | --- | --- |
| Full refit on every write grows with history | Slower writes, Worker CPU limits | 2000 sets / 25 players fit comfortably today; per-compagnia fits keep each refit small; cap or incremental fit if needed |
| Open sign-up allows fake matches | Polluted rankings | Majority-vote deletion, admin override; only people from the recorder's compagnie can be seated; members can be removed by vote |
| Anyone with a compagnia's link sees it and can join it | A forwarded link shows names and results to strangers; an unwanted member | Slugs can't be guessed; removal by majority vote, or the site admin; a removed player can't rejoin |
| D1 per-request statement limits | Large batch writes fail | Writes batched within the limit |
| Push fan-out on the free Worker (10 ms CPU, 50 outgoing requests per call) | A large compagnia's call doesn't reach everyone | Sends in batches of 3 (a push costs ~2 ms of CPU, measured), each in a separate call of the Worker to itself (`SELF` binding), never in the request that starts the search (9–18 ms on its own) |
| Old app versions in the outbox after an API change | Refused or misfiled matches | API stays backward compatible for submissions (e.g. a missing `groupId` defaults) |

## 11. Glossary

| Term | Meaning |
| --- | --- |
| **Maraffa** | The card game (also Beccaccino); also the bonus for holding the ace, 2 and 3 of the trump suit (+3). |
| **Mano / di mano** | The hand's lead; the player di mano calls trumps. "Fuori mano": the other team. |
| **Set** | A game to 31, 41 or 51 points. |
| **Match (partita)** | One sitting of four players, one or more sets. |
| **Compagnia** | A group of friends who play together; separate leaderboard, history and ratings. |
| **Guest (ospite)** | A player added by a friend, without an account yet. |
| **Claim code** | A one-time code that lets a signed-in player take over a guest's history. |
| **Outbox** | Finished matches stored on the phone until the server has them. |
| **Ricerca (search for players)** | *Cerca chi manca*: a call to the compagnia for the empty seats at a table. |
| **Partita online** | A match played in the app, each player on their own phone, instead of scored at a real table. Counts like any other; badged in the history. |
| **Chiamata (call)** | What the player leading a trick may say about the suit of the card they play. It must be true. |
| **Volo** | The call for "I have no more cards of this suit". |
| **Busso** | The call that usually means "I have a good card of this suit"; no strict rule. Not to be confused with *bussare al mazzo*. |
| **Fuori tutto** | Said with the trump call: "I have none of the ace, 2 and 3 of trumps". |
| **Bussare al mazzo** | Knocking on the deck instead of cutting it: the dealer then deals in any order and batch size. The lead doesn't change. |
| **Striscio** | The call for "I have exactly one more card of this suit". |
| **In pausa (paused)** | An online match someone had to leave: cards kept, resumed when all four are back. Never resumed, it isn't recorded. |
| **In corso** | A match being scored right now, as its scorekeeper's phone last reported it. |
| **VAPID** | The key pair that signs the server's pushes, so push services know who is sending. |
| **Refit** | Recomputing all ratings from the history. |

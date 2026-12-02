# Ongoing matches on the home page

**Status:** implemented

## Goals

- The home page shows the compagnia's matches being played right now: who
  is at the table, sets won, the current set's score, how long ago it last
  changed.
- Scoring stays offline-first: the scorekeeper never waits for, or fails
  because of, the network. Showing a match live is best-effort.

## Non-goals

- A hand-by-hand live view, live updates faster than a poll, or watching
  a match from its own page.
- Several phones scoring the same match.
- Showing a match whose compagnia doesn't exist yet (`newGroup`: it is
  created only when the match is sent).

## Today

A match lives only on the scorekeeper's phone (`stores/live.ts`) until it
ends; then the outbox sends it. The server knows nothing of a match in
progress, so this needs the phone to tell it.

## Design

### The phone reports, best-effort

The live store, after every change (start, hand, undo, next set, change
of who's di mano), sends a **snapshot** of the match, debounced by 2 s:

```
PUT /api/v1/live/:matchId
{ groupId, playedAt, seats: [4 player ids], setsWon: [a, b],
  current: { target, points: [a, b] } | null, hands }
```

- Fire and forget: no outbox, no retry queue, no error shown. Offline, the
  next change after the signal comes back sends the latest snapshot;
  nothing older is ever sent.
- Only the summary goes, computed on the phone with `shared/rules`; the
  server stores it as given. It is a display, not a record: the finished
  match still goes through `POST /matches` and its validation.
- Not sent when the match has no `groupId` (a new compagnia) or the player
  is signed out.

### The server keeps one row per match in progress

`live_matches (id, group_id, recorder_id, snapshot, started_at, updated_at)`,
keyed by the match's own id (generated on the phone, as today).

- `PUT` upserts. The caller must be a member of the compagnia, and the
  same `recorder_id` as the first snapshot.
- **Ends**: `POST /matches` with the same id deletes the row in the same
  batch; *Scartala* sends `DELETE /live/:id`.
- **Goes stale**: a row not updated for 15 minutes is not shown. A hand
  takes about five minutes, so after 15 the phone has lost its signal,
  discarded the match offline, or died. If it comes back, its next
  snapshot shows the match again with the current score. Rows older than
  a day are deleted lazily on the next `PUT`.

### Home page

`GET /api/v1/live?group=` (open to anyone with the compagnia, like the
leaderboard) lists the fresh rows with players resolved. Home shows them
above the leaderboard under **In corso**, one card each:

```
  ● In corso                              aggiornata 2 min fa
  Marco & Luca   1   ·   23 – 17 a 41   ·   0   Sara & Tom
```

The list refetches every 30 s while the home page is open and the tab
visible. With nothing in progress the section is absent. The scorekeeper's
own match shows too, and taps through to `/table`.

### Cost

One D1 write per hand at most (debounced), ~60 a match; well inside the
free tier's 100k writes a day. Reads: one small query per open home page
every 30 s.

## Interfaces

| Endpoint | |
| --- | --- |
| `PUT /live/:id` | session, compagnia member; upsert the snapshot |
| `DELETE /live/:id` | the recorder only |
| `GET /live?group=` | anyone; `LiveMatchDTO[]` |
| `POST /matches` | also deletes `live_matches` row `id` |

`LiveMatchDTO { id, groupId, seats: PlayerDTO[4], setsWon, current,
hands, startedAt, updatedAt, recorder: PlayerDTO }`.

## Code

| Where | What |
| --- | --- |
| `backend/src/services/live.ts` | Storing, listing, ending; who is at a table now (for the calls) |
| `backend/src/routes/live.ts` | HTTP, with the same seating rules as recording a match (`seatProblem`) |
| `frontend/src/stores/live.ts` | `toLiveReport()`: the snapshot, next to `toSubmission()` |
| `frontend/src/composables/liveReporter.ts` | Sends it, debounced; ends it when the match leaves the phone |
| `frontend/src/components/LiveMatchCard.vue` | The card on the home page |

## Alternatives

- **WebSockets through a Durable Object**: real-time, but a second kind of
  backend for a score that changes once a minute; polling every 30 s is
  enough at the table.
- **Sending each hand through the outbox**: makes an in-progress display
  as heavy as a finished record, and a hand would fail on a validation the
  final submission already does.
- **Sending all the hands** instead of a summary: lets the server
  recompute, but the snapshot is thrown away at the end anyway.

## Testing

- API: upsert, only by a member, only by the recorder; listing hides
  stale rows; `POST /matches` and `DELETE` remove the row; a non-member
  can read the list (as the leaderboard).
- Unit (frontend): the store sends after a hand, debounced; nothing sent
  for a `newGroup` match or signed out; a failed send doesn't touch the
  match.

## Decisions

- Stale after 15 minutes without a snapshot (settled at review).

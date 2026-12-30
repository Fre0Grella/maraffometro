# Partite online (online matches)

**Status:** implemented; Marco still has to try the teasing and the sounds

## Goals

- Four friends of a compagnia play a real Maraffa match, each on their own
  phone, for free.
- It feels like the table: the cut, the knock, the deal, the calls, the
  teasing.
- The result lands in the history and the ranking like any other match,
  badged **online**.

## Non-goals

- Matchmaking, bots, guests, substitutes, spectators.
- Voice (use a WhatsApp call), a turn timer, *chiamarsi fuori*, replays.
- Defending against determined cheats. Hidden cards simply never reach the
  other phones.

## How it's hosted

One **Durable Object** per table, in the existing Worker: a small named
server with memory and its own storage. Phones connect by WebSocket.

```mermaid
flowchart LR
  p[4 phones] -- WebSocket --> proxy[Pages proxy] --> w[Worker: session, membership]
  w --> t[Table: Durable Object]
  t -- finished match --> d[(D1: matches, ratings)]
  t -- "tocca a te" --> push[Web Push]
```

- Free plan: 100,000 requests and 100,000 written rows a day; over that,
  operations fail, nothing is billed. With one row written per move, that is
  about 65 long matches a day (estimate, from 62 messages per hand measured).
- It uses the WebSocket Hibernation API, so a table where everyone is
  thinking costs nothing.
- A WebSocket passes through the Pages service binding in the local runtime.
  **To confirm at the first deploy.** If it doesn't there, the phone connects to the
  Worker directly with a short-lived token.

## A match, from start to end

```mermaid
stateDiagram-v2
  [*] --> Lobby: open a table, share the link
  Lobby --> Cut: 4 seated, pairs and target chosen
  Cut --> Deal: cut or knock
  Deal --> Trumps
  Trumps --> Play: 10 tricks
  Play --> Count
  Count --> Cut: next hand
  Count --> SetOver: target reached
  SetOver --> Cut: all four want another
  SetOver --> Recorded: otherwise
  Recorded --> [*]
```

A pause can happen in any state and goes back to it.

### Lobby

- The opener's current compagnia, or a search for players
  ([lfg](lfg.md)), which seats its four. Signed-in members only: whoever opens the
  link without being one signs in and joins first.
- The opener arranges the pairs and picks 31, 41 or 51.
- While nobody else is seated, *Gioca online* takes the opener back to the
  same table instead of opening another. Left alone, it's deleted after an
  hour or two.
- Chat is open from the moment the table exists.

### Cut and deal

- The dealer is the last player di mano; for the first hand, random. The
  player on the dealer's left cuts. The shuffle is fully random.
- **Cut:** drag along the deck and lift it where you like; everyone sees it
  move.
- **Knock (bussare al mazzo):** no cut. The dealer picks the direction, who
  gets the first batch, and the batch sizes, adding up to 10. Presets: 5-5,
  1-2-3-4 clockwise, all 10; or custom.
- After a cut: 5-5, counterclockwise, starting from the player di mano.
- The dealer swipes to throw each batch; your cards show as they land.
- The way of dealing never changes who leads. First hand of a match, and of
  a deciding set: whoever has the 4 of denari.

### Trumps and calls

The player di mano names trumps; everyone, partner included, already sees
their own cards. Whoever leads a trick may add a call:

| Call | Allowed when |
| --- | --- |
| **Volo** | no cards of that suit left after this one |
| **Striscio** | exactly one left after this one |
| **Busso** | always, except with volo; can go with striscio |
| **Fuori tutto** | first trick, player di mano, no ace, 2 or 3 of trumps; goes with any other |
| **Maraffa!** | first trick, player di mano, holding ace, 2 and 3 of trumps and leading the ace: +3. Not declared, not scored |

Only the calls that would be true are offered. Everyone sees and hears it: the card
slides, flies, or lands with a knock.

### Playing a card

- Portrait: you at the bottom, partner opposite, the next player on your
  right.
- Press the fan and it opens; keep holding and slide, and the card under
  your finger comes out a little; release to choose it. Then pick a call or
  just *Gioca*. A tap on a card, or the keyboard, does the same.
- Or throw it: pull the card up and let go. A maraffa not declared yet
  stops it once, so the +3 isn't lost.
- The card taking the trick so far stands out, and so does whoever's turn
  it is.
- Cards that don't follow suit are greyed out.
- Sort by suit, ascending or descending; remembered on the phone. No
  dragging cards around.
- The winner swipes the trick into a face-down pile. Points stay hidden
  until the count at the end of the hand.
- *Vedi l'ultima*: you look at the last trick, only that one, and nobody
  else sees it.

### Slow, gone, or leaving

| What happens | What the table does |
| --- | --- |
| It's your turn and you're thinking | "sta pensando…" |
| After 20 s | the others can knock to wake you; a push if your app is closed and notifications are on |
| Phone locked, signal lost | "sta tornando…"; you come back to the same cards |
| You leave the page or close the app | *Riconnettiti*, on every page of the app, takes you back, unless nobody else is seated; only on the phone you sat down with |
| Someone taps *Devo andare*, or is gone 3 minutes and someone taps *Pausa* | the match is **paused**, cards as they were |
| All four are back and tap *Riprendi* | it goes on |
| Never resumed | deleted after 7 days: not recorded, no rating, finished sets included |
| All four agree to end it | recorded as today: finished sets count |

### Teasing

- **Chat:** free text while no hand is being played, pauses included; the last
  50 lines, deleted with the table.
- **Phrases**, any time, from the bubble next to your name: *Te sbrighi*, *Beccami*, *'Ste carte fanno pietà*,
  *Che culo!*, *Ma dormi?*, *Bella!* Some come with one of the Vecchio's
  existing drawings. The list is one constant, easy to change.
- **Throwables**, at a player you tap: tomato, brick, bucket of water.
- No emoji. Three seconds between one and the next, kept by the table.
- Sounds, with a mute switch, made by the phone itself (`sounds.ts`): no files; vibration where the browser has it (iPhones
  don't).

## Cards

40 images and a back, one file per card, so the deck can be swapped.

- **Piacentine**, all 40, cut from one scan on Wikimedia Commons:
  [Carte piacentine al completo](https://commons.wikimedia.org/wiki/File:Carte_piacentine_al_completo.jpg)
  (Florixc, 2009, marked public domain; about 300 px per card). Each card is
  straightened, trimmed and given corner numbers. The scan has no back: we
  draw our own.
- The public-domain mark is the uploader's, on a scan of a commercial deck
  with the maker's name blanked out. Nobody can promise the maker has no
  claim on the drawing; if one ever comes, we swap the files.
- Rejected: the CC0 woodcut deck
  [on Commons](https://commons.wikimedia.org/wiki/Category:Romagna_deck) (the
  safest rights, but from Viterbo and two kings short: the fallback); the
  Romagnole deck in `diegoami/Tressette` (its author calls the rights a grey
  area, and it is tiny); photos of a deck (same maker's rights, more work).

## Interfaces

| Endpoint | |
| --- | --- |
| `POST /api/v1/online` | `{ groupId }` → `{ id }`; members only |
| `GET /api/v1/online/:id` | the table's compagnia, whether you belong to it, whether others are seated, whether it's over |
| `GET /api/v1/online/:id/socket` | the WebSocket; needs the session, membership and our own `Origin` |

Page: `/online/:id` (`/table` is the scorekeeper).

The phone sends **actions** (`sit`, `start`, `cut`, `knock`, `trump`,
`play` with calls, `pause`… the full list is `ToTable` in
`shared/src/table.ts`), checked with zod and against the rules. The
table answers each player with their whole **view**: their cards, how many
the others hold, the trick, the score. Never deltas, so reconnecting is the
same as any other update. The deck's position while cutting is only relayed,
never stored; so are phrases and throws.

## Data

- The table's state, chat included: one row in the object's own storage,
  rewritten at every move or line. An alarm deletes it (an hour after the end or an unstarted lobby, 7
  days after a pause).
- `matches.online` and `lfg_searches.online` (0 by default).
  Both only add a column; existing rows don't change.
- Recorded with the existing `insertMatch`, with the table's id as match id,
  so a retry is recognised; `recorded_by` is the opener.
- Hand by hand it also updates `live_matches`, so the home page shows it and
  its players aren't called by searches.

## Code

| Where | What |
| --- | --- |
| `shared/src/cards.ts` | The deck as pure functions: legal cards, true calls, who takes the trick, the points |
| `shared/src/table.ts` | The table as one pure function, `act`, and what each player may see of it, `viewOf`. Produces the `Hand` that `rules.ts` already scores |
| `backend/src/online/table.ts` | The Durable Object: sockets, state, pauses, recording |
| `backend/src/routes/online.ts` | Opening a table, letting a socket in |
| `frontend/src/views/OnlineView.vue`, `frontend/src/online/` | The table screen and its socket |
| `frontend/public/carte/` | The deck |

## Building it

1. **A full match.** The proxy test, then everything from the lobby to the
   ranking, pauses and calls included, with the final cards.
   **Stop: Marco plays a real match with three friends.**
2. **The feeling.** Animations and sounds, chat, phrases, throwables, and
   the *Online* switch in *Cerca chi manca* (it replaces *Dove siete?* and
   opens the table when full).
   **Stop: Marco tries it before the merge.**

## Testing

- Unit: following suit, who takes a trick, points always adding up to 11,
  every call's condition, every way of dealing giving 10 cards each.
- Table: four fake players play a whole match; no view ever holds another
  player's cards; dropping and coming back; pause, resume, expiry; recorded
  once, however many retries.
- By hand: four browsers with *Accesso demo*, then real phones.

## Alternatives

- **Peer to peer:** one phone would shuffle and know every hand, the match
  dies if it locks, and some mobile networks need a paid or limited relay.
- **Polling the Worker, like LFG:** too slow for a card game and more
  requests.
- **A hosted realtime service** (Ably, Pusher, Firebase): another account,
  and the rules would still need a server.

## Open questions

- Kept for 7 days when paused: enough?
- The final list of phrases.

# Leaderboard: hiding provisional players

**Status:** implemented

## Goals

- A player whose position is definitive sees, by default, a leaderboard of
  definitive positions only, ranked among themselves: with five players and
  the 3rd and 4th provisional, the 5th shows as 3rd.
- One tap switches between *Definitivi* and *Tutti*, on any device, for
  anyone, signed in or not.
- A provisional player still finds themselves: their default is *Tutti*.

## Non-goals

- Changing the rating, the provisional threshold (8 sets) or the podium
  rule (no podium colours for a provisional position, as today).
- A filter on the server: the board is small and already fully loaded.

## Design

The toggle is a two-option control above the board:
`Definitivi · Tutti`, with the count hidden next to the first
(`Definitivi · Tutti (2 provvisori)`).

**Default, when the device has no choice stored:**

| Viewer | Default |
| --- | --- |
| Signed out, or not on this board | Definitivi |
| On the board, definitive | Definitivi |
| On the board, provisional | Tutti |

**The choice is remembered** on the device (`localStorage`) once the
player taps the control, for every compagnia. A provisional player who
picks *Definitivi* keeps it after reaching 8 sets.

**When nobody or everybody is provisional** the control is not shown and
the board is the full list, as today (a new compagnia would otherwise show
an empty board).

**Ranks under *Definitivi*.** Provisional entries are dropped and the rest
renumbered 1, 2, 3, … in rating order. Podium colours go to the new top 3.
The legend about the dashed outline is hidden, since no dashed rank is on
screen.

**Player page.** It shows one position, which has to agree with the
board's default. A definitive player's page shows the rank among
definitive players (`3° tra i definitivi`); a provisional player's page is
unchanged (`Posizione provvisoria 4°`, counted among everyone).

## Interfaces

`LeaderboardEntryDTO` gains `definitiveRank: number | null` (the position
among non-provisional entries; null when provisional). The client could
count it itself, but the player page needs it without loading the board.
`PlayerStatsDTO.leaderboard` gains the same field. Additive, so older apps
are unaffected.

## Code

`frontend/src/leaderboard/view.ts` holds the rules (pure, unit-tested);
`useBoardView.ts` stores the choice; `HomeView.vue` shows the switch.

## Alternatives

- **Filtering on the server** (`?definitive=1`): a second request and a
  second cache entry for a list the app already has.
- **Hiding provisional players with no toggle**: a newcomer would never
  see where they stand.
- **Keeping the global rank under the filter** (1, 2, 5): the gap is what
  the request wants gone.

## Testing

- API: `definitiveRank` on a five-player board with the 3rd and 4th
  provisional (expect 1, 2, null, null, 3), and on the player stats.
- Unit (frontend): the default for each row of the table, the stored
  choice winning over the default, the control hidden when all or none are
  provisional.

## Open questions

None.

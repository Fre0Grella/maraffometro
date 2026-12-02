# Compagnie (friend groups)

**Status:** implemented

## Goals

- Several friend groups use the same app without seeing or affecting each
  other: their leaderboards, match lists, player pickers and ratings stay
  separate.
- Keep today's flow: open the app, sign in (or just look), and play. No
  "create / browse / join a league" step before recording a match.
- A player can belong to several compagnie (the lunch group and the
  volleyball team) and move between them without effort.
- Someone in a single compagnia barely meets the concept: no switcher, no
  selectors; only the chip on New Match and a line in the profile.

## Non-goals

- Public compagnie, a browse or search page, a directory of groups.
- Cross-compagnia rankings ("best player overall").
- Owners, admins, roles or permissions inside a compagnia.
- Leaving a compagnia, merging two.
- Seasons, competitions or tournaments.

## Concepts

- **Compagnia**: a group of people who play together. It has a name and an
  unlisted slug (`pallavolo-k3f9`: the first name plus a random suffix, kept
  when renamed so shared links keep working).
- **Membership**: a player belongs to a compagnia by being seated in one of
  its matches, or by tapping *Unisciti* on its page. Being seated is the
  usual way. A guest belongs to none until their first match.
- **Who sees what**: a compagnia is unlisted, not private. Anyone with its
  link sees its leaderboard, matches, members and player stats, signed in or
  not, as everything was readable before compagnie. Playing in it, renaming
  it and voting take being a member. A player page's *Tutte* covers only the
  compagnie the viewer shares with the player, so one link doesn't show
  where else someone plays.
- **Current compagnia** (for viewing): the one the Classifica and Partite
  pages show. Stored on the device; set by the switcher, by joining, and by
  opening any of its matches, and (signed out, or not a member) by opening
  its link. Until set, the one of the player's latest match; with none of
  their own, the last one whose link was opened on the device.
- **Match compagnia**: the compagnia a match is recorded in, chosen on New
  Match (see below). Independent of the one being viewed.

## Design

### Which compagnia a new match goes in

New Match shows a chip, `Compagnia Università ▾`. Its value follows the
people seated, until the player picks one by hand
(`suggestGroup` in `shared/src/groups.ts`):

1. Count, for every compagnia the recorder belongs to, how many of the
   seated players are its members (the recorder included; a new guest
   belongs to none).
2. The compagnia with the most seated members wins.
3. On a tie, the one where the recorder most recently played a match
   wins; if neither has matches, the newer compagnia.
4. With nobody seated yet, the compagnia of the recorder's last match.

Examples (Marco and Luca are in both Università and Pallavolo):

| Seated | Università | Pallavolo | Chip |
| --- | --- | --- | --- |
| Marco, Luca, 2 university friends | 4 | 2 | Università |
| Marco, Luca, 2 volleyball players | 2 | 4 | Pallavolo |
| Marco, Luca, 2 brand-new guests | 2 | 2 | the more recent one |

The third row is the day Pallavolo starts: Marco opens the chip once and
types "Pallavolo" under *Nuova compagnia*. The compagnia is created with
the match (`newGroup` in the submission), so this works offline too. After
that the two guests are Pallavolo members and the second row applies.

A player with no compagnia yet sees `Nuova compagnia: Compagnia di Marco`;
their first match creates it under that name.

Once the player picks from the chip, it stops following the seats for that
match.

The rule runs on the phone: the cached player list carries, for each
player, the compagnie they share with the viewer.

### Player picker

The picker lists everyone in the recorder's compagnie, plus guests the
recorder created who haven't played yet: members of the chip's compagnia
first, then "Dalle altre compagnie". When the match is recorded, every
seated player becomes a member of its compagnia. The server refuses
anyone else (`seat_forbidden`) and anyone removed from that compagnia
(`player_removed`).

Guests are not put in a compagnia when created: on the day Pallavolo
starts, the chip may still say Università while Marco adds Sara and Tom,
and they would end up in the wrong one.

### Joining

- **Seated by a member**: the usual way, see above.
- **Guest claim**: unchanged. A claimed guest's memberships move to the
  claiming account along with their history (`mergeGuestInto`), and the
  ratings of those compagnie are refitted.
- **Link**: `/c/:slug` opens the compagnia page, with *Vedi la classifica*
  for anyone. Signed out, it becomes the compagnia the device shows, and
  *Accedi ed entra* signs in and comes back to the page. Signed in,
  *Unisciti*.

### Switching

When the player belongs to two or more compagnie, the header shows the
current one's name in place of "Maraffometro", as a switcher listing each
compagnia with its head count, the player's rating there, and a link to its
page.

The current compagnia applies to every page, so they never show two
different compagnie side by side. Opening a match makes its compagnia the
current one, so sending a match lands on the leaderboard it changed.

### Leaderboard and player pages with several compagnie

- Each compagnia has its own leaderboard; a player in two appears in both,
  with a different rating in each. Removed members and deleted accounts are
  left off.
- A player page opens on the current compagnia. When the viewer shares
  several compagnie with that player, a selector switches between them,
  plus *Tutte*: combined stats over the compagnie they share, no rating.
  The server falls back to the only shared compagnia, or to *Tutte*, when
  asked for one they don't share, and says which scope it used.
- The profile lists the player's compagnie with their rating in each and a
  link to each page.

Rejected: tabs on top of the leaderboard. A second control that would only
cover one tab, while the header switcher covers all of them.

### Compagnia page (`/c/:slug`)

For anyone: name, head count, members, *Vedi la classifica*; *Unisciti*
for non-members. For members: the invite link (share sheet, or copied),
*Rinomina*, open removal votes, *Rimuovi…* on each member. A site admin
also removes outright.

### Renaming

Any member renames. Every other registered member gets a notification
(`group_renamed`).

### Removing a member

Same process as deleting a match: a member proposes it; the electorate is
the compagnia's registered members at that moment, the target excluded; a
strict majority (`majority()` in `services/deletions.ts`) removes, and
enough *no* votes reject it. Voters are told the outcome; the removed
player, if registered, is told too. The site admin (`ADMIN_EMAILS`) removes
directly, closing any vote under way.

A removed player:
- loses the compagnia from the switcher and the picker, is left off its
  leaderboard, and can't be seated in it;
- can't rejoin through the link (`removed_at` on the membership row);
- keeps their past matches there: they stay in the history and count in
  the compagnia's ratings, as matches with a deleted account do.

### Ratings and stats

One rating per player per compagnia. Recording or voiding a match refits
only its compagnia's matches, so nothing played elsewhere can move a
rating.

## Data

Migration `backend/migrations/0004_compagnie.sql`:

- `groups (id, slug, name, created_by, created_at)`
- `group_members (group_id, player_id, joined_at, removed_at)`
- `matches.group_id`
- `ratings` rebuilt with primary key `(group_id, player_id)`
- `removal_proposals` and `removal_votes`, mirroring the deletion ones
- `notifications` rebuilt with `group_id`, `target_id` and the types
  `group_renamed`, `removal_proposed`, `member_removed`, `removal_rejected`

**Existing data**: the migration creates one compagnia, **Poli**, makes
every player a member, puts every match in it and keeps ratings under it.
On an empty database it creates nothing.

## Interfaces

| Endpoint | Change |
| --- | --- |
| `GET /leaderboard?group=`, `GET /matches?group=` | open to anyone; without `group` (an app from before compagnie), the caller's most recent compagnia |
| `GET /matches/:id` | open to anyone; `MatchDetailDTO.group` |
| `GET /players/:id/stats?group=<id\|all>` | one of the player's compagnie, for anyone; `all` over those the caller shares with them; `scope` and `groups` in the answer |
| `GET /players` | needs a session; `PickablePlayerDTO` with `groupIds` |
| `POST /matches` | `groupId` or `newGroup`; neither (an outbox from before the update): the recorder's most recent compagnia, or a new one named after them. Answers with `groupId` |
| `GET /me` | `MeDTO.groups: MyGroupDTO[]` (head count, `lastPlayedAt`, rating) |
| `POST /groups` | create; the creator becomes a member |
| `GET /groups/:slug` | `GroupDetailDTO`, for anyone; `removals` only for members and admins |
| `POST /groups/:slug/join`, `PUT /groups/:slug` | join (`removed_from_group` if removed); rename |
| `POST /groups/:slug/removals`, `.../removals/:id/vote` | removal vote |
| `POST /groups/:slug/members/:playerId/remove` | site admin only |

## Alternatives

- **Classic leagues**: see the decision log.
- **Groups inferred from the match graph** (everyone connected to you
  through matches, nothing stored): one player in two groups merges them,
  and a visitor who isn't signed in has no "you" to start from.
- **The match always goes into the recorder's current compagnia**: puts the
  first volleyball match into Università.
- **One global rating**, **creator as owner**: see the decision log.
- **Compagnia data for members only**, the link showing outsiders just the
  name: see the decision log.
- **Creating the compagnia with `POST /groups` before the match**: needs a
  connection at the table; creating it with the match doesn't.
- **Generalising `deletion_proposals`** to cover removals (nullable
  `match_id`, a `kind` column): less code, but the constraints and the
  electorate differ. Sharing `majority()` and keeping separate tables is
  clearer.

## Testing

- Unit (`shared/src/groups.test.ts`): the chip rule, the three example
  rows, nobody seated, compagnie never played in.
- API (`backend/test/api.test.ts`): a first match creates a compagnia,
  `newGroup` creates one once even when resubmitted; the link opens it to
  anyone, signed in or not, while seating and renaming take membership; an
  old app's leaderboard gets the most recent compagnia; a Pallavolo match leaves the Poli leaderboard
  identical; seating strangers and others' guests is refused; the old-app
  default; renaming notifies; removal passes, fails, blocks rejoining and
  seating, leaves the history; admin removal; guest claim moves
  memberships; the migration puts existing data in Poli.
- The migration was also applied to a local D1 with existing data, and the
  main flows were run against the local Worker.
- Not covered by automated tests: the Vue screens (switcher, chip, picker
  sections, compagnia page).

## Decisions

System-level decisions are in the decision log of
[architecture.md](../architecture.md#9-decision-log): compagnie instead of
leagues, one rating per compagnia, no roles inside a compagnia, compagnie
readable by anyone with the link.

Settled here: the migration's compagnia is called Poli; a removed player's
past matches keep counting in that compagnia's ratings; guests join a
compagnia with their first match, not when created.

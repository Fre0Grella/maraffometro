-- Compagnie: groups of friends who play together, each with its own
-- leaderboard, history and ratings. See docs/design/compagnie.md.

CREATE TABLE groups (
  id TEXT PRIMARY KEY,
  -- In the invite link. Name plus a random suffix; kept when renamed, so
  -- links already shared keep working.
  slug TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  created_by TEXT REFERENCES players(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

-- Joined by being seated in one of its matches or through the link. A removed
-- member keeps the row, with removed_at set, so the link can't bring them back.
CREATE TABLE group_members (
  group_id TEXT NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
  player_id TEXT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  joined_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  removed_at TEXT,
  PRIMARY KEY (group_id, player_id)
);
CREATE INDEX group_members_player ON group_members (player_id);

ALTER TABLE matches ADD COLUMN group_id TEXT REFERENCES groups(id);
CREATE INDEX matches_group ON matches (group_id, played_at);

-- Removing a member is a vote of the compagnia's registered members, like
-- deleting a match.
CREATE TABLE removal_proposals (
  id TEXT PRIMARY KEY,
  group_id TEXT NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
  target_id TEXT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  proposed_by TEXT NOT NULL REFERENCES players(id),
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'approved', 'rejected')),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  resolved_at TEXT
);
CREATE UNIQUE INDEX removal_proposals_one_open ON removal_proposals (group_id, target_id) WHERE status = 'open';

CREATE TABLE removal_votes (
  proposal_id TEXT NOT NULL REFERENCES removal_proposals(id) ON DELETE CASCADE,
  player_id TEXT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  vote TEXT CHECK (vote IN ('yes', 'no')),
  voted_at TEXT,
  PRIMARY KEY (proposal_id, player_id)
);

-- One rating per player per compagnia.
CREATE TABLE ratings_by_group (
  group_id TEXT NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
  player_id TEXT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  theta REAL NOT NULL,
  rating REAL NOT NULL,
  uncertainty REAL NOT NULL,
  sets_rated INTEGER NOT NULL,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (group_id, player_id)
);

-- The bell learns about compagnie: new types, and what they point at.
CREATE TABLE notifications_v2 (
  id TEXT PRIMARY KEY,
  player_id TEXT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  type TEXT NOT NULL CHECK (type IN (
    'deletion_proposed', 'match_deleted', 'deletion_rejected',
    'group_renamed', 'removal_proposed', 'member_removed', 'removal_rejected'
  )),
  match_id TEXT REFERENCES matches(id) ON DELETE CASCADE,
  group_id TEXT REFERENCES groups(id) ON DELETE CASCADE,
  target_id TEXT REFERENCES players(id) ON DELETE SET NULL,
  actor_id TEXT REFERENCES players(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  read_at TEXT
);

-- Everything played so far goes in one compagnia, Poli, with everyone in it.
-- Skipped on an empty database (a fresh local one, the tests).
INSERT INTO groups (id, slug, name)
SELECT lower(hex(randomblob(16))), 'poli-' || lower(hex(randomblob(2))), 'Poli'
 WHERE EXISTS (SELECT 1 FROM players);

INSERT INTO group_members (group_id, player_id, joined_at)
SELECT g.id, p.id, p.created_at FROM players p, groups g;

UPDATE matches SET group_id = (SELECT id FROM groups);

INSERT INTO ratings_by_group (group_id, player_id, theta, rating, uncertainty, sets_rated, updated_at)
SELECT g.id, r.player_id, r.theta, r.rating, r.uncertainty, r.sets_rated, r.updated_at FROM ratings r, groups g;

INSERT INTO notifications_v2 (id, player_id, type, match_id, actor_id, created_at, read_at)
SELECT id, player_id, type, match_id, actor_id, created_at, read_at FROM notifications;

DROP TABLE ratings;
ALTER TABLE ratings_by_group RENAME TO ratings;
DROP TABLE notifications;
ALTER TABLE notifications_v2 RENAME TO notifications;
CREATE INDEX notifications_player ON notifications (player_id, created_at);

-- Matches in progress, searches for players, and Web Push.
-- See docs/design/live-matches.md and docs/design/lfg.md.

-- A match being scored right now, as its scorekeeper's phone last reported
-- it. Keyed by the match's own id (generated on the phone); deleted when the
-- match is recorded or discarded, ignored once stale.
CREATE TABLE live_matches (
  id TEXT PRIMARY KEY,
  group_id TEXT NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
  recorder_id TEXT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  -- The four player ids by seat, for "who is playing right now".
  seats TEXT NOT NULL,
  -- JSON: setsWon, current set, hands. Display only, never validated.
  snapshot TEXT NOT NULL,
  started_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX live_matches_group ON live_matches (group_id, updated_at);

-- One browser's push subscription. A player may have several (phone, laptop).
CREATE TABLE push_subscriptions (
  endpoint TEXT PRIMARY KEY,
  player_id TEXT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  p256dh TEXT NOT NULL,
  auth TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX push_subscriptions_player ON push_subscriptions (player_id);

-- Calls from this compagnia: the player's choice, on every device.
ALTER TABLE group_members ADD COLUMN lfg_push INTEGER NOT NULL DEFAULT 1;

CREATE TABLE lfg_searches (
  id TEXT PRIMARY KEY,
  group_id TEXT NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
  searcher_id TEXT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  place TEXT,
  -- "expired" is not stored: open and past expires_at.
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'full', 'stopped')),
  -- How many were called when it started.
  called INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  closed_at TEXT
);
CREATE INDEX lfg_searches_group ON lfg_searches (group_id, status, expires_at);
CREATE INDEX lfg_searches_searcher ON lfg_searches (searcher_id, status);

-- Who is at the table: those present at the start (taken_at NULL, guests
-- included) and those the searcher took from the answers.
CREATE TABLE lfg_seats (
  search_id TEXT NOT NULL REFERENCES lfg_searches(id) ON DELETE CASCADE,
  player_id TEXT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  position INTEGER NOT NULL,
  taken_at TEXT,
  PRIMARY KEY (search_id, player_id)
);

-- One answer per person, editable while the search is open.
CREATE TABLE lfg_replies (
  search_id TEXT NOT NULL REFERENCES lfg_searches(id) ON DELETE CASCADE,
  player_id TEXT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  answer TEXT CHECK (answer IN ('yes', 'later', 'no')),
  eta_minutes INTEGER,
  comment TEXT,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (search_id, player_id)
);

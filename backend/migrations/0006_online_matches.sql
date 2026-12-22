-- Matches played in the app instead of scored at a real table.
-- Additive: existing rows keep 0.
ALTER TABLE matches ADD COLUMN online INTEGER NOT NULL DEFAULT 0 CHECK (online IN (0, 1));

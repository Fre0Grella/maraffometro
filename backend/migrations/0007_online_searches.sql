-- Searches for players for an online match: the table opens by itself once full.
-- Additive: existing rows keep 0.
ALTER TABLE lfg_searches ADD COLUMN online INTEGER NOT NULL DEFAULT 0 CHECK (online IN (0, 1));

-- A reset generation contains no preferences or listening data. Keep it after
-- the taste row is erased so an older browser request cannot reinstate consent.
ALTER TABLE user ADD COLUMN resonance_generation INTEGER NOT NULL DEFAULT 0;

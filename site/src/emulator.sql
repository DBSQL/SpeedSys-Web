-- For a database from before 2026-12-30: the columns for emulators. Run it once, before the
-- new Worker is deployed; the old one works with them too. A second time it only gives an error.
ALTER TABLE results ADD COLUMN said INTEGER NOT NULL DEFAULT 0;
ALTER TABLE results ADD COLUMN ruling INTEGER;
ALTER TABLE facts ADD COLUMN emulator TEXT;

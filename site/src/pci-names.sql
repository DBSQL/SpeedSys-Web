-- For a database from before the names of PCI video cards, and some more indexes.
-- Run it once, before the new Worker is deployed; the old one works with it too. A second time it only gives an error.
ALTER TABLE facts ADD COLUMN video_id TEXT;
CREATE TABLE IF NOT EXISTS pci_names (id TEXT PRIMARY KEY, name TEXT, source TEXT, created INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS facts_version ON facts (version);
CREATE INDEX IF NOT EXISTS facts_video_id ON facts (video_id);
CREATE INDEX IF NOT EXISTS links_part ON links (part);
CREATE INDEX IF NOT EXISTS sessions_expires ON sessions (expires);
CREATE INDEX IF NOT EXISTS accounts_created ON accounts (created);
-- The new Worker finds the results to read again by their version, so that every result needs a line
INSERT OR IGNORE INTO facts (id, version) SELECT id, 0 FROM results;

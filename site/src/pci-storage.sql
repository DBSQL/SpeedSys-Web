-- For a database from before the names of PCI disk controllers.
-- Run it once, before the new Worker is deployed; the old one works with it too. A second time it only gives an error.
ALTER TABLE facts ADD COLUMN storage_id TEXT;
CREATE TABLE IF NOT EXISTS pci_storage (id TEXT PRIMARY KEY, name TEXT, source TEXT, created INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS facts_storage_id ON facts (storage_id);

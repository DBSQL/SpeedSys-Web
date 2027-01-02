-- For a database from before a processor's clock could be corrected.
-- Run it once, before the new Worker is deployed; the old one works with it too. A second time it only gives an error.
ALTER TABLE results ADD COLUMN mhz INTEGER;

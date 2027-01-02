-- For a database from before the search showed a bus clock and how the drive was read.
-- Run it once, before the new Worker is deployed; the old one works with it too. A second time it only gives an error.
ALTER TABLE facts ADD COLUMN bus TEXT;
ALTER TABLE facts ADD COLUMN transfer TEXT;

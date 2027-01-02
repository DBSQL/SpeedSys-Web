-- For a database from before the search showed the front side bus.
-- Run it once, before the new Worker is deployed; the old one works with it too. A second time it only gives an error.
ALTER TABLE facts ADD COLUMN fsb TEXT;

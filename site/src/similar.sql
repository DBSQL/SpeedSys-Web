-- For a database from before the comparison with similar machines: what tells which ones are similar.
-- Run it once, before the new Worker is deployed; the old one works with them too. A second time it only gives an error.
ALTER TABLE facts ADD COLUMN cpu_class INTEGER;
ALTER TABLE facts ADD COLUMN cpu_mhz REAL;
ALTER TABLE facts ADD COLUMN disk_flash INTEGER;
ALTER TABLE facts ADD COLUMN disk_mb REAL;

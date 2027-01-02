-- For a database from before the search with VGA.
-- Run it once, before the new Worker is deployed; the old one works with it too. A second time it only gives an error.
ALTER TABLE facts ADD COLUMN vga_kb REAL;
ALTER TABLE facts ADD COLUMN vga_13h REAL;
ALTER TABLE facts ADD COLUMN vga_x REAL;
ALTER TABLE facts ADD COLUMN vga_101h REAL;
ALTER TABLE facts ADD COLUMN vga_vesa REAL;

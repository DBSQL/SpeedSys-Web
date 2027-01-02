-- For a database from before 2027-01-02: the links to The Retro Web. Run it once, before the
-- new version goes online:  npx wrangler d1 execute speedsys --remote --file src/links.sql
CREATE TABLE IF NOT EXISTS links (
  id      TEXT NOT NULL,              -- results.id
  part    TEXT NOT NULL,              -- board, chipset, storage, drive or video
  path    TEXT NOT NULL,              -- after https://theretroweb.com; /integrated for one on the mainboard; '' if the owner said no to a suggestion
  name    TEXT NOT NULL,              -- the name in the path in capitals, to search for it, or ''
  created INTEGER NOT NULL,
  PRIMARY KEY (id, part)
);

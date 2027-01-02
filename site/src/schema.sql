-- Only the code is kept, or for a text report without one the lines that clean() in
-- public/report.js leaves. Everything else can be read from it again.
-- cpu and drive are there for the lists.
CREATE TABLE IF NOT EXISTS results (
  id      TEXT PRIMARY KEY,           -- from the SHA-256 of the code, so the same code is the same result
  code    TEXT NOT NULL,
  created INTEGER NOT NULL,           -- ms since 1970, UTC
  source  TEXT NOT NULL,              -- 'dos' (W key), 'web' (Submit button) or 'report' (the same, for a text report without a code)
  sends   INTEGER NOT NULL DEFAULT 1, -- how often it was sent
  hidden  INTEGER NOT NULL DEFAULT 0, -- 1: by the admin page, 2: its owner deleted it
  cpu     TEXT NOT NULL,
  drive   TEXT NOT NULL,
  name    TEXT,                       -- who sent it, as typed; NULL until somebody says so
  name_key TEXT,                      -- the same in small letters, to find it
  claim   TEXT,                       -- a name sent over plain HTTP: private until its owner logs in and claims the result
  claim_key TEXT,                     -- the same in small letters
  owner   TEXT,                       -- accounts.id; NULL when nobody with a login claimed it
  ip      TEXT,                       -- of the first sender; these two are only for the admin page
  browser TEXT,                       -- the User-Agent line; SPEEDSYS/4.80 for the W key
  said    INTEGER NOT NULL DEFAULT 0, -- 1: the sender or owner says it ran in an emulator
  mhz     INTEGER,                    -- the processor's clock where SPEEDSYS got it wrong, set by hand; NULL: as in the code
  ruling  INTEGER                     -- the admin page's word: 1 emulated, 0 not marked, NULL as found and said
);

-- People who logged in. No e-mail address, no real name.
CREATE TABLE IF NOT EXISTS accounts (
  id       TEXT PRIMARY KEY,
  login    TEXT NOT NULL UNIQUE,      -- 'google:', 'github:', 'microsoft:' or 'apple:' and their number for the account;
                                      -- 'name:' and name_key for one with a password
  created  INTEGER NOT NULL,
  name     TEXT,                      -- the public name, chosen once
  name_key TEXT UNIQUE
);
-- Never the password itself: see keyOf() in public/name.js
CREATE TABLE IF NOT EXISTS passwords (
  account  TEXT PRIMARY KEY,          -- accounts.id
  salt     TEXT NOT NULL,
  hash     TEXT NOT NULL,             -- SHA-256 of the salt and what the browser made of the password
  recovery TEXT NOT NULL              -- SHA-256 of the recovery code, which gets a new password once
);
CREATE TABLE IF NOT EXISTS sessions (
  token   TEXT PRIMARY KEY,           -- SHA-256 of the cookie, so that a copy of the database lets nobody in
  account TEXT NOT NULL,
  expires INTEGER NOT NULL
);
-- What is in each result, to search and compare. All of it comes from results.code, see src/search.js;
-- lines of an older version are made again when somebody searches.
CREATE TABLE IF NOT EXISTS facts (
  id       TEXT PRIMARY KEY,          -- results.id
  version  INTEGER NOT NULL,
  cpu TEXT, chipset TEXT, storage TEXT, drive TEXT, board TEXT, video TEXT,   -- in capitals, without (tm)
  cpu_index REAL, memory REAL, disk_index REAL, disk_read REAL, disk_buffer REAL, disk_access REAL,
  emulator TEXT,                      -- what the machine showed: a name, '?' for a guess from its timing, or NULL
  odd      INTEGER,                   -- 1: tested under Windows or in V86 mode, not compared with
  cpu_class INTEGER,                  -- 3 for a 386, 4 for a 486 ... 15 for a Pentium 4; NULL if not known
  cpu_mhz REAL,
  disk_flash INTEGER,                 -- 1 an SSD or a memory card, 0 a hard disk, NULL if not known
  disk_mb REAL,
  bus TEXT,                           -- the clock of PCI, else of ISA, to show it: 'PCI 33.3 MHz'; '' if not known
  fsb TEXT,                           -- MHz of the front side bus, worked out: '66.4', or '~66.4' from an assumed multiplier; '' if not known
  transfer TEXT,                      -- how an IDE drive was probably read: 'PIO', 'UDMA 4' ...; '' if not known
  vga_kb REAL,                        -- the size of the video memory, rounded up to 256, 512, 1024, 2048 ..., then the speeds of writing to it in KB/s
  vga_13h REAL, vga_x REAL, vga_101h REAL, vga_vesa REAL,
  video_id TEXT,                      -- pci_names.id, if SPEEDSYS has no name for the video card
  storage_id TEXT,                    -- pci_storage.id, the same for the controller of the tested drive
  words    TEXT                       -- everything that can be searched
);
-- The PCI numbers of video cards without a name in SPEEDSYS that were in a result, see src/names.js
CREATE TABLE IF NOT EXISTS pci_names (
  id      TEXT PRIMARY KEY,           -- vendor and device: '10DE:00FE'
  name    TEXT,                       -- NULL if none was found
  source  TEXT,                       -- 'list' (src/pci-names.js) or 'admin' (typed on the admin page); NULL without a name
  created INTEGER NOT NULL
);
-- The same for disk controllers, all of a result; the list is src/pci-storage.js
CREATE TABLE IF NOT EXISTS pci_storage (
  id      TEXT PRIMARY KEY,
  name    TEXT,
  source  TEXT,
  created INTEGER NOT NULL
);
-- Links from the parts of a result to The Retro Web, set by its owner; see src/links.js
CREATE TABLE IF NOT EXISTS links (
  id      TEXT NOT NULL,              -- results.id
  part    TEXT NOT NULL,              -- board, chipset, storage, drive or video
  path    TEXT NOT NULL,              -- after https://theretroweb.com; /integrated for one on the mainboard; '' if the owner said no to a suggestion
  name    TEXT NOT NULL,              -- the name in the path in capitals, to search for it, or ''
  created INTEGER NOT NULL,
  PRIMARY KEY (id, part)
);
CREATE INDEX IF NOT EXISTS sessions_account ON sessions (account);
CREATE INDEX IF NOT EXISTS sessions_expires ON sessions (expires);
CREATE INDEX IF NOT EXISTS accounts_created ON accounts (created);
CREATE INDEX IF NOT EXISTS facts_version ON facts (version);
CREATE INDEX IF NOT EXISTS facts_video_id ON facts (video_id);
CREATE INDEX IF NOT EXISTS facts_storage_id ON facts (storage_id);
CREATE INDEX IF NOT EXISTS links_part ON links (part);
CREATE INDEX IF NOT EXISTS results_owner ON results (owner, created);
CREATE INDEX IF NOT EXISTS results_claim ON results (claim_key);
CREATE INDEX IF NOT EXISTS results_created ON results (created);
CREATE INDEX IF NOT EXISTS results_name ON results (name_key, created);

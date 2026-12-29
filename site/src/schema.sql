-- Only the code is kept, and everything else can be read from it again.
-- cpu and drive are there for the lists.
CREATE TABLE IF NOT EXISTS results (
  id      TEXT PRIMARY KEY,           -- from the SHA-256 of the code, so the same code is the same result
  code    TEXT NOT NULL,
  created INTEGER NOT NULL,           -- ms since 1970, UTC
  source  TEXT NOT NULL,              -- 'dos' (W key) or 'web' (Submit button)
  sends   INTEGER NOT NULL DEFAULT 1, -- how often it was sent
  hidden  INTEGER NOT NULL DEFAULT 0,
  cpu     TEXT NOT NULL,
  drive   TEXT NOT NULL,
  name    TEXT,                       -- who sent it, as typed; NULL until somebody says so
  name_key TEXT,                      -- the same in small letters, to find it
  claim   TEXT,                       -- a name sent over plain HTTP: private until its owner logs in and claims the result
  claim_key TEXT,                     -- the same in small letters
  owner   TEXT,                       -- accounts.id; NULL when nobody with a login claimed it
  ip      TEXT,                       -- of the first sender; these two are only for the admin page
  browser TEXT                        -- the User-Agent line; SPEEDSYS/4.80 for the W key
);

-- People who logged in. No e-mail address, no real name.
CREATE TABLE IF NOT EXISTS accounts (
  id       TEXT PRIMARY KEY,
  login    TEXT NOT NULL UNIQUE,      -- 'google:' or 'github:' and their number for the account
  created  INTEGER NOT NULL,
  name     TEXT,                      -- the public name, chosen once
  name_key TEXT UNIQUE
);
CREATE TABLE IF NOT EXISTS sessions (
  token   TEXT PRIMARY KEY,           -- SHA-256 of the cookie, so that a copy of the database lets nobody in
  account TEXT NOT NULL,
  expires INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS sessions_account ON sessions (account);
CREATE INDEX IF NOT EXISTS results_owner ON results (owner, created);
CREATE INDEX IF NOT EXISTS results_claim ON results (claim_key);
CREATE INDEX IF NOT EXISTS results_created ON results (created);
CREATE INDEX IF NOT EXISTS results_name ON results (name_key, created);

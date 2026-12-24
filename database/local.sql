PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS players (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  email TEXT UNIQUE NOT NULL,
  salt BLOB NOT NULL,
  password_hash BLOB NOT NULL
);

CREATE TABLE IF NOT EXISTS sessions (
  digest TEXT PRIMARY KEY,
  player INTEGER NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  expires INTEGER NOT NULL
);

-- Separate tables keep existing Day 2 accounts and passwords unchanged.
CREATE TABLE IF NOT EXISTS profiles (
  player INTEGER PRIMARY KEY REFERENCES players(id) ON DELETE CASCADE,
  city TEXT NOT NULL,
  position TEXT NOT NULL CHECK (position IN ('GK','DEF','MID','ATT')),
  level TEXT NOT NULL CHECK (level IN ('Beginner','Intermediate','Advanced')),
  photo BLOB
);

-- The starting group includes the organizer. Extra players go into entries.
CREATE TABLE IF NOT EXISTS games (
  id TEXT PRIMARY KEY,
  organizer INTEGER REFERENCES players(id),
  venue TEXT NOT NULL,
  city TEXT NOT NULL,
  area TEXT NOT NULL,
  kickoff INTEGER NOT NULL,
  size INTEGER NOT NULL CHECK (size IN (5,6,7)),
  initial INTEGER NOT NULL CHECK (initial BETWEEN 1 AND 2 * size),
  price INTEGER NOT NULL CHECK (price BETWEEN 0 AND 999),
  level TEXT NOT NULL,
  photo INTEGER
);

-- Optional details for friends already included in the starting count.
CREATE TABLE IF NOT EXISTS guests (
  game TEXT NOT NULL REFERENCES games(id) ON DELETE CASCADE,
  slot INTEGER NOT NULL CHECK (slot BETWEEN 1 AND 13),
  name TEXT NOT NULL,
  position TEXT NOT NULL CHECK (position IN ('','GK','DEF','MID','ATT')),
  level TEXT NOT NULL CHECK (level IN ('','Beginner','Intermediate','Advanced')),
  PRIMARY KEY (game, slot)
);

CREATE TABLE IF NOT EXISTS entries (
  game TEXT NOT NULL REFERENCES games(id) ON DELETE CASCADE,
  player INTEGER NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('joined','saved')),
  PRIMARY KEY (game, player, kind)
);

CREATE TABLE IF NOT EXISTS appearances (
  player INTEGER NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  game TEXT NOT NULL REFERENCES games(id) ON DELETE CASCADE,
  PRIMARY KEY (player, game)
);

-- Confirmed places still live in entries. A pending request never takes a spot.
CREATE TABLE IF NOT EXISTS join_requests (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  game TEXT NOT NULL REFERENCES games(id) ON DELETE CASCADE,
  player INTEGER NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','declined')),
  UNIQUE (game, player)
);

-- Keep a copy of the match details so cancellation notices survive deletion.
CREATE TABLE IF NOT EXISTS notifications (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  player INTEGER NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  venue TEXT NOT NULL,
  city TEXT NOT NULL,
  kickoff INTEGER NOT NULL,
  outcome TEXT NOT NULL CHECK(outcome IN ('accepted','declined','cancelled','expired')),
  seen INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS player_updates ON notifications(player, id DESC);

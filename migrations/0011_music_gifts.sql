CREATE TABLE IF NOT EXISTS music_gifts (
  id TEXT PRIMARY KEY,
  owner TEXT NOT NULL,
  product TEXT NOT NULL,
  state TEXT NOT NULL DEFAULT 'pending',
  order_id TEXT UNIQUE,
  token TEXT UNIQUE,
  details TEXT NOT NULL,
  created INTEGER NOT NULL,
  expires INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS gifts_by_owner ON music_gifts(owner, created);
CREATE INDEX IF NOT EXISTS gifts_expiry ON music_gifts(expires);
CREATE TABLE IF NOT EXISTS gift_files (
  gift TEXT NOT NULL REFERENCES music_gifts(id) ON DELETE CASCADE,
  part INTEGER NOT NULL,
  chunk INTEGER NOT NULL,
  bytes TEXT NOT NULL,
  PRIMARY KEY(gift, part, chunk)
);

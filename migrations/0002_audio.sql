-- Generated audio (voice takes, backing tracks, finished songs) lives in D1
-- instead of R2: the owner's Cloudflare account has R2 disabled, and a binding
-- to a missing bucket blocks every deploy. Objects are chunked under one key.
CREATE TABLE IF NOT EXISTS audio_meta (
  key          TEXT PRIMARY KEY,
  size         INTEGER NOT NULL,
  content_type TEXT NOT NULL DEFAULT 'audio/mpeg',
  created_at   TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS audio_chunks (
  key  TEXT NOT NULL,
  idx  INTEGER NOT NULL,
  data BLOB NOT NULL,
  PRIMARY KEY (key, idx)
);

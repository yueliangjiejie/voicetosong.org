-- A short-lived return address. It never grants a subscription.
CREATE TABLE IF NOT EXISTS song_checkouts (
  receipt TEXT PRIMARY KEY,
  sub TEXT NOT NULL,
  job_id TEXT NOT NULL,
  tier TEXT NOT NULL,
  order_id TEXT,
  expires_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS song_checkouts_expiry ON song_checkouts(expires_at);

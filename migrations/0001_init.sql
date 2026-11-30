-- Voicetosong: initial schema. shipsite_sessions and shipsite_events follow
-- the platform contract so QA's rows land unchanged.
CREATE TABLE IF NOT EXISTS shipsite_sessions (
  id TEXT PRIMARY KEY,
  token_hash TEXT NOT NULL UNIQUE,
  user_sub TEXT NOT NULL,
  user_email TEXT,
  expires_at TEXT
);

CREATE TABLE IF NOT EXISTS shipsite_events (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  path TEXT,
  props TEXT,
  at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS jobs (
  id TEXT PRIMARY KEY,
  owner_key TEXT NOT NULL,
  email TEXT,
  style TEXT NOT NULL,
  voice TEXT NOT NULL DEFAULT 'own',
  plan_code TEXT,
  status TEXT NOT NULL DEFAULT 'working',
  stage TEXT NOT NULL DEFAULT 'backing_pending',
  attempts INTEGER NOT NULL DEFAULT 0,
  error TEXT,
  voice_key TEXT,
  voice_mime TEXT,
  voice_bytes INTEGER,
  voice_duration REAL,
  backing_key TEXT,
  mix_key TEXT,
  song_key TEXT,
  duration_seconds REAL,
  shared INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  completed_at TEXT
);

CREATE INDEX IF NOT EXISTS idx_jobs_owner ON jobs(owner_key, created_at);
CREATE INDEX IF NOT EXISTS idx_jobs_created ON jobs(created_at);

CREATE TABLE IF NOT EXISTS entitlements (
  sub TEXT PRIMARY KEY,
  email TEXT,
  plan TEXT NOT NULL DEFAULT 'free',
  provider TEXT,
  provider_subscription_id TEXT,
  updated_at TEXT
);

CREATE TABLE IF NOT EXISTS plan_codes (
  code TEXT PRIMARY KEY,
  tier TEXT NOT NULL,
  redeemed_by TEXT,
  redeemed_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS contact_messages (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL,
  message TEXT NOT NULL,
  ip_hash TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

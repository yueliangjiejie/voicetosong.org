-- Abandoned checkouts (conversion recovery): one row per visitor who clicked
-- buy but did not pay. owner_key is the signed-in sub ("user:<sub>") or the
-- anonymous cookie id ("anon:<id>"); shown_at marks the one-time recovery
-- reminder; expires_at is a real timestamp after which the row no longer
-- reminds anyone. The row is deleted when a verified provider event grants
-- the plan, so a completed checkout is never "recovered".
CREATE TABLE IF NOT EXISTS abandoned_checkouts (
  owner_key TEXT PRIMARY KEY,
  sub TEXT,
  email TEXT,
  anon_id TEXT,
  plan TEXT NOT NULL,
  tier_id TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  shown_at TEXT
);
CREATE INDEX IF NOT EXISTS abandoned_checkouts_sub_idx ON abandoned_checkouts (sub);
CREATE INDEX IF NOT EXISTS abandoned_checkouts_email_idx ON abandoned_checkouts (email);

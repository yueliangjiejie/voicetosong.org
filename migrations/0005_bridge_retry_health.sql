-- Bridge wait state kept with the job, so a 202/503 from the backing bridge
-- survives between polls (the visitor's job is never left stuck or unplayable).
ALTER TABLE jobs ADD COLUMN bridge_state TEXT;
ALTER TABLE jobs ADD COLUMN bridge_tries INTEGER NOT NULL DEFAULT 0;
ALTER TABLE jobs ADD COLUMN bridge_since TEXT;
ALTER TABLE jobs ADD COLUMN next_retry_at TEXT;
ALTER TABLE jobs ADD COLUMN voice_label TEXT;

-- Service-health log the owner's dashboard reads (GET /api/_site/health).
CREATE TABLE IF NOT EXISTS service_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  ts TEXT NOT NULL,
  kind TEXT NOT NULL,
  ok INTEGER NOT NULL,
  reason TEXT,
  latency_ms INTEGER,
  job_id TEXT,
  detail TEXT
);
CREATE INDEX IF NOT EXISTS idx_service_log_ts ON service_log(ts);

-- Operational references only: no billing links, provider payloads, card data or audio.
CREATE TABLE IF NOT EXISTS audio_pro_operations (
  id TEXT PRIMARY KEY,
  environment TEXT NOT NULL,
  operation TEXT NOT NULL,
  http_status INTEGER NOT NULL,
  code TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_audio_pro_operations_at ON audio_pro_operations(created_at);

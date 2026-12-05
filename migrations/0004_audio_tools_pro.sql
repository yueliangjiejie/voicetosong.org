-- Audio Tools PRO is separate from AI-song plan entitlements.
CREATE TABLE IF NOT EXISTS audio_pro_checkouts (
  id TEXT PRIMARY KEY,
  sub TEXT NOT NULL,
  environment TEXT NOT NULL,
  product_id TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_audio_pro_checkout_sub ON audio_pro_checkouts(sub, environment);
CREATE TABLE IF NOT EXISTS audio_pro_events (
  event_key TEXT PRIMARY KEY,
  order_id TEXT NOT NULL,
  sub TEXT NOT NULL,
  environment TEXT NOT NULL,
  event_at TEXT NOT NULL,
  event_type TEXT NOT NULL,
  details TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_audio_pro_events_sub ON audio_pro_events(sub, environment, event_at);

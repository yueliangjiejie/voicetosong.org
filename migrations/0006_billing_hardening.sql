-- Billing hardening: every entitlement carries the period it was paid for,
-- cancel-at-period-end is recorded, and every webhook event is stored once
-- so a replayed event is ignored (idempotent grants).
ALTER TABLE entitlements ADD COLUMN valid_until TEXT;
ALTER TABLE entitlements ADD COLUMN cancel_at_period_end INTEGER DEFAULT 0;
ALTER TABLE entitlements ADD COLUMN provider_order_id TEXT;
CREATE INDEX IF NOT EXISTS idx_entitlements_order ON entitlements(provider_order_id);

CREATE TABLE IF NOT EXISTS webhook_events (
  id TEXT PRIMARY KEY,
  route TEXT NOT NULL,
  type TEXT NOT NULL,
  mode TEXT,
  order_id TEXT,
  account TEXT,
  tier TEXT,
  applied INTEGER NOT NULL DEFAULT 0,
  note TEXT,
  received_at TEXT NOT NULL
);

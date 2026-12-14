-- Fulfillment ledger: one row per sold promise. When a verified billing event
-- grants a paid plan, backend/pay.mjs writes a row here for every entitlement
-- the bought tier carries in backend/tiers.json (Creator: 60 songs/month,
-- 60 MP3 downloads, commercial license; Studio: 120 songs/month, 120
-- downloads, commercial license, priority queue). Rows carry the billing
-- period's target date and a conservative static cost estimate so "paid but
-- never used" becomes measurable. No price, promise or free-tier term is
-- changed by this table; the ledger takes part in no billing decision.
CREATE TABLE IF NOT EXISTS fulfillment_ledger (
  id TEXT PRIMARY KEY,
  sub TEXT NOT NULL,
  order_id TEXT,
  tier_id TEXT,
  plan TEXT NOT NULL,
  entitlement_key TEXT NOT NULL,
  entitlement_label TEXT NOT NULL,
  quantity INTEGER NOT NULL,
  period TEXT NOT NULL,
  cost_estimate_usd REAL NOT NULL DEFAULT 0,
  target_date TEXT,
  status TEXT NOT NULL DEFAULT 'pending',
  used_count INTEGER NOT NULL DEFAULT 0,
  last_used_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE(order_id, tier_id, entitlement_key)
);
CREATE INDEX IF NOT EXISTS idx_fulfillment_sub ON fulfillment_ledger(sub, entitlement_key);
CREATE INDEX IF NOT EXISTS idx_fulfillment_order ON fulfillment_ledger(order_id);
CREATE INDEX IF NOT EXISTS idx_fulfillment_status ON fulfillment_ledger(status, target_date);

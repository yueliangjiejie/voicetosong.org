-- shipsite_events is read by the platform's first-party reader, which orders and
-- windows rows by occurred_at (owner-accounts.md, Events). The column is added
-- here and backfilled from each row's creation time (at), so the rows already
-- recorded can be read; backend/store.mjs writes both columns from one
-- timestamp for every new row. Every existing column, index and query stays.

ALTER TABLE shipsite_events ADD COLUMN occurred_at TEXT;

UPDATE shipsite_events SET occurred_at = at WHERE occurred_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_shipsite_events_occurred ON shipsite_events(occurred_at);

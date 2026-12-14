-- The visit id the client kit already sends with every /api/_site/events POST
-- (owner-accounts.md contract: shipsite_events keeps a sid TEXT column, the
-- visit's id as the page sent it, null when the page sent none). Without it a
-- visit cannot be followed from its entrance page_view (where the source is:
-- referrer host and utm_source) through task_start, task_complete /
-- task_error and paywall_shown — the per-source funnel the owner's data view
-- reads is untraceable. New rows carry it from this migration on; rows
-- written before it have no sid and stay unjoined.
ALTER TABLE shipsite_events ADD COLUMN sid TEXT;
CREATE INDEX IF NOT EXISTS idx_shipsite_events_sid ON shipsite_events(sid, occurred_at);

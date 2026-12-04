-- The contact inbox the owner actually reads (owner-accounts.md, contact form):
-- every submission is one row in shipsite_contact_messages, id "msg_" + 16
-- lowercase hex, path the page it was sent from, payload a JSON object with
-- name, email and message, created_at an ISO time. The owner's Studio inbox
-- reads this table; the site's first contact table (contact_messages) was
-- never read by anything, which is why a stored message looked lost.
CREATE TABLE IF NOT EXISTS shipsite_contact_messages (
  id TEXT PRIMARY KEY,
  path TEXT,
  payload TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_shipsite_contact_messages_created_at
  ON shipsite_contact_messages (created_at);

-- Carry over whatever the earlier table already stored, in the inbox shape, so
-- a message sent before this change is still readable. Safe to repeat: a row
-- whose message and time are already in the inbox is skipped.
INSERT INTO shipsite_contact_messages (id, path, payload, created_at)
SELECT
  'msg_' || lower(hex(randomblob(8))),
  '/contact/',
  json_object('email', email, 'message', message),
  replace(created_at, ' ', 'T') || 'Z'
FROM contact_messages AS old
WHERE NOT EXISTS (
  SELECT 1 FROM shipsite_contact_messages AS kept
  WHERE json_extract(kept.payload, '$.message') = old.message
    AND json_extract(kept.payload, '$.email') = old.email
);

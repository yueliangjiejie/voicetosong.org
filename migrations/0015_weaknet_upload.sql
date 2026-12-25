-- Weak-network upload idempotency (P0): one server-received attempt maps to
-- exactly one job. The page generates a random 16-hex attempt id before its
-- first submit and repeats it on every retry, so a lost response can be
-- resumed by id and a concurrent double submit loses the unique insert
-- instead of creating a second job and spending a second allowance unit.
-- Jobs created before this change keep NULL, and NULLs never collide in a
-- unique index, so every existing creation, retry and recovery flow keeps
-- working unchanged.
ALTER TABLE jobs ADD COLUMN attempt_id TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS jobs_attempt_id_unique ON jobs(attempt_id);

-- What the backing bridge last answered for a job (status + first characters of
-- its body), and when the job's current step was started (its lease): a step
-- whose isolate was recycled is restarted on the next status poll once the
-- lease is past, never while a slow render may still be running.
ALTER TABLE jobs ADD COLUMN last_error_status INTEGER;
ALTER TABLE jobs ADD COLUMN last_error_body TEXT;
ALTER TABLE jobs ADD COLUMN step_started_at TEXT;

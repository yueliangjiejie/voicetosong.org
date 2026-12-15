-- Anonymous counters only. A single conditional insert reserves a model call.
CREATE TABLE IF NOT EXISTS gift_ai_runs (
  id TEXT PRIMARY KEY,
  day INTEGER NOT NULL,
  bucket TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS gift_ai_day ON gift_ai_runs(day,bucket);

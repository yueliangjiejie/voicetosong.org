-- Existing songs remain locked until their actual audio has been reviewed.
ALTER TABLE jobs ADD COLUMN backing_moderation TEXT NOT NULL DEFAULT 'pending';
ALTER TABLE jobs ADD COLUMN song_moderation TEXT NOT NULL DEFAULT 'pending';

CREATE TABLE IF NOT EXISTS audio_moderation (
  id TEXT PRIMARY KEY,
  job_id TEXT NOT NULL REFERENCES jobs(id),
  stem TEXT NOT NULL CHECK(stem IN ('backing', 'song')),
  audio_sha256 TEXT NOT NULL,
  provider TEXT NOT NULL,
  model TEXT NOT NULL,
  decision TEXT NOT NULL CHECK(decision IN ('allow', 'block', 'review', 'error')),
  reason TEXT NOT NULL,
  provider_request_id TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_audio_moderation_job ON audio_moderation(job_id, created_at);

-- Keep the original finished song across checkout expiry. Never infer it for older rows.
ALTER TABLE abandoned_checkouts ADD COLUMN job_id TEXT;

-- The bridge keeps a failed render as an error for its id and answers 503 to
-- that id for good, so each retry after a failed render asks under the next
-- attempt's id. 0 = the first ask.
ALTER TABLE jobs ADD COLUMN bridge_attempt INTEGER;

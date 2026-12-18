ALTER TABLE music_gifts ADD COLUMN paypal_capture_id TEXT;
CREATE UNIQUE INDEX music_gifts_paypal_capture ON music_gifts(paypal_capture_id) WHERE paypal_capture_id IS NOT NULL;

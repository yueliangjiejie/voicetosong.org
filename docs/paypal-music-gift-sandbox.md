# VoiceToSong Music Gift: PayPal Sandbox handoff

This preview-only path charges a single USD 9.90 Music Gift against a PayPal developer sandbox account. It never selects a live PayPal endpoint; production Waffo, subscriptions, and their webhook remain unchanged. Do not treat this as approval or a live checkout.

Use a separate preview database with the existing migrations and the usual preview site/login. Set PAYPAL_SANDBOX_GIFTS=true and configure the PayPal sandbox client ID, client secret, and expected sandbox merchant ID as server-only preview variables (PAYPAL_SANDBOX_CLIENT_ID, PAYPAL_SANDBOX_CLIENT_SECRET, PAYPAL_SANDBOX_MERCHANT_ID). Do not paste credentials in chat or use live credentials. Leave these variables unset in production.

1. Open the preview Music Gift page. Create a demo gift with nonpersonal content and open the preview. Sign in with an authorized test user, and check that the PayPal Sandbox purchase action shows USD 9.90.
2. Approve with a sandbox buyer. Return to the original site and confirm the app unlocks only that gift: full MP3, share link, and 30-day expiry. Reload the paid return and confirm the same share token and one capture. Canceling should leave the gift pending. A different signed-in user cannot retrieve or confirm it.
3. If replacing or adding a live checkout later, first confirm PayPal permits it, verify the named live receiving merchant, configure live refund and reconciliation handling and separate credentials, and retest the full purchase and fulfillment flow. Keep screenshots explicitly labeled sandbox unless the transaction is an authorized real payment. Do not resubmit sandbox material before confirming it meets the reviewer's requested evidence.

Automated checks: npm test (or node --test checks/gift-paypal.test.mjs for the PayPal-focused tests). PayPal is mocked in these tests, even when the site's SQLite and order-handling paths are exercised.

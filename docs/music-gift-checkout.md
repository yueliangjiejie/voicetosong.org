# Music Gift checkout

The one-time Music Gift product costs USD 9.90. Production offers free lyric editing and short previews. Before checkout the server saves both AI performances for one hour and returns only an excerpt of each. A signed payment unlocks both files and a 30-day gift page. An imported or preset song includes only the selected recording. Existing free links expire on their original schedule. The local studio retains the free card flow. The existing plan and free song sharing flows stay separate. A buyer signs in to recover the order. A recipient opens the private link without signing in. A forwarded link works for anyone who has it.

## Verification

Run `npm test`, `npm run build`, then `node checks/gift-commerce-browser.cjs` with Playwright installed. The browser check uses local assets, a seeded finished song, a simulated sign-in, SQLite, the Waffo SDK with a test transport, and locally signed events. It never sends a payment or a message. Its QR and share links are test data. Screenshots and downloads are written to `.cache/gift-commerce` by default.

## Preview before enabling sales

1. Confirm that preview uses `voicetosong-gift-qa` and production uses `voicetosong-production` before running migrations. Keep `0011_music_gifts.sql` on both. Verify scheduled cleanup and capacity for the media files. Store drafts for up to 24 hours and paid files for 30 days after confirmation. Expired data is removed at the next daily sweep. A paid gift contains an independent copy of the song. Revoking a link disables future online opens, not copies already received.
2. Check the dedicated Waffo one-time product `PROD_4LZWNEsjKdURv6Eh6MYTq8` in preview and `PROD_3jacVr7aGnwmYK8WRmrFL5` in production, with USD 9.90, no subscription or promotion. Use the existing test merchant and webhook configuration. Require order.completed and refund.succeeded on /api/pay/webhook. Set `GIFT_CHECKOUT_ENABLED=true` only for the prepared environment. Existing Creator and Studio product IDs are rejected. With the flag off the existing offline editor remains available.
3. Complete an actual test-mode purchase starting with an anonymous song and Google sign-in. Confirm the catalog query and metadata, final charged amount, store, order, refund event and settlement against the Waffo test dashboard. Verify the payment return alone grants no access. Open the QR on a second device, restore via My gifts, then revoke and refund. Check actual iOS and Android share targets.
4. Before production, review preset music rights, content moderation, storage disclosure and refund terms. Use the approved release branch, production database and matching live one-time product only after sign-off. Do not change existing subscription prices. Disable new checkout by disabling the flag. Keep the webhook, scheduled cleanup, database and paid-order delivery routes running for purchases already made.

## Preview-only direct PayPal review path

Keep preview separate from production. In the preview environment,
apply the capture-ID migration before testing and use dedicated PayPal Sandbox
business/buyer accounts, an Orders API sandbox app, and a sandbox webhook
subscribed to `PAYMENT.CAPTURE.REFUNDED` and `PAYMENT.CAPTURE.REVERSED`.
The public HTTPS URL for that webhook is the **isolated preview** origin plus
`/api/gifts/paypal-webhook`. Set `PAYPAL_SANDBOX_GIFTS=true` and securely
bind `PAYPAL_SANDBOX_CLIENT_ID`, `PAYPAL_SANDBOX_CLIENT_SECRET`,
`PAYPAL_SANDBOX_MERCHANT_ID`, and `PAYPAL_SANDBOX_GIFT_WEBHOOK_ID` in that
environment only. Do not check in credential values. Do not use production
clients, users, or data.

Test from Music Gift with the sandbox buyer: preview, sign in, then open PayPal
Sandbox; cancellation grants nothing; an approved USD 9.90 order returns to the
same buyer and releases one MP3 and gift link. A reload does not capture twice.
Next perform a full test refund using only the sandbox account. The signed
event must revoke the gift link and prevent future downloads, without changing
other orders, Waffo subscriptions, or already-saved offline files. Partial
refunds leave the gift available until PayPal reports the capture fully refunded.
To stop new sandbox checkout, disable the flag but keep webhook credentials
available as long as test gifts remain. No sandbox result is a live payment or
proof of live merchant approval.


## Production direct PayPal activation is opt-in

Do not add a production opt-in to source or use sandbox credentials on the
production Worker. The code requires the exact HTTPS origin
https://voicetosong.org, the production site origin in the Worker config, a
configured Google sign-in client, the additive capture-ID migration, a live
business app for the merchant (not Waffo's account), a live webhook for the gift
API, and the explicit `PAYPAL_LIVE_GIFTS=true` setting. Bind
`PAYPAL_LIVE_CLIENT_ID`, `PAYPAL_LIVE_CLIENT_SECRET`,
`PAYPAL_LIVE_MERCHANT_ID`, and `PAYPAL_LIVE_GIFT_WEBHOOK_ID` through the
production runtime's secure configuration only after the owner approves the
specific live switch. Never commit secrets. Register the live webhook at
https://voicetosong.org/api/gifts/paypal-webhook for
`PAYMENT.CAPTURE.REFUNDED` and `PAYMENT.CAPTURE.REVERSED`. The webhook remains
available with sales turned off, so refunds are still processed. Existing Waffo
orders and subscriptions keep their own paths and credentials.

Buyer path: open https://voicetosong.org/music-gift/, prepare a free preview,
sign in with the site's already configured Google sign-in, then select
“Pay with PayPal · $9.90” if this live option is enabled. Confirm the live
checkout's amount, currency and merchant identity before release; the signed-in
return resolves the bound order before unlocking the gift. A cancel or return
URL alone never unlocks access. A sandbox or mocked flow is not evidence the
live business account can receive a real payment. Keep actual purchase testing
and merchant submission separate from code readiness checks.

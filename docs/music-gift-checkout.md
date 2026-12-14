# Music Gift checkout

The one-time Music Gift product costs USD 9.90. Live gift checkout is off until payment and delivery are verified. While it is off, a sender can share a card for 24 hours without a subscription. The existing plan and free song sharing flows stay separate. A buyer signs in to recover the order. A recipient opens the private link without signing in. A forwarded link works for anyone who has it.

## Verification

Run `npm test`, `npm run build`, then `node checks/gift-commerce-browser.cjs` with Playwright installed. The browser check uses local assets, a seeded finished song, a simulated sign-in, SQLite, the Waffo SDK with a test transport, and locally signed events. It never sends a payment or a message. Its QR and share links are test data. Screenshots and downloads are written to `.cache/gift-commerce` by default.

## Preview before enabling sales

1. Confirm that preview uses `voicetosong-gift-qa` and production uses `voicetosong-production` before running migrations. Keep `0011_music_gifts.sql` on both. Verify scheduled cleanup and capacity for the media files. Store drafts for up to 24 hours and paid files for 30 days after confirmation. Expired data is removed at the next daily sweep. A paid gift contains an independent copy of the song. Revoking a link disables future online opens, not copies already received.
2. Check the dedicated Waffo one-time product `PROD_4LZWNEsjKdURv6Eh6MYTq8` in preview and `PROD_3jacVr7aGnwmYK8WRmrFL5` in production, with USD 9.90, no subscription or promotion. Use the existing test merchant and webhook configuration. Require order.completed and refund.succeeded on /api/pay/webhook. Set `GIFT_CHECKOUT_ENABLED=true` only for the prepared environment. Existing Creator and Studio product IDs are rejected. With the flag off the existing offline editor remains available.
3. Complete an actual test-mode purchase starting with an anonymous song and Google sign-in. Confirm the catalog query and metadata, final charged amount, store, order, refund event and settlement against the Waffo test dashboard. Verify the payment return alone grants no access. Open the QR on a second device, restore via My gifts, then revoke and refund. Check actual iOS and Android share targets.
4. Before production, review preset music rights, content moderation, storage disclosure and refund terms. Use the approved release branch, production database and matching live one-time product only after sign-off. Do not change existing subscription prices. Disable new checkout by disabling the flag. Keep the webhook, scheduled cleanup, database and paid-order delivery routes running for purchases already made.

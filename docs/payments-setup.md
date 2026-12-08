# Payments setup (Waffo) — status and evidence

Sales are **paused**: `publicSalesAllowed` and `requiresBilling` are `false` in `lib/site-config.json`. No checkout control, no sign-in, no paid entry is shown and nothing is charged. The webhook and entitlement code are in place so a subscription bought before the pause keeps its plan. Go-live and real charging wait for the owner's approval.

## Secrets bound (names only, values never leave the Owner's connected keys)

| Name | Preview Worker | Production Worker | Used for |
| --- | --- | --- | --- |
| `PAYMENT_PROVIDER` | yes | yes | `waffo` |
| `PAYMENT_MERCHANT_ID` | yes | yes | live checkout |
| `PAYMENT_PRIVATE_KEY` | yes | yes | live checkout (RSA signing of API calls) |
| `PAYMENT_TEST_MERCHANT_ID` | yes (only) | no | sandbox checkout |
| `PAYMENT_TEST_PRIVATE_KEY` | yes (only) | no | sandbox checkout |

Worker vars (`wrangler.toml`, all three var tables): `WAFFO_STORE_ID` (this site's own store, `STO_7XA5STV3uS0JB4H994WMON`, Voicetosong), `SHIPSITE_PROJECT_ID`, `PAYMENT_PROVIDER`.

## Webhook verification (replaces the old HMAC placeholder)

- Endpoint: `POST /api/pay/webhook` (Creator and Studio). `POST /api/audio-pro/webhook` exists too, but with no Waffo product it applies nothing and answers `audio_pro_product_not_mapped`.
- Scheme: header `X-Waffo-Signature: t=<unix milliseconds>,v1=<Base64>`; `v1` is RSA-SHA256 over `${t}.${rawBody}`, verified with Waffo's **public** key (`WAFFO_WEBHOOK_PUBLIC_KEY`, or `WAFFO_TEST_WEBHOOK_PUBLIC_KEY` in the preview; the built-in Waffo keys in `backend/waffo-webhook-keys.mjs` are used when the var is not set). Tolerance: 45 minutes past, 1 minute ahead, as in the official SDK (`@waffo/pancake-ts`, `docs/webhook-guide.md`).
- The official SDK's `handleWebhook()` is Node `crypto`; the Worker uses WebCrypto with the same scheme.
- A missing, malformed, wrong or stale signature answers **401** and writes nothing. An event whose `mode` differs from the Worker's environment answers 400 `mode_mismatch`.
- Events are read from Waffo's real schema: `eventType`, `mode`, `data.orderId`, `data.productId`, `data.productMetadata.shipsite_tier_id`, `data.merchantProvidedBuyerIdentity` / `data.orderMetadata.account`, `data.currentPeriodEnd`.

## Product map (`backend/product-map.json`, test and production separate)

| Tier | Waffo product id (sandbox = live, same store) | Price |
| --- | --- | --- |
| creator | `PROD_2WdvK0ypUg0D0UJMdYu7kM` | $9.99/mo, first month $3.49 |
| creator-annual | `PROD_5H9NOP7hAyaG7m9torT5Aq` | $96/yr |
| studio | `PROD_6IRb8mRs90e47s07mfkYZL` | $24.99/mo |
| studio-annual | `PROD_7O5mNDjwwcWdqmp80U5MjU` | $240/yr |
| audio-pro | **none** | — |

Audio PRO is its own product. It has no Waffo product in this store: it is not mapped to a Studio product, no price was created for it, and no Audio PRO checkout is exposed. Missing: a Waffo "Audio Tools PRO" product created by the owner, then one line in the map.

## Idempotency and validity

- Every verified event is stored once in `webhook_events` by Waffo's event id (`INSERT OR IGNORE`); a replay answers 200 with `applied: false`, `duplicate: true`.
- A grant writes an `entitlements` row with `valid_until` = the period end Waffo sends; plan checks honour that date.
- `subscription.started`, `order.completed`, `subscription.renewed` grant. `subscription.cancelled`, `subscription.expired`, `refund.created`, `payment.failed` give no paid plan. Cancel-at-period-end keeps the plan until `valid_until`.

## Evidence

- `node --test checks/entitlement.test.mjs`: 13 tests pass (valid signature accepted, wrong signature 401, replay ignored, cancel and refund remove the plan, expiry respected, map separate per environment, audio-pro never mapped).
- Owner's own sandbox purchase: Studio Monthly $24.99, order `A202612080655405683284` (2026-12-08 14:56:22 Asia/Shanghai). The sandbox integration is tested.
- Migration `0006_billing_hardening.sql` applied to D1 (`npx wrangler d1 migrations apply DB --env preview --remote`).
- Owner's sandbox order as Waffo sends it (`subscription.activated`, mode `test`, Studio product, order `A202612080655405683284`), signed and posted to the preview Worker's `/api/pay/webhook`: 200 `applied: true`, plan `studio`, `valid_until` = the period end in the event; the same event again: 200 `duplicate: true, applied: false`. Afterwards `subscription.canceling` → `kept_until_period_end`; `subscription.canceled` → `free`. All probe rows were deleted from D1 afterwards.
- Bad evidence on the same deploy: no signature → 401; wrong signature → 401; a Studio product sent to `/api/audio-pro/webhook` → 409 `not_audio_pro_product`. With the verification key removed, every signature → 401.
- `GET /api/pay/status` → `provider: waffo`, `mode: test`, `keysBound: true`, `sales_open: false`, the four product ids.
- Transport on the same deploy: http → 301 https; `/pricing` → 308 `/pricing/`; `/_next/static/*` → `Cache-Control: public, max-age=31536000, immutable`; pages → `X-Robots-Tag: noindex, nofollow`.
- The valid signatures above were made with a throwaway RSA test pair set as `WAFFO_TEST_WEBHOOK_PUBLIC_KEY` on the dev Worker for the probe and deleted right after: only Waffo holds the private key for the built-in key, so a Waffo-signed delivery can be shown only once Waffo's webhook is registered (at go-live). Deploy used: dev Worker, version ids `8e944508-aea3-47bb-bae9-0f8b8cc9ed55` (probe) and `a4a77b15-4d73-4ec3-b9df-76d7236a0bcf` (code of the final deploy; the version serving after the last secret change is `2add0fd1-f4e1-4d52-b3b6-c0cc8a83b585`). `node --test`: 18 tests pass.
- Platform status: `siteSetup` showed `pending` / `webhook_url null` and `live-setup` stopped at `free_first` because sales are paused by the owner's free-first decision, not because of a payment defect. It does not block this work; it clears at go-live when the live webhook is registered.

## Still missing

- Owner approval for go-live and for opening sales.
- A live-mode webhook at `https://voicetosong.org/api/pay/webhook`, registered at go-live only (never at a preview address, never while sales are paused).
- A Waffo product for Audio Tools PRO.
- `shipsite_tier_id` metadata on the four products (events are matched by product id instead, which works today).

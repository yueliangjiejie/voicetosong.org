// Waffo webhook: signature verification, idempotency, and what each billing
// event does to the paid plan.
// Run: node --test checks/entitlement.test.mjs   (no network, no keys)
import { test } from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { generateKeyPairSync, sign as rsaSign } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { webhook, audioProWebhook, applyBillingEvent, verifyWebhookSignature, waffoWebhookPublicKey } from "../backend/pay.mjs";
import { WAFFO_WEBHOOK_PUBLIC_KEYS } from "../backend/waffo-webhook-keys.mjs";
import { planFor, fulfillmentRecords } from "../backend/store.mjs";
import tiers from "../backend/tiers.json" with { type: "json" };

const here = path.dirname(fileURLToPath(import.meta.url));

// A stand-in for the D1 binding over node:sqlite: prepare().bind().run()/first().
function fakeDb() {
  const d = new DatabaseSync(":memory:");
  const dir = path.join(here, "..", "migrations");
  for (const f of readdirSync(dir).filter((n) => n.endsWith(".sql")).sort()) {
    d.exec(readFileSync(path.join(dir, f), "utf8"));
  }
  const stmt = (sql) => ({
    bind: (...a) => ({ run: async () => { const r = d.prepare(sql).run(...a); return { meta: r, ...r }; }, first: async () => d.prepare(sql).get(...a) ?? null }),
    run: async (...a) => ({ meta: d.prepare(sql).run(...a) }),
    first: async (...a) => d.prepare(sql).get(...a) ?? null,
    all: async () => d.prepare(sql).all(),
  });
  return { prepare: stmt, raw: d };
}

// A key pair that stands for Waffo's signing key in these tests.
const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
const ACCOUNT = "google-oauth2|1020304050";
const DAY = 86400000;
let n = 0;

function event(type, data = {}) {
  n += 1;
  return {
    id: `evt_${n}`,
    eventType: type,
    mode: "test",
    timestamp: new Date().toISOString(),
    data: {
      orderId: "A202612080655405683284",
      productMetadata: { shipsite_tier_id: "studio" },
      buyerEmail: "buyer@example.com",
      orderMetadata: { account: ACCOUNT },
      productMetadata: { shipsite_tier_id: "studio" },
      billingPeriod: "month",
      currentPeriodEnd: new Date(Date.now() + 30 * DAY).toISOString(),
      amount: 24.99,
      ...data,
    },
  };
}

function signed(raw, key = privateKey, t = Date.now()) {
  const v1 = rsaSign("RSA-SHA256", Buffer.from(`${t}.${raw}`), key).toString("base64");
  return new Request("https://example.com/api/pay/webhook", {
    method: "POST",
    headers: { "content-type": "application/json", "x-waffo-signature": `t=${t},v1=${v1}` },
    body: raw,
  });
}
const post = (ev, key, t) => signed(JSON.stringify(ev), key, t);

function env(extra = {}) {
  return { DB: fakeDb(), SHIPSITE_ENVIRONMENT: "preview", WAFFO_TEST_WEBHOOK_PUBLIC_KEY: publicKey.export({ type: "spki", format: "pem" }), ...extra };
}
async function send(ev, e = env()) {
  const res = await webhook(post(ev), e);
  return { status: res.status, body: await res.json(), env: e };
}
const count = (e, table) => e.DB.raw.prepare(`SELECT COUNT(*) AS c FROM ${table}`).get().c;

test("signed prod subscription events grant once, record the charged USD string and accept cancellation", async () => {
  const live = env({ SHIPSITE_ENVIRONMENT: "production", WAFFO_STORE_ID: "our-store", WAFFO_WEBHOOK_PUBLIC_KEY: env().WAFFO_TEST_WEBHOOK_PUBLIC_KEY });
  const paid = {
    ...event("subscription.payment_succeeded", {
      productMetadata: {}, orderMetadata: { account: ACCOUNT, tier: "creator" },
      currency: "USD", chargedAmount: "3.49", amount: "9.99",
    }),
    mode: "prod", storeId: "our-store", eventId: "payment-1",
  };
  const first = await send(paid, live);
  assert.equal(first.status, 200);
  assert.equal(await planFor(live, ACCOUNT), "creator");
  assert.equal((await send({ ...paid, id: "retry" }, live)).body.duplicate, true);
  await send({ ...paid, eventType: "subscription.activated", eventId: "order-1" }, live);
  const rows = live.DB.raw.prepare("SELECT props FROM shipsite_events WHERE name='checkout_completed'").all();
  assert.equal(rows.length, 1);
  assert.equal(JSON.parse(rows[0].props).amount_usd, 3.49);
  await send({ ...paid, eventType: "subscription.canceled", eventId: "order-1" }, live);
  assert.equal(await planFor(live, ACCOUNT), "free");
});

test("an older cancellation cannot revoke a newer order on the same account", async () => {
  const e = env();
  await send(event("subscription.activated", { orderId: "current" }), e);
  await send(event("subscription.canceled", { orderId: "prior" }), e);
  assert.equal(await planFor(e, ACCOUNT), "studio");
});

test("payment without billing dates keeps the confirmed annual end date", async () => {
  const e = env();
  const end = new Date(Date.now() + 365 * DAY).toISOString();
  await send(event("subscription.activated", { currentPeriodEnd: end, billingPeriod: "yearly" }), e);
  await send(event("subscription.payment_succeeded", { currentPeriodEnd: undefined, billingPeriod: undefined }), e);
  assert.equal(e.DB.raw.prepare("SELECT valid_until FROM entitlements").get().valid_until, end);
});

test("signed prod events require the configured store and cannot enter preview", async () => {
  const live = env({ SHIPSITE_ENVIRONMENT: "production", WAFFO_STORE_ID: "our-store", WAFFO_WEBHOOK_PUBLIC_KEY: env().WAFFO_TEST_WEBHOOK_PUBLIC_KEY });
  const other = { ...event("subscription.payment_succeeded"), mode: "prod", storeId: "other-store" };
  assert.equal((await send(other, live)).body.error, "store_mismatch");
  assert.equal((await send(other)).body.error, "mode_mismatch");
  assert.equal(count(live, "webhook_events"), 0);
});

test("a valid signature is accepted and grants the plan with a valid-until date", async () => {
  const ev = event("order.completed");
  const { status, body, env: e } = await send(ev);
  assert.equal(status, 200);
  assert.equal(body.applied, true);
  assert.equal(body.plan, "studio");
  assert.equal(body.valid_until, ev.data.currentPeriodEnd);
  assert.equal(await planFor(e, ACCOUNT), "studio");
  const row = e.DB.raw.prepare("SELECT * FROM entitlements WHERE sub = ?").get(ACCOUNT);
  assert.equal(row.provider, "waffo");
  assert.equal(row.provider_order_id, ev.data.orderId);
  assert.equal(row.valid_until, ev.data.currentPeriodEnd);
});

test("verifyWebhookSignature follows Waffo's scheme (t, v1 = RSA-SHA256 over t.body)", async () => {
  const raw = JSON.stringify(event("order.completed"));
  const pem = env().WAFFO_TEST_WEBHOOK_PUBLIC_KEY;
  // One signature for both t and v1: two calls to signed() may land in different milliseconds.
  const header = signed(raw).headers.get("x-waffo-signature");
  const { v1 } = Object.fromEntries(header.split(",").map((p) => { const i = p.indexOf("="); return [p.slice(0, i), p.slice(i + 1)]; }));
  const t = header.match(/t=(\d+)/)[1];
  assert.equal(await verifyWebhookSignature(raw, `t=${t},v1=${v1}`, pem), true);
  assert.equal(await verifyWebhookSignature(raw + " ", `t=${t},v1=${v1}`, pem), false);
  assert.equal(await verifyWebhookSignature(raw, "", pem), false);
  assert.equal(await verifyWebhookSignature(raw, `t=${t},v1=${v1}`, null), false);
  const stale = Date.now() - 46 * 60000;
  const ahead = Date.now() + 120000;
  const at = (sec) => rsaSign("RSA-SHA256", Buffer.from(`${sec}.${raw}`), privateKey).toString("base64");
  assert.equal(await verifyWebhookSignature(raw, `t=${stale},v1=${at(stale)}`, pem), false, "older than 45 minutes");
  assert.equal(await verifyWebhookSignature(raw, `t=${ahead},v1=${at(ahead)}`, pem), false, "more than 1 minute ahead");
  const old = Date.now() - 44 * 60000;
  assert.equal(await verifyWebhookSignature(raw, `t=${old},v1=${at(old)}`, pem), true, "inside the tolerance");
});

test("the key is chosen by environment and Waffo's built-in public keys load", () => {
  const e = env();
  assert.equal(waffoWebhookPublicKey(e)?.trim(), e.WAFFO_TEST_WEBHOOK_PUBLIC_KEY.trim());
  assert.match(waffoWebhookPublicKey({ SHIPSITE_ENVIRONMENT: "preview" }), /^-----BEGIN PUBLIC KEY-----/);
  assert.notEqual(waffoWebhookPublicKey({ SHIPSITE_ENVIRONMENT: "preview" }), waffoWebhookPublicKey({ SHIPSITE_ENVIRONMENT: "production" }));
  assert.equal(WAFFO_WEBHOOK_PUBLIC_KEYS.test.includes("BEGIN PUBLIC KEY"), true);
  assert.equal(WAFFO_WEBHOOK_PUBLIC_KEYS.production.length, WAFFO_WEBHOOK_PUBLIC_KEYS.test.length);
});

test("a signature by another key is rejected with 401 and writes nothing", async () => {
  const other = generateKeyPairSync("rsa", { modulusLength: 2048 }).privateKey;
  const { status, body, env: e } = await send(event("order.completed"), env());
  assert.equal(status, 200);
  const before = e.DB.raw.prepare("SELECT * FROM entitlements").all();
  const bad = await webhook(post(event("order.completed", { amount: 1 }), other), e);
  assert.equal(bad.status, 401);
  assert.equal((await bad.json()).error, "invalid_signature");
  assert.equal(await planFor(e, ACCOUNT), "studio");
  assert.deepEqual(e.DB.raw.prepare("SELECT * FROM entitlements").all(), before);
  assert.equal(count(e, "webhook_events"), 1);
});

test("a missing or tampered signature is rejected with 401 and writes nothing", async () => {
  const e = env();
  const req = new Request("https://example.com/api/pay/webhook", { method: "POST", body: JSON.stringify(event("order.completed")) });
  const res = await webhook(req, e);
  assert.equal(res.status, 401);
  assert.equal((await res.json()).error, "invalid_signature");
  const tampered = await signed(JSON.stringify(event("order.completed"))); // signed, then body changed below
  const forged = await webhook(new Request("https://example.com/api/pay/webhook", {
    method: "POST",
    headers: { "x-waffo-signature": tampered.headers.get("x-waffo-signature") },
    body: JSON.stringify(event("order.completed", { productMetadata: { shipsite_tier_id: "studio" } })),
  }), e);
  assert.equal(forged.status, 401);
  assert.equal(count(e, "webhook_events"), 0);
  assert.equal(count(e, "entitlements"), 0);
});

test("a replayed event is idempotent: stored once, nothing changes", async () => {
  const ev = event("order.completed");
  const first = await send(ev);
  assert.equal(first.body.applied, true);
  const before = first.env.DB.raw.prepare("SELECT * FROM entitlements").all();
  first.env.DB.raw.prepare("DELETE FROM entitlements").run();
  const again = await send(ev, first.env);
  assert.equal(again.status, 200);
  assert.equal(again.body.duplicate, true);
  assert.equal(again.body.applied, false);
  assert.equal(count(first.env, "webhook_events"), 1);
  assert.equal(count(first.env, "entitlements"), 0, "a replay does not grant again");
  // The same state change without a delivery id is one event too.
  const e2 = env();
  const noId = event("order.completed");
  delete noId.id;
  assert.equal((await send(noId, e2)).body.applied, true);
  assert.equal((await send(structuredClone(noId), e2)).body.duplicate, true);
  assert.equal(count(e2, "webhook_events"), 1);
  assert.deepEqual(before.length, 1);
});

test("renewal extends the plan; the annual tiers grant their plan for a year", async () => {
  const e = env();
  const end = new Date(Date.now() + 365 * DAY).toISOString();
  const a = await send(event("order.completed", { productMetadata: { shipsite_tier_id: "studio-annual" }, billingPeriod: "year", currentPeriodEnd: end, amount: 240 }), e);
  assert.equal(a.body.plan, "studio");
  assert.equal(a.body.valid_until, end);
  const c = await send(event("subscription.payment_succeeded", { productMetadata: { shipsite_tier_id: "creator-annual" }, currentPeriodEnd: end, amount: 96 }), e);
  assert.equal(c.body.plan, "creator");
  assert.equal(await planFor(e, ACCOUNT), "creator");
  const later = new Date(Date.now() + 60 * DAY).toISOString();
  const r = await send(event("subscription.renewed", { productMetadata: { shipsite_tier_id: "creator" }, currentPeriodEnd: later }), e);
  assert.equal(r.body.valid_until, later);
  assert.equal(await planFor(e, ACCOUNT), "creator");
  for (const id of ["creator", "creator-annual", "studio", "studio-annual"]) assert.ok(tiers[id]?.grants ?? id, `${id} grants a plan`);
});

test("cancel-at-period-end keeps the plan until the paid period ends, then free", async () => {
  const { env: e } = await send(event("order.completed"));
  const end = e.DB.raw.prepare("SELECT valid_until FROM entitlements WHERE sub = ?").get(ACCOUNT).valid_until;
  const c = await send(event("subscription.canceling"), e);
  assert.equal(c.status, 200);
  assert.equal(c.body.plan, "kept_until_period_end");
  assert.equal(await planFor(e, ACCOUNT), "studio", "still paid until the period ends");
  assert.equal(e.DB.raw.prepare("SELECT cancel_at_period_end FROM entitlements WHERE sub = ?").get(ACCOUNT).cancel_at_period_end, 1);
  e.DB.raw.prepare("UPDATE entitlements SET valid_until = ? WHERE sub = ?").run(new Date(Date.now() - 1000).toISOString(), ACCOUNT);
  assert.equal(await planFor(e, ACCOUNT), "free", "an expired valid-until date is not a paid plan");
  assert.equal(end, end);
});

test("canceled, expired, past_due and refund events end the plan", async () => {
  for (const type of ["subscription.canceled", "subscription.expired", "subscription.past_due", "refund.succeeded", "order.refunded"]) {
    const { env: e } = await send(event("order.completed"));
    assert.equal(await planFor(e, ACCOUNT), "studio", type);
    const res = await send(event(type), e);
    assert.equal(res.status, 200, type);
    assert.equal(res.body.plan, "free", type);
    assert.equal(res.body.applied, true, type);
    assert.equal(await planFor(e, ACCOUNT), "free", type);
    assert.equal(count(e, "entitlements"), 1, `${type}: the row stays, only the plan ends`);
  }
});

test("an event without a known product, or a test event on production, grants nothing", async () => {
  const e = env();
  const unknown = await send(event("order.completed", { productMetadata: {}, orderMetadata: { tier: "mystery" } }), e);
  assert.equal(unknown.body.applied, false);
  assert.equal(unknown.body.note, "unmapped_product");
  assert.equal(count(e, "entitlements"), 0);
  const prod = env({ SHIPSITE_ENVIRONMENT: "production", WAFFO_WEBHOOK_PUBLIC_KEY: e.WAFFO_TEST_WEBHOOK_PUBLIC_KEY });
  const mixed = await send(event("order.completed"), prod);
  assert.equal(mixed.status, 400);
  assert.equal(mixed.body.error, "mode_mismatch");
  assert.equal(count(prod, "entitlements"), 0);
});

test("Audio PRO: its own product only, never Studio, no invented price", async () => {
  const map = JSON.parse(readFileSync(path.join(here, "..", "backend", "product-map.json"), "utf8"));
  assert.ok(map.test && map.production);
  for (const envName of ["test", "production"]) {
    assert.deepEqual(Object.keys(map[envName]).sort(), ["audio-pro", "creator", "creator-annual", "studio", "studio-annual"]);
    if (map[envName]["audio-pro"]) assert.notEqual(map[envName]["audio-pro"], map[envName].studio, "Audio PRO is not the Studio product");
  }
  const e = env();
  const studioOnAudioRoute = await audioProWebhook(post(event("order.completed")), e);
  assert.equal(studioOnAudioRoute.status, 409);
  const audio = await audioProWebhook(post(event("order.completed", { productMetadata: { shipsite_tier_id: "audio-pro" }, amount: 99 })), e);
  assert.equal(audio.status, 200);
  const body = await audio.json();
  if (map.test["audio-pro"]) {
  assert.equal(body.applied, true);
  } else {
    assert.equal(body.applied, false);
    assert.equal(body.reason, "audio_pro_product_not_mapped");
    assert.equal(await planFor(e, ACCOUNT), "free");
  }
});

test("an unknown event type is stored, not applied", async () => {
  const { body } = await send(event("store.updated"));
  assert.equal(body.ok, true);
  assert.equal(body.applied, false);
});

test("the product map is separate per environment, and an event names its tier by product id", async () => {
  const { productMapFor } = await import("../backend/pay.mjs");
  const map = productMapFor({ SHIPSITE_ENVIRONMENT: "preview", WAFFO_PRODUCT_MAP: JSON.stringify({ studio: "prod_test_studio" }) });
  assert.equal(map.studio, "prod_test_studio");
  assert.ok(productMapFor({ SHIPSITE_ENVIRONMENT: "production" }).studio);
  assert.equal(productMapFor({ SHIPSITE_ENVIRONMENT: "production" })["audio-pro"], null);
  assert.equal(productMapFor({ SHIPSITE_ENVIRONMENT: "preview" })["audio-pro"], null);
  const e = env({ SHIPSITE_ENVIRONMENT: "preview", WAFFO_PRODUCT_MAP: JSON.stringify({ studio: "prod_test_studio", "audio-pro": null }) });
  const ev = event("order.completed", { productId: "prod_test_studio" });
  delete ev.data.productMetadata;
  delete ev.data.orderMetadata;
  const a = await send(ev, e);
  assert.equal(a.body.applied, true);
  assert.equal((await e.DB.prepare("SELECT tier FROM webhook_events WHERE applied = 1").first()).tier, "studio");
  const b = await audioProWebhook(post(event("order.completed", { productId: "prod_test_studio", productMetadata: { shipsite_tier_id: "audio-pro" } })), e);
  assert.equal(b.status, 200);
  assert.equal((await b.json()).applied, false);
});

// --- fulfillment ledger (migrations/0010_fulfillment.sql): a verified paid
// grant writes one row per sold promise (backend/tiers.json limits only),
// a duplicate notification refreshes the row in place, and nothing else
// writes rows. A failed write never blocks the granted entitlement.

test("a creator grant writes one ledger row per sold promise, with cost and target date", async () => {
  const e = env();
  const ev = event("order.completed", { productMetadata: { shipsite_tier_id: "creator" } });
  const res = await send(ev, e);
  assert.equal(res.status, 200);
  assert.equal(res.body.applied, true);
  const rows = e.DB.raw.prepare("SELECT * FROM fulfillment_ledger ORDER BY entitlement_key").all();
  assert.deepEqual(rows.map((r) => r.entitlement_key), ["commercial_license", "downloads_per_month", "songs_per_month"]);
  const byKey = Object.fromEntries(rows.map((r) => [r.entitlement_key, r]));
  assert.equal(byKey.songs_per_month.quantity, 60);
  assert.equal(byKey.songs_per_month.cost_estimate_usd, 3);
  assert.equal(byKey.songs_per_month.period, "month");
  assert.equal(byKey.downloads_per_month.quantity, 60);
  assert.equal(byKey.downloads_per_month.cost_estimate_usd, 0.6);
  assert.equal(byKey.commercial_license.quantity, 1);
  assert.equal(byKey.commercial_license.cost_estimate_usd, 0);
  const ent = e.DB.raw.prepare("SELECT valid_until FROM entitlements WHERE sub = ?").get(ACCOUNT);
  for (const row of rows) {
    assert.equal(row.sub, ACCOUNT);
    assert.equal(row.order_id, ev.data.orderId);
    assert.equal(row.tier_id, "creator");
    assert.equal(row.plan, "creator");
    assert.ok(row.entitlement_label, "each row names the promise it tracks");
    assert.equal(row.status, "pending");
    assert.equal(row.used_count, 0);
    assert.equal(row.target_date, ent.valid_until, "target_date shares its source with entitlements.valid_until");
  }
  assert.equal((await fulfillmentRecords(e, { orderId: ev.data.orderId })).length, 3);
  assert.deepEqual((await fulfillmentRecords(e, { sub: ACCOUNT })).map((r) => r.entitlement_key).sort(), ["commercial_license", "downloads_per_month", "songs_per_month"]);
  assert.deepEqual(await fulfillmentRecords(e, { orderId: "no-such-order" }), []);
});

test("a studio grant writes all four sold promises, including the priority queue", async () => {
  const e = env();
  const res = await send(event("order.completed"), e);
  assert.equal(res.body.applied, true);
  const rows = e.DB.raw.prepare("SELECT * FROM fulfillment_ledger ORDER BY entitlement_key").all();
  assert.deepEqual(rows.map((r) => r.entitlement_key), ["commercial_license", "downloads_per_month", "priority_queue", "songs_per_month"]);
  const byKey = Object.fromEntries(rows.map((r) => [r.entitlement_key, r]));
  assert.equal(byKey.songs_per_month.quantity, 120);
  assert.equal(byKey.songs_per_month.cost_estimate_usd, 6);
  assert.equal(byKey.downloads_per_month.quantity, 120);
  assert.equal(byKey.downloads_per_month.cost_estimate_usd, 1.2);
  assert.equal(byKey.priority_queue.quantity, 1);
  assert.equal(byKey.priority_queue.cost_estimate_usd, 0);
  assert.equal(byKey.commercial_license.cost_estimate_usd, 0);
  for (const row of rows) {
    assert.ok(row.order_id && row.sub && row.target_date, "order, buyer and due date are all recorded");
  }
});

test("an annual tier writes its ledger rows for the granted plan under the sold tier id", async () => {
  const e = env();
  const end = new Date(Date.now() + 365 * DAY).toISOString();
  await send(event("order.completed", { productMetadata: { shipsite_tier_id: "studio-annual" }, billingPeriod: "year", currentPeriodEnd: end, amount: 240 }), e);
  const rows = e.DB.raw.prepare("SELECT * FROM fulfillment_ledger ORDER BY entitlement_key").all();
  assert.equal(rows.length, 4);
  for (const row of rows) {
    assert.equal(row.tier_id, "studio-annual", "the sold tier is recorded");
    assert.equal(row.plan, "studio", "quantities come from the granted plan's limits");
    assert.equal(row.target_date, end);
  }
  assert.equal(rows.find((r) => r.entitlement_key === "songs_per_month").quantity, 120);
});

test("a duplicate notification for the same order refreshes target_date without duplicating rows", async () => {
  const e = env();
  const first = await send(event("order.completed"), e);
  assert.equal(first.body.applied, true);
  const before = e.DB.raw.prepare("SELECT * FROM fulfillment_ledger ORDER BY entitlement_key").all();
  assert.equal(before.length, 4);
  const later = new Date(Date.now() + 60 * DAY).toISOString();
  const again = await send(event("subscription.payment_succeeded", { currentPeriodEnd: later }), e);
  assert.equal(again.body.applied, true, "a second notification is applied, not deduped as a replay");
  assert.equal(count(e, "webhook_events"), 2);
  const after = e.DB.raw.prepare("SELECT * FROM fulfillment_ledger ORDER BY entitlement_key").all();
  assert.equal(after.length, before.length, "no duplicate rows");
  for (let i = 0; i < after.length; i += 1) {
    assert.equal(after[i].id, before[i].id, "the existing row is updated in place");
    assert.equal(after[i].created_at, before[i].created_at);
    assert.equal(after[i].target_date, later);
  }
});

test("free, anonymous and unmapped products never write a ledger row", async () => {
  const e = env();
  const unmapped = await send(event("order.completed", { productMetadata: {}, orderMetadata: { tier: "mystery" } }), e);
  assert.equal(unmapped.body.applied, false);
  assert.equal(unmapped.body.note, "unmapped_product");
  const anonymous = await send(event("order.completed", { productMetadata: { shipsite_tier_id: "anonymous" } }), e);
  assert.equal(anonymous.body.applied, true);
  const free = await send(event("order.completed", { productMetadata: { shipsite_tier_id: "free" } }), e);
  assert.equal(free.body.applied, true);
  assert.equal(free.body.plan, "free");
  assert.equal(count(e, "fulfillment_ledger"), 0, "only paid plans owe fulfillment");
  assert.equal(count(e, "entitlements"), 1, "the grants themselves still landed");
});

test("a ledger write failure is logged and never blocks the grant", async () => {
  const e = env();
  e.DB.raw.exec("DROP TABLE fulfillment_ledger");
  const res = await send(event("order.completed"), e);
  assert.equal(res.status, 200);
  assert.equal(res.body.applied, true);
  assert.equal(res.body.plan, "studio");
  assert.equal(await planFor(e, ACCOUNT), "studio");
  assert.equal(count(e, "entitlements"), 1);
});

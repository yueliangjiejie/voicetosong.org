// PRO entitlement: a cancelled or refunded order must not keep the paid plan.
// Run: node --test checks/entitlement.test.mjs   (no network, no keys)
import { test } from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { createHmac } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { webhook, applyBillingEvent, verifyWebhookSignature } from "../backend/pay.mjs";
import { planFor } from "../backend/store.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));

// A stand-in for the D1 binding over node:sqlite: prepare().bind().run()/first().
function fakeDb() {
  const d = new DatabaseSync(":memory:");
  const dir = path.join(here, "..", "migrations");
  for (const f of readdirSync(dir).filter((n) => n.endsWith(".sql")).sort()) {
    d.exec(readFileSync(path.join(dir, f), "utf8"));
  }
  const stmt = (sql) => ({
    bind: (...a) => ({ run: async () => d.prepare(sql).run(...a), first: async () => d.prepare(sql).get(...a) ?? null, all: async () => d.prepare(sql).all(...a) }),
    run: async (...a) => d.prepare(sql).run(...a),
    first: async (...a) => d.prepare(sql).get(...a) ?? null,
    all: async (...a) => d.prepare(sql).all(...a),
  });
  return { prepare: stmt, batch: async (s) => Promise.all(s.map((x) => x.run())) };
}

const KEY = "test-webhook-key";
function signedRequest(event) {
  const raw = JSON.stringify(event);
  const t = String(Date.now());
  const v1 = createHmac("sha256", KEY).update(`${t}.${raw}`).digest("hex");
  return new Request("https://example.test/api/pay/webhook", { method: "POST", body: raw, headers: { "x-waffo-signature": `t=${t},v1=${v1}` } });
}
const send = (env, event) => applyBillingEvent(env, event);
const respond = async (env, event) => { const r = await applyBillingEvent(env, event); return { status: r.error ? 400 : 200 }; };

test("a purchase grants the plan; a cancellation or a refund takes it back", async () => {
  const env = { DB: fakeDb(), WAFFO_WEBHOOK_KEY: KEY };
  await send(env, { type: "purchase", account: "user_1", tier: "creator", subscription_id: "sub_1" });
  assert.equal(await planFor(env, "user_1"), "creator");
  assert.equal(await planFor(env, "user_2"), "free");

  const r = await respond(env, { type: "subscription_cancelled", account: "user_1" });
  assert.equal(r.status, 200);
  assert.equal(await planFor(env, "user_1"), "free", "a cancelled order keeps no PRO");
});

test("a refund that names only the subscription id drops the plan too", async () => {
  const env = { DB: fakeDb(), WAFFO_WEBHOOK_KEY: KEY };
  await send(env, { type: "subscription_started", account: "user_3", tier: "studio", subscription_id: "sub_3" });
  assert.equal(await planFor(env, "user_3"), "studio");
  const r = await respond(env, { type: "refund", subscription_id: "sub_3" });
  assert.equal(r.status, 200);
  assert.equal(await planFor(env, "user_3"), "free", "a refunded order keeps no PRO");
});

test("a cancel event that names neither account nor subscription changes nothing and says so", async () => {
  const env = { DB: fakeDb(), WAFFO_WEBHOOK_KEY: KEY };
  await send(env, { type: "purchase", account: "user_4", tier: "creator", subscription_id: "sub_4" });
  const r = await respond(env, { type: "subscription_cancelled" });
  assert.equal(r.status, 400);
  assert.equal(await planFor(env, "user_4"), "creator");
});

test("the webhook refuses a forged signature, and while sales are closed it answers sales_closed", async () => {
  const env = { DB: fakeDb(), WAFFO_WEBHOOK_KEY: KEY };
  const event = { type: "refund", account: "user_5" };
  const raw = JSON.stringify(event);
  assert.equal(verifyWebhookSignature(raw, "t=1,v1=bad", KEY), false);
  assert.equal(verifyWebhookSignature(raw, signedRequest(event).headers.get("x-waffo-signature"), KEY), true);
  const r = await webhook(new Request("https://example.test/api/pay/webhook", { method: "POST", body: raw, headers: { "x-waffo-signature": "t=1,v1=bad" } }), env);
  assert.equal(r.status, 503);
  assert.equal((await r.json()).error, "sales_closed");
});

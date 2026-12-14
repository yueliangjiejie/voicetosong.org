import test from "node:test";
import assert from "node:assert/strict";
import { handleApi, recordEntitlementUsage } from "../backend/api.mjs";

// Post-purchase entitlement usage events (付款后权益使用埋点). Every sold
// entitlement a paying user actually consumes must land in shipsite_events as
// an entitlement_usage row carrying the user id, the order id, the
// entitlement key and the action (song_generated / mp3_downloaded / export),
// so the fulfillment ledger can reconcile each sold promise as used or unused
// per order and user: a ledger row whose entitlement key never appears in a
// usage event is unused. The free and anonymous lanes must stay exactly as
// they were — same refusals, no events, no extra reads.

const jobId = "1".repeat(24);
const session = "shipsite_session=mock";
const in30days = () => new Date(Date.now() + 30 * 86400000).toISOString();

function fixture({ plan = "creator", validUntil = in30days(), orderId = "ord_test_1" } = {}) {
  const events = [];
  const job = { id: jobId, status: "done", owner_key: "user:mock", song_key: "song", style: "pop", shared: 0 };
  const entitlement = { plan, valid_until: validUntil, provider_order_id: orderId };
  const env = {
    SHIPSITE_ENVIRONMENT: "preview",
    DOWNLOAD_SIGNING_KEY: "x".repeat(32),
    DB: {
      prepare: (sql) => ({
        bind: (...args) => ({
          async first() {
            if (sql.includes("FROM shipsite_sessions")) {
              return { id: "s1", token_hash: "h", user_sub: "mock", user_email: "mock@voicetosong.test", expires_at: in30days() };
            }
            // The usage event's own entitlement read is the one carrying the order id.
            if (sql.includes("provider_order_id FROM entitlements")) return entitlement;
            if (sql.includes("FROM entitlements")) return { plan: entitlement.plan, valid_until: entitlement.valid_until };
            if (sql.includes("COUNT(")) return { n: 0 };
            if (sql.includes("FROM jobs WHERE id")) return job;
            throw Error("unexpected query: " + sql);
          },
          async run() {
            if (sql.includes("INSERT INTO shipsite_events")) events.push({ name: args[1], ...JSON.parse(args[3]) });
            else throw Error("unexpected write: " + sql);
          },
        }),
      }),
    },
  };
  const call = (path, cookie, method = "GET") => {
    const url = new URL(path, "https://example.test");
    return handleApi(new Request(url, { method, headers: { cookie, accept: "application/json" } }), env, url, {});
  };
  return { call, events, env };
}

const usageEvents = (events) => events.filter((e) => e.name === "entitlement_usage");

test("a paying user's MP3 download records one entitlement_usage with user, order and key", async () => {
  const { call, events } = fixture();
  const res = await call(`/api/generate/${jobId}/download`, session, "POST");
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.ok(body.url.includes("dl=1"));
  const usage = usageEvents(events);
  assert.equal(usage.length, 1);
  assert.deepEqual(usage[0], {
    name: "entitlement_usage",
    user_id: "mock",
    order_id: "ord_test_1",
    entitlement_key: "downloads_per_month",
    action: "mp3_downloaded",
    job_id: jobId,
    plan: "creator",
  });
});

test("the pre-existing export funnel event is kept beside the usage event", async () => {
  const { call, events } = fixture();
  const res = await call(`/api/generate/${jobId}/download`, session, "POST");
  assert.equal(res.status, 200);
  assert.ok(events.some((e) => e.name === "export" && e.job_id === jobId && e.plan === "creator"));
});

test("song_generated, mp3_downloaded and export stay distinguishable actions of one user and order", async () => {
  const { env, events } = fixture();
  await recordEntitlementUsage(env, "mock", jobId, "songs_per_month", "song_generated");
  await recordEntitlementUsage(env, "mock", jobId, "downloads_per_month", "mp3_downloaded");
  await recordEntitlementUsage(env, "mock", jobId, "downloads_per_month", "export");
  const usage = usageEvents(events);
  assert.deepEqual(
    usage.map((e) => `${e.entitlement_key}:${e.action}`),
    ["songs_per_month:song_generated", "downloads_per_month:mp3_downloaded", "downloads_per_month:export"],
  );
  for (const e of usage) {
    assert.equal(e.user_id, "mock");
    assert.equal(e.order_id, "ord_test_1");
    assert.equal(e.job_id, jobId);
  }
});

test("unused entitlements stay unused: a download leaves songs_per_month and the license with zero events", async () => {
  const { call, events } = fixture();
  const res = await call(`/api/generate/${jobId}/download`, session, "POST");
  assert.equal(res.status, 200);
  const keys = [...new Set(usageEvents(events).map((e) => e.entitlement_key))];
  assert.deepEqual(keys, ["downloads_per_month"]);
  // The other sold promises keep zero usage events: ledger row present, no
  // event of their key — that is what marks them unused.
  assert.ok(!keys.includes("songs_per_month"));
  assert.ok(!keys.includes("commercial_license"));
  assert.ok(!keys.includes("priority_queue"));
});

test("anonymous downloads stay refused and record nothing (free lane unchanged)", async () => {
  const { call, events } = fixture();
  const res = await call(`/api/generate/${jobId}/download`, "vts_anon=" + "a".repeat(32), "POST");
  assert.equal(res.status, 404);
  assert.equal(events.length, 0);
});

test("a signed-in free plan still gets 402 and records no usage", async () => {
  const { call, events } = fixture({ plan: "free" });
  const res = await call(`/api/generate/${jobId}/download`, session, "POST");
  assert.equal(res.status, 402);
  assert.equal(usageEvents(events).length, 0);
});

test("an expired paid period no longer counts usage (it is the free lane)", async () => {
  const { env, events } = fixture({ validUntil: new Date(Date.now() - 86400000).toISOString() });
  await recordEntitlementUsage(env, "mock", jobId, "songs_per_month", "song_generated");
  assert.equal(usageEvents(events).length, 0);
});

test("a grant without an order id still attributes the user", async () => {
  const { env, events } = fixture({ orderId: null });
  await recordEntitlementUsage(env, "mock", jobId, "downloads_per_month", "mp3_downloaded");
  const usage = usageEvents(events);
  assert.equal(usage.length, 1);
  assert.equal(usage[0].order_id, null);
  assert.equal(usage[0].user_id, "mock");
});

test("a missing user id emits nothing and reads nothing", async () => {
  const { env, events } = fixture();
  await recordEntitlementUsage(env, null, jobId, "downloads_per_month", "mp3_downloaded");
  assert.equal(events.length, 0);
});

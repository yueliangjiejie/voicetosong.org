import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { handleApi, recordEntitlementUsage } from "../backend/api.mjs";
import { recordFulfillment } from "../backend/store.mjs";

// node:sqlite (unflagged since Node 22.13, this repo's engine floor) backs
// the in-memory ledger write-back tests below; they are skipped, not failed,
// where the module is unavailable. The mock tests above run on any engine.
const { DatabaseSync } = await import("node:sqlite").catch(() => ({}));
const sqliteTest = DatabaseSync ? test : test.skip;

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
  const ledgerWrites = []; // accepted but not asserted here; the SQLite tests below cover the write-back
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
            else if (sql.includes("UPDATE fulfillment_ledger")) ledgerWrites.push({ sub: args[2], key: args[3], order_id: args[4] });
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
  return { call, events, ledgerWrites, env };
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

// --- fulfillment ledger write-back (in-memory SQLite) -------------------------
// The mock tests above pin the event stream; these run the shipped ledger
// schema (migrations/0010_fulfillment.sql) verbatim in an in-memory SQLite
// and assert the write-back end to end: a test order's purchase writes the
// sold promises (recordFulfillment, tiers.json limits only), a usage event
// moves the hit row off pending and counts the use, untouched promises stay
// pending, and each period's rows are updated only by their own order.

function d1(db) {
  return {
    prepare: (sql) => ({
      bind: (...args) => ({
        async first() {
          return db.prepare(sql).get(...args) ?? null;
        },
        async run() {
          const info = db.prepare(sql).run(...args);
          return { meta: { changes: Number(info.changes) || 0 } };
        },
        async all() {
          return { results: db.prepare(sql).all(...args) };
        },
      }),
    }),
  };
}

function ledgerEnv({ order = "ord_test_ledger_1" } = {}) {
  const db = new DatabaseSync(":memory:");
  db.exec("CREATE TABLE shipsite_events (id TEXT PRIMARY KEY, name TEXT, path TEXT, props TEXT, at TEXT, occurred_at TEXT)");
  db.exec(
    "CREATE TABLE entitlements (sub TEXT PRIMARY KEY, email TEXT, plan TEXT NOT NULL, provider TEXT, provider_order_id TEXT, valid_until TEXT, updated_at TEXT)",
  );
  // The shipped migration: the exact fulfillment_ledger schema in production.
  db.exec(readFileSync(new URL("../migrations/0010_fulfillment.sql", import.meta.url), "utf8"));
  db.prepare("INSERT INTO entitlements (sub, email, plan, provider, provider_order_id, valid_until, updated_at) VALUES (?, ?, ?, 'waffo', ?, ?, ?)")
    .run("mock", "mock@voicetosong.test", "creator", order, in30days(), new Date().toISOString());
  return { db, env: { DB: d1(db) } };
}

function ledgerRow(db, orderId, key) {
  return db.prepare("SELECT status, used_count, last_used_at FROM fulfillment_ledger WHERE order_id = ? AND entitlement_key = ?")
    .get(orderId, key);
}

const creatorGrant = { sub: "mock", orderId: "ord_test_ledger_1", tierId: "creator", plan: "creator", targetDate: in30days() };

sqliteTest("a purchase-then-use on a test order lands the event and moves the ledger row off pending", async () => {
  const { db, env } = ledgerEnv();
  const grant = await recordFulfillment(env, creatorGrant);
  assert.equal(grant.written, 3); // Creator's sold promises: songs, MP3 downloads, commercial license

  await recordEntitlementUsage(env, "mock", jobId, "downloads_per_month", "mp3_downloaded");

  const usage = db.prepare("SELECT props FROM shipsite_events WHERE name = 'entitlement_usage'").all();
  assert.equal(usage.length, 1);
  const props = JSON.parse(usage[0].props);
  assert.equal(props.user_id, "mock");
  assert.equal(props.order_id, "ord_test_ledger_1");
  assert.equal(props.entitlement_key, "downloads_per_month");
  assert.equal(props.action, "mp3_downloaded");

  const used = ledgerRow(db, "ord_test_ledger_1", "downloads_per_month");
  assert.equal(used.used_count, 1);
  assert.equal(used.status, "in_use");
  assert.ok(used.last_used_at);
});

sqliteTest("sold promises without a usage event keep pending / used_count 0 / no stamp", async () => {
  const { db, env } = ledgerEnv();
  await recordFulfillment(env, creatorGrant);
  await recordEntitlementUsage(env, "mock", jobId, "downloads_per_month", "mp3_downloaded");
  for (const key of ["songs_per_month", "commercial_license"]) {
    const row = ledgerRow(db, "ord_test_ledger_1", key);
    assert.equal(row.status, "pending");
    assert.equal(row.used_count, 0);
    assert.equal(row.last_used_at, null);
  }
});

sqliteTest("using the sold quantity up reads fulfilled exactly at used_count = quantity", async () => {
  const { db, env } = ledgerEnv();
  await recordFulfillment(env, creatorGrant);
  const sold = db.prepare("SELECT quantity FROM fulfillment_ledger WHERE order_id = ? AND entitlement_key = ?")
    .get("ord_test_ledger_1", "downloads_per_month").quantity;
  assert.equal(sold, 60);
  for (let i = 0; i < sold; i += 1) {
    await recordEntitlementUsage(env, "mock", jobId, "downloads_per_month", i === 0 ? "mp3_downloaded" : "export");
  }
  const done = ledgerRow(db, "ord_test_ledger_1", "downloads_per_month");
  assert.equal(done.used_count, sold);
  assert.equal(done.status, "fulfilled");
  const actions = [...new Set(db.prepare("SELECT props FROM shipsite_events WHERE name = 'entitlement_usage'").all().map((r) => JSON.parse(r.props).action))];
  assert.deepEqual(actions.sort(), ["export", "mp3_downloaded"]);
});

sqliteTest("a renewal period's usage updates only that period's ledger rows", async () => {
  const { db, env } = ledgerEnv({ order: "ord_test_ledger_2" });
  await recordFulfillment(env, { ...creatorGrant, orderId: "ord_test_ledger_1" });
  await recordFulfillment(env, { ...creatorGrant, orderId: "ord_test_ledger_2" });
  await recordEntitlementUsage(env, "mock", jobId, "downloads_per_month", "mp3_downloaded");
  const fresh = ledgerRow(db, "ord_test_ledger_2", "downloads_per_month");
  const prior = ledgerRow(db, "ord_test_ledger_1", "downloads_per_month");
  assert.equal(fresh.used_count, 1);
  assert.equal(fresh.status, "in_use");
  assert.equal(prior.used_count, 0);
  assert.equal(prior.status, "pending");
});

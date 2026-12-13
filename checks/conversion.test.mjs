import test from "node:test";
import assert from "node:assert/strict";
import { handleApi } from "../backend/api.mjs";

const guest = "a".repeat(32);
const jobId = "1".repeat(24);
function fixture() {
  const events = [];
  const job = { id: jobId, status: "done", owner_key: "anon:" + guest, song_key: "song", duration_seconds: 8, style: "pop" };
  let plan = "free";
  const env = {
    SHIPSITE_ENVIRONMENT: "preview", PAYMENT_MERCHANT_ID: "mock", DOWNLOAD_SIGNING_KEY: "x".repeat(32),
    DB: { prepare: sql => ({ bind: (...args) => ({
      async first() {
        if (sql.includes("FROM shipsite_sessions")) return { user_sub: "mock" };
        if (sql.includes("FROM entitlements")) return { plan };
        if (sql.includes("COUNT(")) return { n: 0 };
        if (sql.includes("FROM jobs WHERE id")) return job;
        throw Error(sql);
      },
      async run() {
        if (sql.includes("INSERT INTO shipsite_events")) events.push({ name: args[1], ...JSON.parse(args[3]) });
        if (sql.includes("UPDATE jobs SET shared")) job.shared = 1;
        assert.ok(!sql.includes("UPDATE jobs SET owner_key"));
      },
    }) }) },
  };
  const call = (path, cookie, method="GET") => {
    const url = new URL(path, "https://example.test");
    return handleApi(new Request(url, { method, headers: { cookie, accept: "text/html" } }), env, url, {});
  };
  return { call, events, job, setPlan: value => { plan = value; } };
}

test("sign-in resume counts one buy and one valid redirect, never a payment", async t => {
  const { call, events } = fixture();
  t.mock.method(globalThis, "fetch", async () => Response.json({checkoutUrl:"https://payment.invalid/mock"}));
  const first = await call("/api/pay/checkout?plan=creator&moment=result&variant=mp3", "vts_anon="+guest);
  assert.equal(first.status,302);
  const dest = new URL(first.headers.get("location"),"https://example.test").searchParams.get("return");
  assert.ok(dest.includes("resume=login"));
  assert.deepEqual(events.map(e=>e.name),["checkout_requested","checkout_login_required"]);
  const second = await call(dest,"shipsite_session=mock");
  assert.equal(second.status,302);
  assert.deepEqual(events.map(e=>e.name),["checkout_requested","checkout_login_required","checkout_started","checkout_opened"]);
  assert.equal(events[2].offer_id,"creator");
  assert.equal(events[2].moment,"result");
  assert.equal(events[2].plan_id,"creator");
});
test("failed checkout never reports a redirect", async t => {
  const { call, events } = fixture();
  t.mock.method(globalThis, "fetch", async () => Response.json({checkoutUrl:"invalid"}));
  assert.equal((await call("/api/pay/checkout?plan=creator","shipsite_session=mock")).status,502);
  assert.deepEqual(events.map(e=>e.name),["checkout_requested","checkout_error"]);
});
test("same browser keeps the finished guest song after sign-in, MP3 still requires payment", async () => {
  const { call, setPlan, job } = fixture();
  const path = "/api/generate/"+jobId, same = "shipsite_session=mock; vts_anon="+guest;
  assert.equal((await call(path,same)).status,200);
  assert.equal((await call(path+"/audio?stem=backing",same)).status,404);
  assert.equal((await call(path+"/download",same,"POST")).status,402);
  setPlan("creator");
  assert.equal((await call(path+"/download",same,"POST")).status,200);
  assert.equal((await call(path+"/download","shipsite_session=mock","POST")).status,404);
  assert.equal((await call(path+"/share","shipsite_session=mock; vts_anon="+"b".repeat(32),"POST")).status,404);
  job.status="working";
  assert.equal((await call(path,same)).status,404);
  job.status="done";
  job.owner_key="user:different";
  assert.equal((await call(path,same)).status,404);
});

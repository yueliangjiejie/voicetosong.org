import test from "node:test";
import assert from "node:assert/strict";
import { generateKeyPairSync } from "node:crypto";
import { handleApi } from "../backend/api.mjs";
import products from "../backend/product-map.json" with { type: "json" };

const merchant = "MER_" + "a".repeat(22);
const pem = generateKeyPairSync("rsa", { modulusLength: 2048 }).privateKey.export({ type: "pkcs8", format: "pem" });
function mockCheckout(t, token = "test-token") {
  const sessions = [];
  t.mock.method(globalThis, "fetch", async (url, init) => {
    assert.ok(init.headers["X-Signature"]);
    assert.equal(init.headers.Authorization, undefined);
    if (url.endsWith("/auth/issue-session-token")) return Response.json({ data: { token } });
    assert.ok(url.endsWith("/checkout/create-session"));
    sessions.push(JSON.parse(init.body));
    return Response.json({ data: { checkoutUrl: "https://payment.invalid/mock" } });
  });
  return sessions;
}
const guest = "a".repeat(32);
const jobId = "1".repeat(24);
function fixture(environment = "preview", returning = false) {
  const events = [];
  const job = { id: jobId, status: "done", owner_key: "anon:" + guest, song_key: "song", duration_seconds: 8, style: "pop" };
  let plan = "free";
  const env = {
    SHIPSITE_ENVIRONMENT: environment, PAYMENT_MERCHANT_ID: merchant, PAYMENT_PRIVATE_KEY: JSON.stringify(pem),
    PAYMENT_TEST_MERCHANT_ID: merchant, PAYMENT_TEST_PRIVATE_KEY: pem, DOWNLOAD_SIGNING_KEY: "x".repeat(32),
    DB: { prepare: sql => ({ bind: (...args) => ({
      async first() {
        if (sql.includes("FROM shipsite_sessions")) return { user_sub: "mock" };
        if (sql.includes("FROM entitlements") && sql.includes("provider = 'waffo'")) return returning ? { paid: 1 } : null;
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
  const call = (path, cookie, method="GET", headers={}) => {
    const url = new URL(path, "https://example.test");
    return handleApi(new Request(url, { method, headers: { cookie, accept: "text/html", ...headers } }), env, url, {});
  };
  return { call, events, job, setPlan: value => { plan = value; } };
}

test("checkout traffic separates browser gestures, automated fetches and unknown requests", async () => {
  const gesture = {"sec-fetch-user":"?1","sec-fetch-site":"same-origin","sec-fetch-mode":"navigate"};
  for (const [headers, traffic] of [[gesture,"interaction"],[{...gesture,"user-agent":"ExampleBot"},"automated"],[{"sec-purpose":"prefetch"},"automated"],[{},"unknown"]]) {
    const { call, events } = fixture();
    assert.equal((await call("/api/pay/checkout?plan=creator&moment=export", "vts_anon="+guest, "GET", headers)).status,302);
    assert.deepEqual(events.map(e=>e.traffic),[traffic,traffic]);
    assert.ok(events.every(e=>e.probe === Number(traffic==="automated")));
    assert.ok(events.every(e=>e.moment==="export" && !e.resumed && !("user-agent" in e)));
  }
});
test("sign-in resume counts one buy and one valid redirect, never a payment", async t => {
  const { call, events } = fixture();
  const sessions = mockCheckout(t);
  const first = await call("/api/pay/checkout?plan=creator&moment=result&variant=mp3", "vts_anon="+guest);
  assert.equal(first.status,302);
  const dest = new URL(first.headers.get("location"),"https://example.test").searchParams.get("return");
  assert.ok(dest.includes("resume=login"));
  assert.deepEqual(events.map(e=>e.name),["checkout_requested","checkout_login_required"]);
  const second = await call(dest,"shipsite_session=mock");
  assert.equal(second.status,302);
  assert.equal(sessions[0].promotionCode, undefined);
  assert.deepEqual(events.map(e=>e.name),["checkout_requested","checkout_login_required","checkout_started","checkout_opened"]);
  assert.deepEqual(events.map(e=>e.resumed),[false,false,true,true]);
  assert.equal(events[2].offer_id,"creator");
  assert.equal(events[2].moment,"result");
  assert.equal(events[2].plan_id,"creator");
});
test("only new production Creator monthly checkouts receive the first-period discount", async t => {
  const sessions = mockCheckout(t);
  for (const [plan, returning] of [["creator", false], ["creator", true], ["creator-annual", false], ["studio", false], ["studio-annual", false]]) {
    const { call } = fixture("production", returning);
    const res = await call("/api/pay/checkout?plan="+plan+"&moment=page&variant=default&resume=login","shipsite_session=mock");
    assert.equal(res.status, 302);
    assert.equal(res.headers.get("location"), "https://payment.invalid/mock#token=test-token");
    const session = sessions.at(-1);
    assert.equal(session.productId, products.production[plan]);
    assert.equal(session.withTrial, false);
    assert.equal(session.promotionCode, plan === "creator" && !returning ? "FSAKQZSD" : undefined);
  }
});
test("missing buyer token never reports a redirect", async t => {
  const { call, events } = fixture();
  mockCheckout(t, null);
  assert.equal((await call("/api/pay/checkout?plan=creator","shipsite_session=mock")).status,502);
  assert.deepEqual(events.map(e=>e.name),["checkout_requested","checkout_error"]);
});
test("failed checkout never reports a redirect", async t => {
  const { call, events } = fixture();
  t.mock.method(globalThis, "fetch", async () => Response.json({ errors: [{ message: "rejected" }] }, { status: 409 }));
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

test("browser events cannot count as verified payments or server results", async () => {
  const { events } = fixture();
  const url = new URL("https://example.test/api/_site/events");
  const db = {prepare: () => ({bind: (_,name) => ({ run: () => events.push(name) })})};
  for (const name of ["checkout_completed", "checkout_started", "checkout_refunded", "upload_accepted", "generation_succeeded", "task_complete", "clip_selected"]) {
    const request = new Request(url, {method: "POST", body: JSON.stringify({name, path:"/", props:{tool:"voice-to-song"}})});
    await handleApi(request, {DB:db}, url, {});
  }
  const local = new Request(url, {method: "POST", body: JSON.stringify({name:"task_complete",path:"/change-audio-pitch/"})});
  await handleApi(local, {DB:db}, url, {});
  assert.deepEqual(events, ["clip_selected", "task_complete"]);
});

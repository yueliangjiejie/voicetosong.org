import test from "node:test";
import assert from "node:assert/strict";
import { fixture, origin } from "./gift-fixture.mjs";
import products from "../backend/product-map.json" with { type: "json" };

async function browser(t) {
  const { env, db, api, provider, merchant } = await fixture();
  Object.assign(env, { GOOGLE_CLIENT_ID: "test", GOOGLE_CLIENT_SECRET: "test", PAYMENT_MERCHANT_ID: env.PAYMENT_TEST_MERCHANT_ID });
  t.mock.method(globalThis, "fetch", async (url, init) => {
    if (url === "https://oauth2.googleapis.com/token") {
      if (init.body.get("code") === "network") throw new Error("offline");
      return Response.json({ access_token: "test-token" });
    }
    if (url === "https://openidconnect.googleapis.com/v1/userinfo") return Response.json({ sub: "test-user", email: "test@example.invalid" });
    return provider(url, init);
  });
  const jar = new Map();
  async function visit(path) {
    const cookie = [...jar].map(([key, value]) => key+"="+value).join("; ");
    const res = await api(new Request(new URL(path, origin), { headers: { cookie, accept: "text/html" } }));
    for (const item of res.headers.getSetCookie()) {
      const [key, value] = item.split(";")[0].split("=");
      if (value) jar.set(key,value);
      else jar.delete(key);
    }
    return res;
  }
  async function start(path) {
    const res = await visit(path);
    return new URL(res.headers.get("location")).searchParams.get("state");
  }
  const callback = (state, result="code=ok") => visit("/api/auth/google/callback?state="+encodeURIComponent(state)+"&"+result);
  return { api, visit, start, callback, jar, db, merchant };
}

test("two sign-in tabs can each return to the selected checkout or gift", async t => {
  const { visit, start, callback, db, merchant } = await browser(t);
  const checkout = await visit("/api/pay/checkout?plan=creator-annual&moment=result&variant=mp3");
  const first = await start(checkout.headers.get("location"));
  const second = await start("/api/auth/google/start?return=%2Fmusic-gift%2F%23signed-in");
  const signed = await callback(first);
  assert.equal(signed.status,302);
  assert.equal(signed.headers.get("location"),"/api/pay/checkout?plan=creator-annual&moment=result&variant=mp3&resume=login");
  const redirect = await visit(signed.headers.get("location"));
  assert.equal(new URL(redirect.headers.get("location")).host,"checkout.example");
  assert.equal(merchant.length,1);
  assert.equal(merchant[0].params.productId,products.test["creator-annual"]);
  assert.equal((await callback(second)).headers.get("location"),"/music-gift/#signed-in");
  assert.equal((await callback(first)).status,400);
  const events = db.prepare("SELECT name, props FROM shipsite_events").all();
  assert.equal(events.filter(e=>e.name==="checkout_requested").length,1);
  assert.equal(events.filter(e=>e.name==="checkout_opened").length,1);
  assert.ok(!events.some(e=>e.name==="checkout_completed"));
  assert.ok(!JSON.stringify(events).includes(first));
});

test("cancel or token service failure offers a fresh login for the same plan",async t=>{
  const { visit, start, callback, merchant } = await browser(t);
  const launch = (await visit("/api/pay/checkout?plan=studio")).headers.get("location");
  for (const result of ["error=access_denied","code=network"]) {
    const response = await callback(await start(launch),result);
    const retry = (await response.text()).match(/href="(\/api\/auth\/google\/start[^"]+)"/);
    assert.ok(retry);
    assert.equal(new URL(retry[1],origin).searchParams.get("return"),new URL(launch,origin).searchParams.get("return"));
  }
  assert.equal(merchant.length,0);
});

test("missing session after a Google return does not send a visitor into a redirect loop", async t=>{
  const { visit, merchant } = await browser(t);
  const response = await visit("/api/pay/checkout?plan=creator&resume=login");
  assert.equal(response.headers.get("location"),null);
  assert.match(await response.text(),/cookies/i);
  assert.equal(merchant.length,0);
});


test("a previous release's login can finish, and missing cookies never create a session", async t => {
  const { jar, callback, db } = await browser(t);
  const state = "b".repeat(32);
  const before = db.prepare("SELECT count(*) n FROM shipsite_sessions").get().n;
  assert.equal((await callback(state)).status,400);
  assert.equal(db.prepare("SELECT count(*) n FROM shipsite_sessions").get().n,before);
  jar.set("vts_oauth",state);
  const res = await callback(state+"|/#take");
  assert.equal(res.headers.get("location"),"/#take");
  assert.equal(jar.has("vts_oauth"),false);
});

test("checkout retries redirect only to the site and do not count as a second buy", async t => {
  const { visit, start, callback, db, merchant } = await browser(t);
  const first = await visit("/api/pay/checkout?plan=studio-annual&moment=limit");
  const cancel = await callback(await start(first.headers.get("location")), "error=access_denied");
  const retry = (await cancel.text()).match(/href="(\/api\/auth\/google\/start[^"]+)"/)[1];
  const session = await callback(await start(retry));
  const checkout = await visit(session.headers.get("location"));
  assert.equal(checkout.status,302);
  assert.equal(merchant[0].params.productId,products.test["studio-annual"]);
  assert.equal(db.prepare("SELECT count(*) n FROM shipsite_events WHERE name='checkout_requested'").get().n,1);
  const state = await start("/api/auth/google/start?return="+encodeURIComponent("https://other.invalid/"));
  assert.equal((await callback(state)).headers.get("location"),"/");
});


test("header sign-in on Pricing returns to Pricing, without starting a purchase", async t => {
  const { api, callback, jar, merchant } = await browser(t);
  const res = await api(new Request(origin+"/api/auth/google/start", { headers: { referer: origin+"/pricing/" } }));
  const [key,value] = res.headers.get("set-cookie").split(";")[0].split("=");
  jar.set(key,value);
  const state = new URL(res.headers.get("location")).searchParams.get("state");
  assert.equal((await callback(state)).headers.get("location"),"/pricing/");
  assert.equal(merchant.length,0);
});

test("recording tab completion verifies the new session before asking to return", async t => {
  const { visit, start, callback, merchant, db } = await browser(t);
  const done = "/api/auth/google/complete";
  const missing = await visit(done);
  assert.equal(missing.status, 401);
  assert.match(await missing.text(), /Try Google sign-in again/);
  const state = await start("/api/auth/google/start?return="+encodeURIComponent(done));
  assert.equal((await callback(state)).headers.get("location"), done);
  const result = await visit(done);
  assert.equal(result.status, 200);
  assert.match(await result.text(), /original tab/);
  const events = db.prepare("SELECT props FROM shipsite_events WHERE name LIKE 'google_signin_%'").all();
  assert.equal(events.length, 2);
  const [startEvent, successEvent] = events.map(e => JSON.parse(e.props));
  assert.match(startEvent.flow, /^[0-9a-f]{20}$/);
  assert.equal(startEvent.flow, successEvent.flow);
  assert.ok(!JSON.stringify(events).includes(state));
  assert.equal(merchant.length, 0);
});

test("login reports distinguish clicks, automation and unclassified traffic without rejecting visitors", async t => {
  const { api, db } = await browser(t);
  const gesture = { "sec-fetch-user": "?1", "sec-fetch-mode": "navigate", "sec-fetch-site": "same-origin" };
  for (const headers of [gesture, { ...gesture, "user-agent": "HeadlessChrome" }, {"user-agent":"DotBot"}, {}, { ...gesture, "sec-fetch-site": "none" }]) {
    const res = await api(new Request(origin+"/api/auth/google/start", {headers}));
    assert.equal(res.status, 302);
  }
  const events = db.prepare("SELECT props FROM shipsite_events WHERE name='google_signin_started' ORDER BY rowid").all();
  assert.deepEqual(events.map(e => JSON.parse(e.props).traffic), ["interaction","automated","automated","unknown","unknown"]);
  assert.doesNotMatch(JSON.stringify(events), /HeadlessChrome|DotBot/);
  for (const name of ["google_signin_succeeded","google_signin_started","google_signin_failed","checkout_session_missing"]) {
    await api(new Request(origin+"/api/_site/events", {method:"POST",body:JSON.stringify({name})}));
    assert.equal(db.prepare("SELECT count(*) n FROM shipsite_events WHERE name=?").get(name).n, name==="google_signin_started" ? 5 : 0);
  }
});

test("changing plans after a Google cancellation opens only the new selection",async t=>{
  const {visit,start,callback,merchant}=await browser(t);
  const first=await visit("/api/pay/checkout?plan=studio-annual");
  const cancel=await callback(await start(first.headers.get("location")),"error=access_denied");
  assert.match(await cancel.text(),/Studio yearly/);
  assert.equal(merchant.length,0);
  const next=await visit("/api/pay/checkout?plan=creator");
  const session=await callback(await start(next.headers.get("location")));
  assert.equal((await visit(session.headers.get("location"))).status,302);
  assert.equal(merchant.length,1);
  assert.equal(merchant[0].params.productId,products.test.creator);
});

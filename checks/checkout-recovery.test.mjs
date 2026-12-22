import test from "node:test";
import assert from "node:assert/strict";
import {fixture, job, origin} from "./gift-fixture.mjs";

async function setup(t) {
  const {db,env,api,merchant,provider}=await fixture();
  Object.assign(env,{SHIPSITE_ENVIRONMENT:"production", PAYMENT_MERCHANT_ID:env.PAYMENT_TEST_MERCHANT_ID,
    PAYMENT_PRIVATE_KEY:env.PAYMENT_TEST_PRIVATE_KEY});
  t.mock.method(globalThis,"fetch",provider);
  const visit=(path,user="alice")=>api(new Request(new URL(path,origin),{headers:{
    accept:"text/html",cookie:"shipsite_session="+user,
  }}));
  const reminder=async user=>(await (await visit("/api/pay/recover",user)).json()).recover;
  const start="/api/pay/checkout?plan=creator&song="+job;
  return {db,merchant,visit,reminder,start};
}

test("expired provider link: a deliberate retry retains this buyer's song and first-month terms",async t=>{
  const {db,visit,merchant,reminder,start}=await setup(t);
  await visit(start);
  db.exec("DELETE FROM song_checkouts"); // Simulate the end of the provider and return windows.
  assert.equal(await reminder("bob"),null);
  const r=await reminder();
  assert.match(r.message,/3\.49.*9\.99/);
  assert.ok(r.checkout_url.includes("song="+job));
  assert.equal(merchant.length,1);
  assert.equal(await reminder(),null);
  assert.notEqual((await visit(r.checkout_url,"bob")).status,302);
  assert.equal((await visit(r.checkout_url)).status,302);
  assert.equal(merchant.length,2);
  assert.notEqual(merchant[0].params.metadata.receipt,merchant[1].params.metadata.receipt);
  assert.equal(db.prepare("SELECT job_id FROM song_checkouts").get().job_id,job);
});

test("a stale recovery card cannot start another subscription after payment",async t=>{
  const {db,visit,merchant,reminder,start}=await setup(t);
  await visit(start);
  const r=await reminder();
  db.exec("INSERT INTO entitlements(sub,plan,provider) VALUES('alice','creator','waffo')");
  await visit(r.checkout_url);
  await visit("/api/pay/checkout?plan=creator");
  assert.equal(merchant.length,1);
  assert.equal(await reminder(),null);
});

test("a deleted song, a different plan and an expired reminder cannot be silently substituted",async t=>{
  const {db,visit,merchant,reminder,start}=await setup(t);
  await visit(start);
  const r=await reminder();
  await visit(r.checkout_url.replace("plan=creator","plan=studio"));
  assert.equal(merchant.length,1);
  db.exec("UPDATE abandoned_checkouts SET expires_at='2020-01-01T00:00:00.000Z'");
  await visit(r.checkout_url);
  assert.equal(merchant.length,1);
  await visit(start);
  db.exec("DELETE FROM jobs");
  assert.equal(await reminder(),null);
});

test("returning buyers see the standard price, yearly renewals show the actual annual charge",async t=>{
  const {db,visit,reminder}=await setup(t);
  db.exec("INSERT INTO entitlements(sub,plan,provider) VALUES('alice','free','waffo')");
  await visit("/api/pay/checkout?plan=creator");
  const monthly=await reminder();
  assert.doesNotMatch(monthly.message,/3\.49/);
  assert.match(monthly.message,/9\.99/);
  assert.ok(!monthly.checkout_url.includes("song="));
  await visit("/api/pay/checkout?plan=creator-annual");
  assert.match((await reminder()).message,/96.*year/i);
});

test("a fresh session after guest sign-in does not inherit a second guest reminder",async t=>{
  const {api,env}=await fixture();
  const anon="c".repeat(32);
  const get=path=>api(new Request(origin+path,{headers:{cookie:"vts_anon="+anon,accept:"text/html"}}));
  assert.equal((await get("/api/pay/checkout?plan=creator")).status,302);
  assert.equal((await (await get("/api/pay/recover")).json()).recover,null);
});

test("two tabs get at most one reminder, and a double click cannot replay it",async t=>{
  const {visit,merchant,reminder,start}=await setup(t);
  await visit(start);
  const cards=(await Promise.all([reminder(),reminder()])).filter(Boolean);
  assert.equal(cards.length,1);
  assert.equal(cards[0].has_song,true);
  await Promise.all([visit(cards[0].checkout_url),visit(cards[0].checkout_url)]);
  assert.equal(new Set(merchant.map(m=>m.key)).size,1);
  assert.match(merchant[0].key,/^mp3-/);
  assert.equal((await visit(cards[0].checkout_url)).status,409);
});

test("a provider outage does not offer checkout, and a legacy record cannot invent a song",async t=>{
  const {db,visit,merchant,reminder,start}=await setup(t);
  const offline=t.mock.method(globalThis,"fetch",async()=>{throw new Error("offline");});
  assert.equal((await visit(start)).status,502);
  assert.equal(await reminder(),null);
  offline.mock.restore();
  db.exec("INSERT INTO abandoned_checkouts(owner_key,sub,plan,tier_id,created_at,updated_at,expires_at) VALUES('user:alice','alice','creator','creator','2026-01-01','2026-01-01','2099-01-01')");
  const r=await reminder();
  assert.equal(r.has_song,false);
  assert.ok(!r.checkout_url.includes('song='));
  assert.equal(merchant.length,0);
});

test("plan-only recovery stays with the signed-in buyer, even for two identical plans",async t=>{
  const {visit,merchant,reminder}=await setup(t);
  await visit("/api/pay/checkout?plan=creator");
  const alice=await reminder();
  await visit("/api/pay/checkout?plan=creator","bob");
  const bob=await reminder("bob");
  assert.equal((await visit(alice.checkout_url,"bob")).status,409);
  assert.equal(merchant.length,2);
  await Promise.all([visit(bob.checkout_url,"bob"),visit(bob.checkout_url,"bob")]);
  assert.ok(merchant.length>=3);
  assert.match(merchant[2].key,/^resume-/);
  assert.equal(new Set(merchant.slice(2).map(m=>m.key)).size,1);
});

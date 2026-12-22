import test from "node:test";
import assert from "node:assert/strict";
import {fixture, job, song, origin} from "./gift-fixture.mjs";
import {applyBillingEvent} from "../backend/pay.mjs";
import {readFileSync} from "node:fs";
import {putAudio} from "../backend/store.mjs";

const path="/api/generate/"+job;
async function setup(t) {
  const {api,env,merchant,provider,db}=await fixture();
  Object.assign(env,{DOWNLOAD_SIGNING_KEY:"t".repeat(32),PAYMENT_MERCHANT_ID:env.PAYMENT_TEST_MERCHANT_ID});
  db.exec("UPDATE jobs SET duration_seconds=35");
  t.mock.method(globalThis,"fetch",provider);
  const call=(url,body,user="alice")=>api(new Request(new URL(url,origin),{
    method:body?"POST":"GET",headers:{Cookie:"shipsite_session="+user,accept:"text/html","content-type":"application/json"},
    body:body?JSON.stringify(body):undefined}));
  async function checkout() {
    assert.equal((await call("/api/pay/checkout?plan=creator&song="+job)).status,302);
    const {metadata,successUrl}=merchant[0].params;
    assert.match(metadata.receipt,/^[a-f0-9]{32}$/);
    const returned=await call(successUrl);
    assert.equal(returned.headers.get("location"),"/#mp3="+metadata.receipt);
    assert.match((await call(successUrl+"&status=cancel")).headers.get("location"),/cancelled=1/);
    return metadata.receipt;
  }
  const pay=(receipt,overrides={})=>applyBillingEvent(env,{eventType:"order.completed",eventId:"test-order",mode:"test",
    data:{orderId:"order-A",orderMetadata:{account:"alice",tier:"creator",receipt,...overrides},chargedAmount:"9.99",currency:"USD"}});
  return {checkout,pay,db,call,env,merchant};
}

test("checkout return is bound to the original job, signed-in buyer and confirmed order", async t=>{
  const {checkout,pay,call,db}=await setup(t);
  const receipt=await checkout();
  const status=async()=> (await call("/api/pay/song",{receipt})).json();
  // A valid checkout can return long after the original one-hour window.
  db.prepare("UPDATE song_checkouts SET expires_at=expires_at-? WHERE receipt=?").run(24*3600000,receipt);
  assert.deepEqual(await status(),{id:job,state:"pending"});
  assert.equal((await call("/api/pay/song",{receipt},"bob")).status,404);
  assert.equal((await call(path+"/download",{receipt})).status,402);
  await pay(receipt);
  assert.deepEqual(await status(),{id:job,state:"paid"});
  assert.equal((await call(path+"/download",{receipt})).status,200);
  db.exec("UPDATE entitlements SET provider_order_id='other'");
  assert.notEqual((await status()).state,"paid");
  assert.notEqual((await call(path+"/download",{receipt})).status,200);
});

test("link issuance never counts usage and stale or unsigned download cannot deliver",async t=>{
  const {call,pay,db}=await setup(t);
  await pay();
  const {url}=await (await call(path+"/download",{})).json();
  assert.equal(db.prepare("SELECT count(*) n FROM shipsite_events WHERE name IN ('export','entitlement_usage')").get().n,0);
  assert.equal((await call(path+"/audio?stem=song&dl=1")).status,403);
  assert.equal((await call(url,undefined,"bob")).status,403);
  assert.equal((await call(url)).status,200);
  db.exec("UPDATE entitlements SET valid_until='2020-01-01'");
  assert.equal((await call(url)).status,403);
  db.exec("UPDATE entitlements SET valid_until=NULL,plan='free'");
  assert.equal((await call(url)).status,403);
  assert.equal((await call(path+"/audio?stem=song")).status,200);
});

test("complete audio acknowledgement counts once across retries",async t=>{
  const {call,pay,db,merchant}=await setup(t);
  await pay();
  for (let i=0;i<2;i++) {
    const {url}=await (await call(path+"/download",{})).json();
    const res=await call(url);
    assert.deepEqual(Buffer.from(await res.arrayBuffer()),song);
    const proof=res.headers.get("X-MP3-Receipt");
    const digest=res.headers.get("X-MP3-SHA256");
    assert.ok(proof);
    assert.equal((await call(url,{proof:"bad"})).status,403);
    assert.equal((await call(url,{proof,digest})).status,200);
  }
  assert.equal(db.prepare("SELECT used_count FROM fulfillment_ledger WHERE entitlement_key='downloads_per_month'").get().used_count,1);
  for(const name of ["export","entitlement_usage"]) assert.equal(db.prepare("SELECT count(*) n FROM shipsite_events WHERE name=?").get(name).n,1);
  assert.equal(merchant.length,0);
});

test("invalid files and missing chunks never produce a delivery",async t=>{
  const {call,pay,env,db}=await setup(t);
  await pay();
  const get=async()=>call((await (await call(path+"/download",{})).json()).url);
  db.exec("UPDATE audio_meta SET size=0");
  assert.equal((await get()).status,502);
  for(const bad of [song.slice(0,150),song.slice(0,song.length/2)]) {
    await putAudio(env,"song",bad,"audio/mpeg");
    assert.equal((await get()).status,502);
  }
  await putAudio(env,"song",song,"audio/mpeg");
  db.exec("DELETE FROM audio_chunks WHERE key='song'");
  assert.equal((await get()).status,502);
});


test("a repeat checkout returns to the paid song, a refund invalidates the old URL",async t=>{
  const {checkout,pay,call,env,merchant}=await setup(t);
  const receipt=await checkout();
  await pay(receipt);
  const retry=await call("/api/pay/checkout?plan=creator&song="+job);
  assert.equal(retry.headers.get("location"),"/#mp3="+receipt);
  assert.equal(merchant.length,1);
  const {url}=await (await call(path+"/download",{receipt})).json();
  assert.equal((await call(url)).status,200);
  await applyBillingEvent(env,{eventType:"refund.succeeded",eventId:"refund",mode:"test",
    data:{orderId:"order-A",orderMetadata:{account:"alice",tier:"creator"},refundedAmount:"9.99",currency:"USD"}});
  assert.equal((await call(url)).status,403);
  assert.equal((await call(path+"/download",{receipt})).status,402);
  assert.equal((await call(path+"/share",{})).status,200);
  assert.equal((await call(path+"/audio?stem=song",null,"bob")).status,200);
});

test("different MP3 lengths use their own job duration and stored bytes",async t=>{
  const {db,env,call,pay}=await setup(t);
  await pay();
  for(const [data,duration] of [[song,35],[readFileSync("public/sounds/demo-mix-6s.mp3"),6]]){
    db.prepare("UPDATE jobs SET duration_seconds=?").run(duration);
    await putAudio(env,"song",data,"audio/mpeg");
    const {url}=await (await call(path+"/download",{})).json();
    const res=await call(url);
    assert.equal(res.status,200);
    assert.deepEqual(Buffer.from(await res.arrayBuffer()),data);
  }
});

test("mismatched checkout metadata, failed signature, expired receipt and wrong song fail closed",async t=>{
  const {db,checkout,pay,call}=await setup(t);
  const receipt=await checkout();
  assert.equal((await pay(receipt,{account:"bob"})).status,409);
  assert.equal((await pay(receipt,{tier:"studio"})).status,409);
  assert.equal((await call(path+"/download",{receipt})).status,402);
  await pay(receipt);
  const other="f".repeat(24);
  db.prepare("INSERT INTO jobs(id,owner_key,status,style,song_key) VALUES(?,'user:alice','done','pop','other')").run(other);
  assert.equal((await call("/api/generate/"+other+"/download",{receipt})).status,402);
  const {url}=await (await call(path+"/download",{receipt})).json();
  assert.equal((await call(url.replace("sig=","sig=x"))).status,403);
  db.exec("UPDATE song_checkouts SET expires_at=0");
  assert.equal((await call("/api/pay/song",{receipt})).status,404);
});

test("guest song survives the Google sign-in return and requires the original browser",async t=>{
  const {db,call,merchant,pay}=await setup(t);
  const anon="d".repeat(32);
  db.prepare("UPDATE jobs SET owner_key=?").run("anon:"+anon);
  const start=await call("/api/pay/checkout?plan=creator&song="+job,null,"; vts_anon="+anon);
  const resume=new URL(start.headers.get("location"),origin).searchParams.get("return");
  assert.ok(resume.includes("song="+job));
  assert.equal((await call(resume)).status,404);
  const cookie="alice; vts_anon="+anon;
  assert.equal((await call(resume,null,cookie)).status,302);
  const {receipt}=merchant[0].params.metadata;
  await pay(receipt);
  assert.equal((await call("/api/pay/song",{receipt})).status,404);
  assert.equal((await call(path+"/download",{receipt},cookie)).status,200);
  assert.equal((await call(path+"/download",{receipt},"bob; vts_anon="+anon)).status,402);
});

test("existing plan code can be retried without re-redeeming or altering subscription",async t=>{
  const {call,db}=await setup(t);
  db.exec("INSERT INTO plan_codes(code,tier) VALUES('once','creator')");
  for(let n=0;n<2;n++) {
    const link=await call(path+"/download",{code:"once"});
    assert.equal(link.status,200);
    assert.equal((await call((await link.json()).url)).status,200);
  }
  assert.equal(db.prepare("SELECT count(*) n FROM entitlements WHERE sub='alice'").get().n,0);
});

test("concurrent requests for one song reuse the provider key but a different tier does not", async t=>{
  const {call,merchant,db}=await setup(t);
  const url="/api/pay/checkout?plan=creator&song="+job;
  const results=await Promise.all([call(url),call(url)]);
  assert.deepEqual(results.map(r=>r.status),[302,302]);
  assert.ok(merchant[0].key);
  assert.equal(merchant[0].key,merchant[1].key);
  assert.deepEqual(merchant[0].params,merchant[1].params);
  assert.equal(db.prepare("SELECT count(*) n FROM song_checkouts").get().n,1);
  await call("/api/pay/checkout?plan=studio-annual&song="+job);
  assert.notEqual(merchant[0].key,merchant[2].key);
});

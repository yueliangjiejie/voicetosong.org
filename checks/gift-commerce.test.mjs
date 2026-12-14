import test from "node:test";
import assert from "node:assert/strict";
import { fixture,job,song } from "./gift-fixture.mjs";

const id="a".repeat(32);
function gift(source=job){
  const form=new FormData();
  for(const [k,v] of Object.entries({source,to:"Mom",from:"Ellie",note:"Thank you",lyrics:"Rain\nSun"}))form.set(k,v);
  return form;
}

test("a gift belongs to one buyer and one verified payment, separate from subscriptions",async t=>{
  const {call,event,provider,merchant,db}=await fixture();
  t.mock.method(globalThis,"fetch",provider);
  assert.equal((await call("checkout",id,"",gift())).status,401);
  assert.equal((await call("checkout",id,"bob",gift())).status,404);
  assert.equal((await call("checkout",id,"alice",gift())).status,200);
  assert.equal((await call("checkout",id)).status,200);
  assert.equal(merchant[0].key,"gift_"+id);
  assert.deepEqual(merchant[0],merchant[1]);
  assert.equal((await call("download",id)).status,404);
  assert.equal((await event(id,{},undefined,false)).status,401);
  for(const bad of [{chargedAmount:"0.01"},{chargedAmount:"9.99"},{productId:"different"},{currency:"EUR"},{merchantProvidedBuyerIdentity:"bob"},{paymentStatus:"failed"}]){
    assert.equal((await (await event(id,bad)).json()).applied,false);
  }
  assert.equal((await (await call("status",id)).json()).state,"pending");
  assert.equal((await (await event(id)).json()).applied,true);
  assert.equal((await (await event(id)).json()).duplicate,true);
  assert.equal((await call("checkout",id)).status,409);
  assert.equal((await call("download",id,"bob")).status,404);
  const paid=await (await call("download",id)).formData();
  const token=paid.get("token");
  assert.equal(token.length,48);
  const opened=await (await call("open",token,"")).formData();
  assert.equal(opened.has("token"),false);
  assert.deepEqual(Buffer.from(await opened.get("song").arrayBuffer()),song);
  assert.equal((await call("revoke",id,"bob")).status,404);
  assert.equal((await call("revoke",id)).status,200);
  assert.equal((await call("open",token,"")).status,404);
  assert.equal((await call("download",id)).status,200);
  await event(id,{},"refund.succeeded");
  await event(id);
  assert.equal((await call("download",id)).status,404);
  assert.equal(db.prepare("SELECT count(*) n FROM entitlements").get().n,0);
});

test("closed sales, invalid files and expired links fail safely",async t=>{
  const {call,provider,env,db,event}=await fixture();
  t.mock.method(globalThis,"fetch",provider);
  env.GIFT_CHECKOUT_ENABLED="false";
  assert.equal((await call("checkout",id,"alice",gift())).status,503);
  env.GIFT_CHECKOUT_ENABLED="true";
  const upload=gift("upload");
  upload.set("song",new Blob(["bad"]),"song.mp3");
  assert.equal((await call("checkout",id,"alice",upload)).status,400);
  upload.set("song",new Blob([song]),"song.mp3");
  assert.equal((await call("checkout",id,"alice",upload)).status,200);
  await event(id);
  const token=(await (await call("download",id)).formData()).get("token");
  db.exec("UPDATE music_gifts SET expires=0");
  assert.equal((await call("open",token,"")).status,404);
  db.exec("DELETE FROM music_gifts WHERE expires<=0");
  assert.equal(db.prepare("SELECT count(*) n FROM gift_files").get().n,0);
});

test("a mismatched catalog price cannot create checkout, and the signed order stays isolated",async t=>{
  const {call,provider,merchant,event,db}=await fixture();
  let wrong=true;
  t.mock.method(globalThis,"fetch",async(url,init)=>{
    const result=await provider(url,init);
    if(wrong&&url.endsWith("/graphql")){
      const catalog=await result.json();
      catalog.data.onetimeProduct.prices[0].priceInfo.amount="9.99";
      return Response.json(catalog);
    }
    return result;
  });
  assert.equal((await call("checkout",id,"alice",gift("/music-gift/umbrella.mp3"))).status,503);
  assert.equal(merchant.length,0);
  wrong=false;
  assert.equal((await call("checkout",id)).status,200);
  db.exec("INSERT INTO entitlements(sub,plan,provider,updated_at) VALUES('alice','studio','waffo',datetime('now'))");
  await event(id);
  const order=await (await call("download",id)).formData();
  assert.equal(JSON.parse(order.get("details")).builtIn,true);
  await event(id,{},"order.refunded");
  assert.equal((await call("open",order.get("token"),"")).status,404);
  assert.equal(db.prepare("SELECT plan FROM entitlements WHERE sub='alice'").get().plan,"studio");
});

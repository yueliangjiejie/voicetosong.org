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

test("only a verified buyer can unlock two complete vocals and choose the shared take",async t=>{
  const {api,env,call,event,provider,merchant,db}=await fixture();
  Object.assign(env,{GIFT_SINGING_ENABLED:"true",MAGENTA_BACKING_URL:"https://bridge.example",MAGENTA_BRIDGE_TOKEN:"test"});
  const second=Buffer.from(song);
  second[second.length-3]^=1;
  t.mock.method(globalThis,"fetch",async(url,init)=>String(url).includes("bridge.example")
    ? new Response(JSON.parse(init.body).version?second:song,{headers:{"Content-Type":"audio/mpeg"}}):provider(url,init));
  const clips=[];
  const choice=new FormData();choice.set("selected","1");
  for(const version of [0,1]){
    const preview=await api(new Request("https://voicetosong.org/api/gifts/sing",{method:"POST",
      headers:{Origin:"https://voicetosong.org","X-Gift-Id":"e".repeat(32),"Content-Type":"application/json"},
      body:JSON.stringify({lyrics:"Rain\nSun",style:"warm",version})}));
    assert.equal(preview.status,200);
    const bytes=await preview.arrayBuffer();
    const {mp3Duration}=await import("../backend/validate.mjs");
    assert.ok(bytes.byteLength<song.length && mp3Duration(bytes).seconds<=15);
    clips.push(preview.headers.get("X-Gift-Preview"));
  }
  const form=gift("vocals");
  form.set("invite","1");
  form.set("clips",JSON.stringify([clips[0],"6".repeat(64)]));
  assert.equal((await call("checkout",id,"alice",form)).status,410);
  form.set("clips",JSON.stringify([clips[0],clips[0]]));
  assert.equal((await call("checkout",id,"alice",form)).status,400);
  form.set("clips",JSON.stringify(clips));
  form.set("lyrics","Other words");
  assert.equal((await call("checkout",id,"alice",form)).status,400);
  assert.equal(merchant.length,0);
  form.set("lyrics","Rain\nSun");
  form.set("clips",JSON.stringify([...clips].reverse()));
  const otherOrder="d".repeat(32);
  assert.equal((await call("checkout",otherOrder,"alice",form)).status,200);
  await event(otherOrder);
  const picked=await (await call("download",otherOrder)).formData();
  assert.equal(JSON.parse(picked.get("details")).selected,1);
  assert.deepEqual(Buffer.from(await picked.get("song").arrayBuffer()),second);
  form.set("clips",JSON.stringify(clips));
  assert.equal((await call("checkout",id,"alice",form)).status,200);
  assert.equal((await call("download",id)).status,404);
  assert.equal((await call("choose",id,"alice",choice)).status,404);
  db.prepare("DELETE FROM music_gifts WHERE state='preview'").run();
  assert.equal((await (await event(id)).json()).applied,true);
  const paid=await (await call("download",id)).formData();
  assert.deepEqual(Buffer.from(await paid.get("song").arrayBuffer()),song);
  assert.deepEqual(Buffer.from(await paid.get("alternate").arrayBuffer()),second);
  const token=paid.get("token");
  assert.equal((await call("choose",id,"bob",choice)).status,404);
  assert.equal((await call("choose",id,"alice",choice)).status,200);
  choice.set("times","[0,99]");
  assert.equal((await call("choose",id,"alice",choice)).status,400);
  choice.set("times","[0.7,3.5]");
  assert.equal((await call("choose",id,"alice",choice)).status,200);
  const voice=new Blob([song.subarray(0,80000)],{type:"audio/mpeg"});
  assert.equal((await call("reply",token,"",voice)).status,200);
  assert.equal((await call("reply-audio",id,"bob")).status,404);
  assert.equal((await call("reply-audio",id)).status,200);
  const received=await (await call("open",token,"")).formData();
  assert.deepEqual(JSON.parse(received.get("details")).times,[.7,3.5]);
  assert.equal(received.getAll("photo").length,0);
  assert.equal(received.has("alternate"),false);
  assert.deepEqual(Buffer.from(await received.get("song").arrayBuffer()),second);
  await event(id,{},"refund.succeeded");
  assert.equal((await call("open",token,"")).status,404);
  db.close();
});

import { test } from "node:test";
import assert from "node:assert/strict";
import { fixture, job, origin, song } from "./gift-fixture.mjs";

const id="b".repeat(32);
function card(source="/music-gift/bright.mp3"){
  const form=new FormData();
  for(const [key,value] of Object.entries({source,to:"Ari",from:"Jo",note:"Stay curious",lyrics:"We raced the rain\nWe missed the train",verse:"1"}))form.set(key,value);
  if(source==="upload")form.set("song",new Blob([song]),"demo.mp3");
  return form;
}

test("a signed-in editor still works when the gift schema is unavailable",async()=>{
  const {env,db,api}=await fixture();
  delete env.GIFT_CHECKOUT_ENABLED;
  db.exec("DROP TABLE gift_files; DROP TABLE music_gifts");
  const response=await api(new Request(origin+"/api/gifts/offer?mine",{headers:{Cookie:"shipsite_session=alice"}}));
  assert.equal(response.status,200);
  const info=await response.json();
  assert.equal(info.sharing,false);
  assert.equal(info.enabled,false);
  assert.deepEqual(info.orders,[]);
  db.close();
});

test("a guest can send a card, recover it and revoke it without granting a paid order",async()=>{
  const {env,db,api,call}=await fixture();
  delete env.GIFT_CHECKOUT_ENABLED;
  env.SHIPSITE_ENVIRONMENT="production";
  const create=await call("share",id,"",card());
  assert.equal(create.status,200);
  const {token}=await create.json();
  assert.match(token,/^[a-f0-9]{48}$/);
  const cookie=create.headers.get("set-cookie").split(";")[0];
  const owner=(op)=>api(new Request(origin+"/api/gifts/"+op,{method:"POST",headers:{Cookie:cookie,Origin:origin,"X-Gift-Id":id}}));
  const reopened=await api(new Request(origin+"/api/gifts/offer?mine",{headers:{Cookie:cookie}}));
  assert.equal((await reopened.json()).orders[0].id,id);
  const opened=await (await call("open",token,"")).formData();
  assert.equal(opened.has("token"),false);
  assert.ok(opened.get("song").size>300000);
  assert.deepEqual(JSON.parse(opened.get("details")).lines,["We raced the rain","We missed the train"]);
  assert.equal((await call("download",id,"")).status,401);
  assert.equal((await call("revoke",id,"bob")).status,404);
  assert.equal((await owner("download")).status,404);
  assert.equal((await owner("revoke")).status,200);
  assert.equal((await call("open",token,"")).status,404);
  assert.equal(db.prepare("SELECT count(*) n FROM gift_files").get().n,0);
  assert.equal(db.prepare("SELECT count(*) n FROM entitlements").get().n,0);
  db.close();
});

test("sharing cannot bypass a paid offer, preview isolation, source ownership, expiry or origin",async()=>{
  const {env,db,api,call}=await fixture();
  assert.notEqual((await call("share",id,"alice",card())).status,200);
  delete env.GIFT_CHECKOUT_ENABLED;
  assert.notEqual((await call("share",id,"alice",card())).status,200);
  env.SHIPSITE_ENVIRONMENT="production";
  assert.notEqual((await api(new Request(origin+"/api/gifts/share",{method:"POST",headers:{Origin:"https://foreign.example","X-Gift-Id":id}}))).status,200);
  assert.equal((await call("share",id,"bob",card(job))).status,404);
  const first=await call("share",id,"alice",card(job));
  assert.equal(first.status,200);
  const {token}=await first.json();
  assert.equal((await (await call("share",id,"alice",card(job))).json()).token,token);
  assert.equal((await call("open",token,"")).status,200);
  db.exec("UPDATE music_gifts SET expires=0");
  assert.equal((await call("open",token,"")).status,404);
  const second=await call("share","c".repeat(32),"alice",card("upload"));
  assert.equal(second.status,200);
  const data=await (await call("open",(await second.json()).token,"")).formData();
  assert.deepEqual(Buffer.from(await data.get("song").arrayBuffer()),song);
  db.close();
});

test("signing in on the sending browser preserves access to its guest cards only",async()=>{
  const {env,api,call,db}=await fixture();
  delete env.GIFT_CHECKOUT_ENABLED;
  env.SHIPSITE_ENVIRONMENT="production";
  const sent=await call("share",id,"",card("upload"));
  const cookie=sent.headers.get("set-cookie").split(";")[0]+"; shipsite_session=alice";
  const headers={Cookie:cookie,Origin:origin,"X-Gift-Id":id};
  const mine=await api(new Request(origin+"/api/gifts/offer?mine",{headers}));
  assert.equal((await mine.json()).orders[0]?.id,id);
  assert.equal((await call("status",id,"alice")).status,404);
  for(const action of ["status","revoke"]){
    const res=await api(new Request(origin+"/api/gifts/"+action,{method:"POST",headers}));
    assert.equal(res.status,200);
  }
  assert.equal(db.prepare("SELECT count(*) n FROM gift_files").get().n,0);
  db.close();
});

test("a vocal gift carries the sung lyrics and the personal verse separately",async()=>{
  const {env,call,db}=await fixture();
  delete env.GIFT_CHECKOUT_ENABLED;
  env.SHIPSITE_ENVIRONMENT="production";
  const sent=await call("share",id,"",card("/music-gift/example.mp3"));
  const opened=await (await call("open",(await sent.json()).token,"")).formData();
  const gift=JSON.parse(opened.get("details"));
  assert.equal(gift.lines[0],"You tucked a little paper star");
  assert.equal(gift.times[0],8.9);
  assert.deepEqual(gift.dedication,["We raced the rain","We missed the train"]);
  db.close();
});

test("only an invited link accepts a single private voice reply",async()=>{
  const {env,api,call,db}=await fixture();
  delete env.GIFT_CHECKOUT_ENABLED;
  env.SHIPSITE_ENVIRONMENT="production";
  const form=card();
  form.set("photoLines","[0,1]");
  assert.equal((await call("share",id,"alice",form)).status,400);
  form.delete("photoLines");
  const reply=(token,body)=>api(new Request(origin+"/api/gifts/reply",{method:"POST",headers:{Origin:origin,"X-Gift-Id":token,"Content-Type":"audio/mpeg"},body}));
  const audio=song.subarray(0,80000);
  const other=await (await call("share","a".repeat(32),"alice",form)).json();
  assert.equal((await reply(other.token,audio)).status,404);
  form.set("invite","1");
  const {token}=await (await call("share",id,"alice",form)).json();
  assert.equal((await reply(token,"oops")).status,400);
  assert.equal((await reply(token,audio)).status,200);
  assert.equal((await reply(token,audio)).status,409);
  assert.equal((await call("reply-audio",id,"bob")).status,404);
  assert.equal((await (await call("open",token,"")).formData()).getAll("photo").length,0);
  assert.deepEqual(Buffer.from(await (await call("reply-audio",id,"alice")).arrayBuffer()),audio);
  assert.equal((await call("delete-reply",id,"alice")).status,200);
  assert.equal((await call("reply-audio",id,"alice")).status,404);
  assert.equal((await reply(token,audio)).status,404);
  db.close();
});

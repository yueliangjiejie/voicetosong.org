import test from "node:test";
import assert from "node:assert/strict";
import {fixture,origin} from "./gift-fixture.mjs";

const story={name:"妈妈",occasion:"Thanks",we:false,memory:"书包干干的，你的袖口湿了",idea:"我画了一把黄伞",events:["把画藏在衣服里"],note:"今天换我为你撑伞"};
const send=(api,body=story,site=origin)=>api(new Request(origin+"/api/gifts/lyrics",{method:"POST",headers:{Origin:site,"Content-Type":"application/json","CF-Connecting-IP":"192.0.2.11"},body:JSON.stringify(body)}));

test("lyric suggestions are optional, grounded, and preserve the exact dedication",async()=>{
  const {env,api,db}=await fixture();
  assert.notEqual((await send(api)).status,200);
  let calls=0;
  env.AI={run:async(model,input)=>{
    calls++;
    assert.match(model,/gemma-4/);
    assert.ok(input.messages.at(-1).content.includes(story.memory));
    return {response:"<think>hidden</think>\n书包里没一滴雨\n水珠落在你袖口\n黄伞画得宽一点\n好让晚风绕着走\n妈妈往我这边来\n今天换我撑伞"};
  }};
  assert.equal((await send(api,story,"https://other.example")).status,404);
  assert.equal((await send(api,{...story,memory:""})).status,400);
  const result=await (await send(api)).json();
  assert.ok(result.lyrics.endsWith(story.note));
  assert.doesNotMatch(result.lyrics,/think|hidden|今天换我撑伞/);
  assert.equal(calls,1);
  env.AI.run=async()=>({response:"空洞的星空\n一路向前\n光芒万丈\n不灭的梦"});
  assert.equal((await send(api)).status,422);
  env.AI.run=async()=>{throw Error("internal provider error")};
  assert.equal((await send(api)).status,503);
  for(let i=3;i<6;i++)await send(api);
  assert.equal((await send(api)).status,429);
  assert.equal(db.prepare("SELECT count(*) n FROM music_gifts").get().n,0);
  assert.ok(!JSON.stringify(db.prepare("SELECT * FROM gift_ai_runs").all()).includes("妈妈"));
  db.close();
});

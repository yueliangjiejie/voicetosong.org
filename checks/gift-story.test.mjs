import test from "node:test";
import assert from "node:assert/strict";
import { draftSong, songProblem, promptFor, shortSong } from "../app/music-gift/story.mjs";
import { fixture, origin } from "./gift-fixture.mjs";

test("the chosen story and exact refrain survive both drafts, with no invented ending",()=>{
  const answers={to:"妈妈",memory:"你把伞往我这边挪。",idea:"我画了一把大黄伞",events:["我把它藏进外套"],note:"妈妈，今天换我撑伞。",occasion:"Thanks"};
  for(const alternate of [true,false]){
    const text=draftSong(answers,alternate);
    assert.ok(text.includes(answers.note));
    assert.match(text,/你把伞往我这边挪[\s\S]*我画了一把大黄伞[\s\S]*我把它藏进外套/);
    assert.doesNotMatch(text,/生日|冰箱|珍藏|undefined|[a-z]/i);
    assert.equal(songProblem(text),"");
  }
  assert.doesNotMatch(draftSong({...answers,events:[]}),/外套/);
  assert.match(draftSong({to:"Mom",memory:"Your left sleeve was wet",note:"Lean my way",occasion:"Birthday"}),/Mom,[\s\S]*sleeve[\s\S]*Happy birthday[\s\S]*Lean my way/);
  assert.ok(songProblem("   "));
  assert.ok(songProblem("妈妈".repeat(160)));
  assert.ok(songProblem("[Instrumental]\nskip this"));
});

test("singing is opt-in, same-origin, bounded and never substitutes prerecorded audio",async()=>{
  const {env,api,db}=await fixture();
  const send=(lyrics,site=origin)=>api(new Request(origin+"/api/gifts/sing",{method:"POST",headers:{"Content-Type":"application/json",Origin:site,"X-Gift-Id":"f".repeat(32)},body:JSON.stringify({lyrics,style:"warm"})}));
  const verse="Your coat was wet\nMine stayed dry\nLet me hold the sky";
  assert.notEqual((await send(verse)).status,200);
  Object.assign(env,{GIFT_SINGING_ENABLED:"true",MAGENTA_BACKING_URL:"https://bridge.example",MAGENTA_BRIDGE_TOKEN:"test"});
  assert.equal((await send(verse,"https://foreign.example")).status,404);
  assert.equal((await send("")).status,400);
  const original=globalThis.fetch;
  try{
    const calls=[];
    globalThis.fetch=async (url,options)=>{
      assert.equal(String(url),"https://bridge.example/v1/gift-song");
      const payload=JSON.parse(options.body);
      assert.equal(payload.lyrics,verse);
      calls.push(payload.id);
      return new Response(null,{status:202});
    };
    assert.equal((await send(verse)).status,202);
    assert.equal((await send(verse)).status,202);
    assert.equal(calls[0],calls[1]);
    globalThis.fetch=async()=>new Response("wrong track",{headers:{"Content-Type":"audio/mpeg"}});
    assert.equal((await send(verse)).status,502);
    assert.equal(db.prepare("SELECT count(*) n FROM music_gifts").get().n,0);
  }finally{globalThis.fetch=original;db.close();}
});

test("custom cues survive a gift link, malformed song times are refused",async()=>{
  const {env,db,call}=await fixture();
  delete env.GIFT_CHECKOUT_ENABLED;
  env.SHIPSITE_ENVIRONMENT="local";
  const form=new FormData();
  const {song}=await import("./gift-fixture.mjs");
  for(const [key,val] of Object.entries({source:"upload",to:"妈妈",from:"小满",note:"今天换我撑伞",lyrics:"妈妈\n今天换我撑伞",sung:"1"}))form.set(key,val);
  form.set("song",new Blob([song]),"voice.mp3");
  const id="e".repeat(32);
  for(const bad of ["syntax","[2,1]","[0]","[-1,2]","[1,999]","[0,null]"]){
    form.set("times",bad);
    assert.equal((await call("share",id,"",form)).status,400);
  }
  form.set("times","[1.2,6.5]");
  const {token}=await (await call("share",id,"",form)).json();
  const result=JSON.parse((await (await call("open",token,"")).formData()).get("details"));
  assert.deepEqual(result.times,[1.2,6.5]);
  assert.equal(result.sung,true);
  db.close();
});

test("the sung name, collective voice and quote survive a compact draft",()=>{
  const a={to:"Sarah",nickname:"Mama",we:true,memory:"The kitchen light stayed on. We came home at dawn.",note:"Leave the light on for us",occasion:"Thanks"};
  const words=draftSong(a);
  assert.match(words,/Mama, we /);
  assert.doesNotMatch(words,/Sarah|^Mama,$/m);
  assert.equal(words.split(a.note).length,3);
  assert.equal(songProblem(words),"");
  const zh=draftSong({...a,nickname:"阿妈",memory:"灯一直亮着。我们跑回家。",note:"明天换我们等你"});
  assert.match(zh,/阿妈，我们/);
  assert.ok(zh.includes("明天换我们等你"));
});

test("the story changes the follow-up and imagery, short cuts retain the line",()=>{
  assert.notEqual(promptFor("umbrella"),promptFor("paper card"));
  const a={to:"Mama",memory:"You tilted the umbrella my way.",note:"Come closer, stay dry",occasion:"Thanks"};
  const song=draftSong(a);
  assert.match(song,/sky for two/);
  const long=draftSong({...a,events:Array(12).fill("I kept the drawing under my coat.")});
  assert.ok(songProblem(long));
  const short=shortSong(long,a.note);
  assert.ok(short.includes(a.note));
  assert.equal(songProblem(short),"");
});

// Explicit live check. Uses a public fixture, one normal free run and no payment routes.
const { chromium } = require(process.env.PLAYWRIGHT_PATH || "playwright");
const { execFileSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");
const assert = require("node:assert/strict");
const base = "https://voicetosong.org";
const local = process.argv[2] === "--candidate";
assert.ok(local || process.argv[2] === "--live", "Specify --candidate or --live, each uses one real job");
const dir = ".cache/voice-release";
fs.mkdirSync(dir,{recursive:true});
execFileSync("ffmpeg",["-loglevel","error","-y","-stream_loop","4","-i","public/sounds/sample-voice-8s.wav",dir+"/recording.m4a"]);
(async () => {
  const browser = await chromium.launch({executablePath:process.env.CHROME_PATH,headless:true});
  const p = await browser.newPage({viewport:{width:390,height:844},locale:"en-US",serviceWorkers:"block"});
  let starts = 0, mixes = 0;
  const errors = [];
  p.setDefaultTimeout(20000);
  p.on("pageerror",e=>errors.push(e.name));
  p.on("response",async r=>{
    const u=new URL(r.url());
    if (u.pathname === "/api/generate" && r.request().method()==="POST") {starts++;console.log("submit",r.status());}
    if (u.pathname.endsWith("/mix")) {mixes++;console.log("mix",r.status());}
    if (u.pathname.startsWith("/api/generate") && r.status()>=400) console.log("engine http",r.status());
  });
  try {
    await p.route("**/*", r=>{
      const u=new URL(r.request().url());
      if (u.origin!==base || /^\/api\/(pay|gifts\/checkout)/.test(u.pathname)) return r.abort();
      if (u.pathname.startsWith("/api/") || !local) return r.continue();
      const file=path.resolve("dist","."+decodeURIComponent(u.pathname)+(u.pathname.endsWith("/")?"index.html":""));
      if (!file.startsWith(path.resolve("dist")+"/") || !fs.existsSync(file)) return r.abort();
      return r.fulfill({path:file});
    });
    const response=await p.goto(base+"/turn-your-voice-into-a-song/?check="+Date.now(),{waitUntil:"domcontentloaded"});
    assert.equal(response.status(),200);
    await p.locator("input[type=file]").first().setInputFiles(dir+"/recording.m4a");
    await p.locator("#clip-start").fill("8");
    await p.locator("#clip-length").fill("8");
    await p.getByRole("button",{name:"Use this clip"}).click();
    await p.locator(".voice-ready").waitFor();
    await p.locator("[data-tool-primary]").click();
    await p.waitForFunction(()=>!!document.querySelector(".tool-result,.tool-message--error"),null,{timeout:210000});
    assert.ok(await p.locator(".tool-result").count(),"No song result");
    await p.locator(".tool-result .play-btn").click();
    await p.waitForFunction(()=>document.querySelector(".tool-result audio")?.ended,null,{timeout:45000});
    const stats=await p.evaluate(async()=>{
      const a=document.querySelector(".tool-result audio");
      const buffer=await (await fetch(a.src)).arrayBuffer();
      const audio=await new OfflineAudioContext(1,1,44100).decodeAudioData(buffer);
      const x=audio.getChannelData(0);
      return {seconds:a.duration,rms:Math.sqrt(x.reduce((s,v)=>s+v*v,0)/x.length),events:window.__shipsiteEvents.filter(e=>e.props?.probe).map(e=>e.name)};
    });
    assert.equal(starts,1);
    assert.equal(mixes,1);
    assert.ok(stats.seconds>=7.5 && stats.rms>0.001);
    for (const name of ["clip_selected","upload_submitted","task_complete","song_first_play","song_play_ended"]) assert.ok(stats.events.includes(name),name);
    assert.deepEqual(errors,[]);
    console.log("PASS",local?"candidate":"live",stats);
    await p.waitForTimeout(1000);
  } catch(e) {
    console.log("Page",await p.title(),(await p.locator(".tool-message,.field-error").allTextContents()).join(" ").slice(0,260),errors);
    throw e;
  } finally { await browser.close(); }
})().catch(e=>{console.error(e.message.slice(0,340));process.exitCode=1;});

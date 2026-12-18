// Tablet regression. All APIs, including checkout, are intercepted. No orders or jobs.
const { chromium } = require(process.env.PLAYWRIGHT_PATH || "playwright");
const assert = require("node:assert/strict");
const { execFileSync } = require("node:child_process");
const path = require("node:path");
const origin = "https://voicetosong.org";
const dist = path.resolve(process.argv[2] || "dist");
const id = "12".repeat(12);
const sample = "/sounds/sample-voice-8s.wav";

(async () => {
  const browser = await chromium.launch({executablePath:process.env.CHROME_PATH});
  const issues = [], check = (ok, message) => { if (!ok) issues.push(message); };
  let release, starts = 0, checkouts = 0;
  const pending = new Promise(resolve => { release = resolve; });
  try {
    const p = await browser.newPage({viewport:{width:602,height:871}, isMobile:true, hasTouch:true, serviceWorkers:"block"});
    p.setDefaultTimeout(8000);
    p.on("pageerror", e => issues.push(e.message));
    await p.route("**/*", async r => {
      const u = new URL(r.request().url()), route = u.pathname;
      if (u.origin !== origin) return r.abort();
      if (route === "/api/auth/me") return r.fulfill({json:{signed_in:true,plan:"free",allowance:{used:0,limit:30,period:"month"}}});
      if (route === "/api/generate/status") return r.fulfill({json:{connected:true,ready:true,max_audio_seconds:28}});
      if (route === "/api/generate") {
        starts++;
        await pending;
        return r.fulfill({json:{job:{id,status:"working"}}});
      }
      if (route === "/api/generate/"+id) return r.fulfill({json:{id,status:"done",result:{audio_url:sample,duration_seconds:8}}});
      if (route === "/api/pay/checkout") {
        checkouts++;
        check(u.searchParams.get("moment")==="export" && u.searchParams.get("plan")==="creator","checkout route");
        return r.fulfill({status:204});
      }
      if (route.startsWith("/api/")) return r.fulfill({json:{}});
      if (process.argv[2] === "--public") return r.continue();
      const file = path.resolve(dist,"."+decodeURIComponent(route)+(route.endsWith("/")?"index.html":""));
      return file.startsWith(dist+"/") ? r.fulfill({path:file}) : r.abort();
    });
    const snap = async name => {
      check(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),"overflow "+name);
      if (process.env.QA_DIR) await p.screenshot({path:path.join(process.env.QA_DIR,name+".png")});
    };
    await p.goto(origin+"/");
    await p.locator(".record-btn:enabled").waitFor();
    const [picker] = await Promise.all([p.waitForEvent("filechooser"),p.locator(".dropzone").first().tap()]);
    const buffer = execFileSync("ffmpeg",["-loglevel","error","-stream_loop","4","-i","public"+sample,"-ac","2","-f","wav","-"],{maxBuffer:8*1024*1024});
    await picker.setFiles({name:"tablet.wav",mimeType:"audio/wav",buffer});
    await p.locator("#clip-start").fill("4");
    await p.locator("#clip-length").fill("28");
    await p.getByRole("button",{name:"Use this clip"}).tap();
    const wave = p.locator(".voice-ready canvas");
    await wave.tap();
    const playing = await p.waitForFunction(()=>document.querySelector(".voice-ready + audio")?.currentTime>0.1,null,{timeout:1600}).then(()=>true,()=>false);
    check(playing,"waveform tap ignored");
    if (playing) await wave.tap();
    await p.getByRole("button",{name:"Preview voice"}).tap();
    await p.waitForFunction(()=>!document.querySelector(".voice-ready + audio").paused);
    await p.locator("#vts-style").selectOption("ballad");
    await Promise.all([p.waitForRequest(origin+"/api/generate"),p.locator("[data-tool-primary]").tap()]);
    await p.locator(".stage-line").first().waitFor();
    check(starts===1,"missing upload");
    check(!await p.locator(".dropzone--swap .dz-choose").isVisible(),"disabled picker looks active");
    check(/%|confirm/i.test(await p.locator(".stage-line").first().innerText()),"no upload progress");
    check(!await p.locator(".tool-progress").getByText("Voice uploaded",{exact:true}).count(),"early acceptance");
    await snap("upload");
    release();
    await p.locator(".tool-result").waitFor();
    await p.locator(".tool-result canvas").tap();
    check(await p.waitForFunction(()=>document.querySelector(".tool-result audio").currentTime>0.1,null,{timeout:1600}).then(()=>true,()=>false),"result waveform tap ignored");
    const download=p.locator(".tool-download-locked");
    const label=await download.innerText();
    await download.tap();
    check(await download.innerText()!==label,"MP3 tap no local response");
    const cta=p.getByRole("link",{name:"Continue to checkout"});
    await cta.waitFor();
    await snap("download");
    await cta.tap();
    const link=p.locator(".tool-message--offer [data-shipsite-checkout]");
    check(await link.getAttribute("aria-busy")==="true","no checkout feedback");
    // A second finger tap can still reach an aria-disabled link.
    const box=await link.boundingBox();
    await p.touchscreen.tap(box.x+box.width/2,box.y+box.height/2);
    await p.waitForTimeout(400);
    await snap("checkout");
    await p.evaluate(()=>window.dispatchEvent(new PageTransitionEvent("pageshow",{persisted:true})));
    await cta.waitFor();
    check(!await link.getAttribute("aria-busy"),"checkout stuck on return");
    check(starts===1 && checkouts===1,"duplicate submit");
    check(await p.evaluate(()=>!!sessionStorage.getItem("vts.checkout.song")),"song not saved");
    console.log({starts,checkouts,issues});
    assert.deepEqual(issues,[]);
  } finally { release(); await browser.close(); }
})().catch(e=>{ console.error(e.message); process.exitCode=1; });

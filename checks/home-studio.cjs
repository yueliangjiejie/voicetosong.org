const { chromium } = require(process.env.PLAYWRIGHT_PATH || "playwright");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const origin = "https://voicetosong.org";
const live = process.argv[2] === "--live";
const dir = ".cache/home-studio";
fs.mkdirSync(dir, {recursive:true});

(async () => {
  const browser = await chromium.launch({executablePath:process.env.CHROME_PATH, args:["--use-fake-device-for-media-stream","--use-fake-ui-for-media-stream"]});
  try {
    const p = await browser.newPage({locale:"en-US", serviceWorkers:"block"});
    const errors = [];
    p.on("pageerror", e => errors.push(e.message));
    p.setDefaultTimeout(11000);
    await p.route("**/*", r => {
      const u = new URL(r.request().url());
      if (u.origin !== origin) return r.abort();
      if (u.pathname.startsWith("/api/")) return r.fulfill({json:{ready:true, connected:true, signed_in:false, orders:[], max_audio_seconds:28}});
      if (live) return r.continue();
      const file = path.resolve("dist","." + decodeURIComponent(u.pathname)+(u.pathname.endsWith("/")?"index.html":""));
      if (!file.startsWith(path.resolve("dist")+"/") || !fs.existsSync(file)) return r.abort();
      return r.fulfill({path:file});
    });
    await p.goto(origin+"/");
    await p.locator(".record-btn:enabled").waitFor();
    await p.evaluate(()=>document.fonts.ready);
    assert.equal(await p.locator("h1").textContent(), "Turn Your Voice Into a Song");
    const mic = p.locator(".record-btn"), upload = p.locator(".dropzone");
    for (const [width,height] of [[1440,900],[1280,720],[960,768],[768,1024],[390,844],[320,568]]) {
      await p.setViewportSize({width,height});
      await p.screenshot({path:dir+"/"+width+".png"});
      const m=await mic.boundingBox(), u=await upload.boundingBox();
      console.log(width, Math.round(m.width), Math.round(m.height), Math.round(u.y+u.height));
      assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
      assert(m.height>=100 && m.width>220 && u.height>=92 && u.y+u.height<=height);
    }
    await p.setViewportSize({width:390,height:844});
    const preview=p.locator(".first-listen button");
    await p.locator(".sample-terms summary").click();
    assert(await p.locator("[data-shipsite-example-credit]").isVisible());
    await p.locator(".sample-terms summary").click();
    assert.equal(await p.locator("#how-it-works .steps-grid li").count(),3);
    await preview.click();
    await p.waitForFunction(()=>document.querySelector(".first-listen audio").currentTime>0.2);
    await preview.click();
    assert(await p.locator(".first-listen audio").evaluate(a=>a.paused));
    await preview.click();
    await p.getByText("With music",{exact:true}).waitFor();
    await p.waitForFunction(()=>document.querySelector(".first-listen audio").ended);
    await preview.click();
    await mic.click();
    await p.locator(".record-btn.is-recording").waitFor();
    assert(await p.locator(".first-listen audio").evaluate(a=>a.paused));
    await mic.click();
    await p.reload();
    await p.locator(".record-btn:enabled").waitFor();
    const [chooser]=await Promise.all([p.waitForEvent("filechooser"),upload.click()]);
    await chooser.setFiles("public/sounds/sample-voice-8s.wav");
    await p.locator(".voice-ready").waitFor();
    assert.equal(await p.locator("#vts-style").inputValue(),"pop");
    await p.locator("#vts-style").selectOption("edm");
    assert(await p.locator("[data-tool-primary]").isEnabled());
    await p.screenshot({path:dir+"/ready.png"});
    assert.deepEqual(errors,[]);
    console.log("PASS home studio");
  } finally { await browser.close(); }
})().catch(e=>{console.error(e);process.exitCode=1});

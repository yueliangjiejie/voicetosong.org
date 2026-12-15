// Run after a production build. All routes are served locally, including the status responses.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { execFileSync } = require("node:child_process");
const { chromium } = require(process.env.PLAYWRIGHT_PATH || "playwright");
const origin = "https://voicetosong.org";
const report = ".cache/memo-pages";
fs.mkdirSync(report, { recursive: true });
const ffmpeg = args => execFileSync("ffmpeg", ["-loglevel", "error", "-y", ...args]);
ffmpeg(["-stream_loop", "4", "-i", "public/sounds/sample-voice-8s.wav", report+"/memo.m4a"]);
ffmpeg(["-f", "lavfi", "-i", "sine=frequency=440:duration=4", report+"/tone.wav"]);

(async () => {
  ffmpeg(["-f","lavfi","-i","aevalsrc=0.2*(sin(2*PI*261.63*t)+sin(2*PI*329.63*t)+sin(2*PI*392*t)):d=3",report+"/chord.wav"]);
  ffmpeg(["-f","lavfi","-i","aevalsrc=0.2*(sin(2*PI*392*t)+sin(2*PI*493.88*t)+sin(2*PI*587.33*t)):d=3",report+"/g-major.wav"]);
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH, headless: true });
  const errors = [];
  try {
    const p = await browser.newPage();
    p.setDefaultTimeout(8500);
    p.on("pageerror", e => errors.push(e.message));
    await p.route("**/*", r => {
      const u = new URL(r.request().url());
      if (u.origin !== origin) return r.abort();
      if (u.pathname.startsWith("/api/")) {
        if (u.pathname === "/api/generate") errors.push("Unexpected generation");
        return r.fulfill({ json: { ready:true, connected:true, max_audio_seconds:28, orders:[], signed_in:false } });
      }
      const file = path.resolve("dist", "."+decodeURIComponent(u.pathname)+(u.pathname.endsWith("/")?"index.html":""));
      if (!file.startsWith(path.resolve("dist")+"/") || !fs.existsSync(file)) return r.abort();
      return r.fulfill({ path:file, ...(file.endsWith(".mjs") ? {contentType:"application/javascript"} : {}) });
    });
    const sitemap = fs.readFileSync("dist/sitemap.xml", "utf8");
    for (const slug of ["turn-your-voice-into-a-song","speech-to-song","humming-to-song","voice-to-music","key-finder","song-key-changer","birthday-song-for-mom","personalized-birthday-song"]) {
      const url = origin+"/"+slug+"/";
      assert.ok(sitemap.includes("<loc>"+url+"</loc>"));
      await p.goto(url);
      assert.equal(await p.locator("link[rel=canonical]").getAttribute("href"), url);
      assert.equal(await p.locator("h1").count(), 1);
      assert.ok(!/noindex/.test(await p.locator("meta[name=robots]").first().getAttribute("content")));
      const snapshot = async name => {
        for (const width of [1280,390,320]) {
          await p.setViewportSize({width,height:850});
          await p.evaluate(async () => { await document.fonts.ready; window.scrollTo(0,0); });
          await p.screenshot({path:report+"/"+name+"-"+width+".png"});
          assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth+1), name+" overflow "+width);
        }
      };
      await snapshot(slug);
      if (slug.startsWith("turn-")) {
        await p.locator("input[type=file]").first().setInputFiles(report+"/memo.m4a");
        await p.locator("#clip-start").fill("8");
        await snapshot("trim");
        await p.getByRole("button",{name:"Cancel",exact:true}).click();
        await p.locator("input[type=file]").first().setInputFiles(report+"/memo.m4a");
        await p.locator("#clip-start").fill("9");
        await p.getByRole("button",{name:"Use this clip"}).click();
        await p.locator(".voice-ready").waitFor();
        assert.match(await p.locator(".voice-ready__facts").innerText(),/0:28/);
      } else if (["voice-to-music","speech-to-song","humming-to-song"].includes(slug)) {
        await p.locator("[data-shipsite-example]").click();
        await p.locator(".voice-ready").waitFor();
        const preview = p.locator(".voice-ready .icon-btn");
        await preview.click();
        await p.waitForFunction(() => [...document.querySelectorAll("audio")].some(a=>a.currentTime>0.05));
        const src=await p.locator(".tool-card audio[src]").first().getAttribute("src");
        const stats=await p.evaluate(async url=>{
          const data=await (await fetch(url)).arrayBuffer();
          const audio=await new OfflineAudioContext(1,1,44100).decodeAudioData(data);
          const samples=audio.getChannelData(0);
          return [audio.duration, samples.reduce((s,x)=>s+x*x,0)/samples.length];
        },src);
        assert.ok(stats[0]>7.5 && stats[1]>1e-6);
        console.log(slug,stats);
      } else if (slug==="key-finder") {
        await p.locator("#find-key").setInputFiles(report+"/chord.wav");
        await p.getByRole("heading",{name:"C major",exact:true}).waitFor();
        await snapshot("key-result");
        await p.locator("#find-key").setInputFiles(report+"/g-major.wav");
        const transpose = p.getByRole("link",{name:/Transpose from G major/});
        await transpose.waitFor();
        assert.equal(await transpose.getAttribute("href"), "/song-key-changer/?from=7#editor");
        await p.locator("#find-key").setInputFiles(report+"/tone.wav");
        await p.getByRole("alert").filter({hasText:"No clear key"}).waitFor();
        await p.goto(origin + "/song-key-changer/?from=7#editor");
        await p.waitForFunction(() => document.querySelector(".key-pair select")?.value === "7");
      } else if (slug==="song-key-changer") {
        await p.locator("#effects-file").setInputFiles(report+"/tone.wav");
        await p.locator(".key-pair select").first().selectOption("9");
        await p.locator(".key-pair select").last().selectOption("7");
        await p.getByRole("button",{name:"Down -2"}).click();
        await p.locator("#audio-format").selectOption("wav");
        await p.locator(".effects-render").click();
        const download = p.waitForEvent("download");
        await p.getByText("Download WAV",{exact:true}).click();
        await (await download).saveAs(report+"/out.wav");
        const pcm=ffmpeg(["-i",report+"/out.wav","-ac","1","-ar","44100","-f","s16le","-"]);
        let crossings=0;
        for(let i=44100;i<pcm.length-44100;i+=2) if(pcm.readInt16LE(i-2)<=0 && pcm.readInt16LE(i)>0) crossings++;
        assert.equal(pcm.length,4*44100*2);
        assert.ok(Math.abs(crossings/3-392)<3,"pitch "+crossings/3);
        console.log("440 Hz →",crossings/3,"Hz, 4 seconds");
      } else {
        assert.equal(await p.getByRole("button",{name:"Birthday",exact:true}).getAttribute("aria-pressed"),"true");
        const to=p.locator("input[required]").first();
        if(slug==="birthday-song-for-mom") assert.equal(await to.inputValue(),"Mom");
        else await to.fill("Alex");
        await p.locator("input[required]").last().fill("Sam");
        await p.getByRole("button",{name:/Tell your story/}).click();
        await p.locator("textarea[required]").first().fill("We baked a cake.");
        await p.locator("textarea[required]").last().fill("A wish for you.");
        await p.getByRole("button",{name:/Choose the music/}).click();
        assert.match(await p.locator("textarea").first().inputValue(),/Happy birthday/i);
      }
      console.log("PASS",slug);
    }
    assert.deepEqual(errors,[]);
  } finally { await browser.close(); }
})().catch(e=>{console.error(e);process.exitCode=1;});

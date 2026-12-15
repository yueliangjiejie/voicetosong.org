// Exercise the production export in Chromium. Intercept every request, including analytics.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const { execFileSync } = require("node:child_process");
const path = require("node:path");
const { chromium } = require(process.env.PLAYWRIGHT_PATH || "playwright");
const { routes } = require("../lib/site-config.json");
const origin = "https://voicetosong.org";
const dir = ".cache/search-pages";
fs.mkdirSync(dir, { recursive: true });
execFileSync("ffmpeg", ["-loglevel","error","-y","-f","lavfi","-i","sine=frequency=440:duration=4",dir+"/tone.wav"]);

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH, headless: true });
  try {
    const p = await browser.newPage();
    const errors = [], events = [];
    p.setDefaultTimeout(6500);
    p.on("pageerror", e => errors.push(e.message));
    await p.route("**/*", r => {
      const u = new URL(r.request().url());
      if (u.origin !== origin) return r.abort();
      if (u.pathname.startsWith("/api/")) {
        if (u.pathname === "/api/_site/events") events.push(r.request().postDataJSON());
        return r.fulfill({ json: {ready:true, connected:true, max_audio_seconds:28, orders:[], signed_in:false} });
      }
      const file = path.resolve("dist", "." + decodeURIComponent(u.pathname) + (u.pathname.endsWith("/") ? "index.html" : ""));
      if (!file.startsWith(path.resolve("dist") + "/") || !fs.existsSync(file)) return r.abort();
      return r.fulfill({ path:file, ...(file.endsWith(".mjs") ? {contentType:"application/javascript"} : {}) });
    });
    const sitemap = fs.readFileSync("dist/sitemap.xml", "utf8");
    for (const g of routes.filter(r => r.guideFor)) {
      const url = origin + g.path;
      const html = fs.readFileSync("dist" + g.guideFor + "index.html", "utf8").split("<script>self.__next_f")[0];
      assert.ok(html.includes('href="' + g.path + '"'), g.path);
      assert.equal(sitemap.split("<loc>" + url + "</loc>").length, 2, url);
      await p.goto(url);
      assert.equal(await p.title(), g.title);
      assert.equal(await p.locator("link[rel=canonical]").getAttribute("href"), url);
      assert.equal(await p.locator("meta[name=description]").getAttribute("content"), g.description);
      assert.ok(!/noindex/.test(await p.locator("meta[name=robots]").first().getAttribute("content")));
      assert.equal(await p.locator("h1").count(), 1);
      assert.ok(await p.locator("script[type='application/ld+json']").count());
      for (const width of [1280,390,320]) {
        await p.setViewportSize({width,height:850});
        await p.evaluate(async () => { await document.fonts.ready; window.scrollTo(0,0); });
        await p.screenshot({path:dir + "/" + g.contentKey + "-" + width + ".png"});
        assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth+1), url + " overflow " + width);
      }
      if (g.path === "/add-music-to-vocals/") {
        assert.equal(await p.locator("article audio").count(), 2);
        for (const player of await p.locator("article audio").all()) {
          await player.evaluate(async a => { await a.play(); a.pause(); });
          assert.ok(await player.evaluate(a => a.duration > 5.8));
        }
      }
      const action = p.locator("#try a");
      if (g.path === "/bpm-speed-calculator/") {
        await p.getByLabel("Original BPM").fill("128");
        await p.getByLabel("Target BPM").fill("20");
        await action.waitFor({state:"hidden"});
        await p.getByLabel("Target BPM").fill("100");
        await p.getByText(/99.84 BPM/).first().waitFor();
      }
      if (g.path === "/sped-up-song-calculator/") {
        await p.getByLabel("Length in seconds").fill("18");
        await p.getByLabel("Speed (%)").fill("120");
        await p.getByText(/0:15 · \+3.16/).waitFor();
      }
      await action.click();
      await p.waitForURL(u => u.pathname === g.guideFor);
      await p.waitForLoadState("load");
      const rate = {"/bpm-speed-calculator/":"0.78", "/sped-up-song-calculator/":"1.2", "/nightcore-settings/":"1.2", "/slowed-reverb-settings/":"0.9"}[g.path];
      if (rate) await p.waitForFunction(r => document.querySelector("#effects-rate")?.value === r, rate);
      if (g.path === "/bpm-speed-calculator/") assert.ok(await p.locator("#speed-keep-pitch").isChecked());
      if (g.path === "/slowed-reverb-settings/") assert.equal(await p.locator("#slowed-room").inputValue(), "0.15");
      if (g.path === "/lower-karaoke-key/") await p.waitForFunction(() => document.querySelector("#effects-pitch")?.value === "-2");
      if (g.path.startsWith("/transpose-")) await p.getByText(g.path.includes("minor") ? /A → G · -2/ : /C → D · \+2/).waitFor();
      if (rate || g.path === "/lower-karaoke-key/" || g.path.startsWith("/transpose-")) {
        await p.locator("#effects-file").setInputFiles(dir + "/tone.wav");
        await p.locator("details.audio-export-options").evaluate(el => { el.open = true; });
        await p.locator("#audio-format").selectOption("wav");
        await p.locator("button.effects-render").click();
        const file = dir + "/" + g.contentKey + ".wav";
        const download = p.waitForEvent("download");
        await p.locator(".effects-result a[download]").click();
        await (await download).saveAs(file);
        const pcm = execFileSync("ffmpeg", ["-loglevel","error","-i",file,"-ac","1","-ar","16000","-f","s16le","-"]);
        const seconds = pcm.length / 32000;
        const expected = 4 / Number(rate || 1) + (g.path === "/slowed-reverb-settings/" ? 2.2 : 0);
        assert.ok(Math.abs(seconds - expected) < 0.03, g.path + " duration " + seconds);
        let cycles = 0;
        for (let i = 32000; i < 64000; i += 2) if (pcm.readInt16LE(i-2) <= 0 && pcm.readInt16LE(i) > 0) cycles++;
        const hz = rate ? (g.path === "/bpm-speed-calculator/" ? 440 : 440 * Number(rate)) :
          440 * 2 ** ((g.path === "/transpose-c-to-d/" ? 2 : -2) / 12);
        assert.ok(Math.abs(hz - cycles) < 4, g.path + " frequency " + cycles);
        console.log(g.contentKey, seconds.toFixed(2), "sec", cycles, "Hz");
      }
      if (g.path === "/combine-voice-memos/") {
        await p.locator("input[type=file]").first().setInputFiles(["public/sounds/sample-voice-8s.wav", "public/sounds/demo-mix-6s.mp3"]);
        await p.getByRole("button", {name:"Join as MP3"}).click();
        await p.getByRole("link", {name:/add photos and a note/}).waitFor();
        const download = p.waitForEvent("download");
        await p.getByRole("link", {name:"Download MP3"}).click();
        await (await download).saveAs(dir + "/joined.mp3");
        assert.ok(fs.statSync(dir + "/joined.mp3").size > 200000);
        assert.deepEqual(await p.evaluate(() => window.__shipsiteEvents.filter(e => e.props?.tool === "audio-joiner").map(e => e.name)), ["task_start","task_complete","export"]);
      }
      assert.ok(events.some(e => e.name === "guide_to_tool" && e.path === g.path && e.props.tool === g.guideFor), url);
      console.log("PASS",g.path);
    }
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
})().catch(e => {console.error(e); process.exitCode = 1; });

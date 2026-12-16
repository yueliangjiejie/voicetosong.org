// Isolated browser regression. All requests, including Google and generation, are intercepted.
const { chromium } = require(process.env.PLAYWRIGHT_PATH || "playwright");
const assert = require("node:assert/strict");
const path = require("node:path");
const fs = require("node:fs");
const base = "https://voicetosong.org";
const dist = path.resolve(process.argv[2] || "dist");

(async () => {
  const {fixture} = await import("./gift-fixture.mjs");
  const {api} = await fixture();
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH });
  try {
    for (const [route, selector] of [["/",".message-actions a[href*='/auth/google']"],["/turn-your-voice-into-a-song/",".account-signin"]]) {
      const ctx = await browser.newContext({viewport:{width:390,height:844},serviceWorkers:"block"});
      let signed = false, submissions = 0, target = "";
      await ctx.route("**/*", async r => {
        const u = new URL(r.request().url());
        if (u.origin !== base) return r.abort();
        if (u.pathname === "/api/auth/google/start") {
          target = u.searchParams.get("return");
          return r.fulfill({contentType:"text/html",body:"<h1>Test sign-in</h1>"});
        }
        if (u.pathname === "/api/auth/google/complete") {
          const res = await api(new Request(u, {headers:{cookie:"shipsite_session=alice"}}));
          return r.fulfill({status:res.status,contentType:"text/html",body:await res.text()});
        }
        if (u.pathname === "/api/auth/me") return r.fulfill({json:{signed_in:signed,plan:signed?"free":"anonymous",
          allowance:signed?{used:0,limit:30,period:"month"}:{used:1,limit:1,period:"day"}}});
        if (u.pathname === "/api/generate/status") return r.fulfill({json:{ready:true,connected:true,max_audio_seconds:28}});
        if (u.pathname === "/api/generate") submissions++;
        if (u.pathname.startsWith("/api/")) return r.fulfill({json:{}});
        const file = path.resolve(dist, "."+decodeURIComponent(u.pathname)+(u.pathname.endsWith("/")?"index.html":""));
        return file.startsWith(dist+"/") && fs.existsSync(file) ? r.fulfill({path:file}) : r.abort();
      });
      const p = await ctx.newPage();
      p.on("pageerror", err=>console.log(err.message.slice(0,165)));
      p.on("requestfailed", req=>{if (req.url().includes("_next/")) console.log("failed",req.url().slice(0,120))});
      p.setDefaultTimeout(10000);
      await p.goto(base+route,{waitUntil:"domcontentloaded"});
      await p.locator("input[name=take]:enabled").setInputFiles("public/sounds/sample-voice-8s.wav");
      await p.locator(".voice-ready").waitFor();
      await p.locator("[data-tool-primary]").click();
      await p.locator(".message-actions").waitFor();
      for (const success of [false,true]) {
        const popup = ctx.waitForEvent("page",{timeout:4000});
        const [login] = await Promise.all([popup,p.locator(selector).click()]);
        await login.waitForLoadState();
        assert.equal(target,"/api/auth/google/complete");
        signed = success;
        if (success) {
          await login.goto(base+target,{waitUntil:"commit"});
        } else {
          await login.close();
          await p.bringToFront();
        }
        if (!success) await p.locator(".message-actions").waitFor();
        await p.locator(".voice-ready").waitFor();
      }
      await p.locator(".account-signout").waitFor();
      await p.locator(".message-actions").waitFor({state:"hidden"});
      assert.equal(p.url(),base+route);
      assert.equal(submissions,0);
      await Promise.all([p.waitForResponse("**/api/generate"),p.locator("[data-tool-primary]").click()]);
      assert.equal(submissions,1);
      console.log("PASS",route,"cancel and retry, retained voice, no auto-submit, one manual request");
      await ctx.close();
    }
  } finally { await browser.close(); }
})().catch(e=>{ console.error(e);process.exitCode=1; });

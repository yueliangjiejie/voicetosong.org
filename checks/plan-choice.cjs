// Isolated browser regression. All requests, including Google and generation, are intercepted.
const { chromium } = require(process.env.PLAYWRIGHT_PATH || "playwright");
const assert = require("node:assert/strict");
const path = require("node:path");
const fs = require("node:fs");
const base = "https://voicetosong.org";
const dist = path.resolve(process.argv[2] || "dist");

(async () => {
  const browser = await chromium.launch({executablePath:process.env.CHROME_PATH});
  try {
    for (const width of [390,1280]) {
      const ctx = await browser.newContext({viewport:{width,height:880},serviceWorkers:"block"});
      const id = "12".repeat(12), errors=[], orders=[], deletions=[];
      await ctx.route("**/*", r=>{
        const u = new URL(r.request().url()), route = u.pathname;
        if (u.origin!==base) return r.abort();
        if (route==="/api/generate/"+id+"/delete"){
          const deleted=u.searchParams.get("scope");
          deletions.push(deleted);
          return r.fulfill({json:{deleted}});
        }
        if (route.startsWith("/api/pay/checkout")) orders.push(route);
        if (route==="/api/auth/me") return r.fulfill({json:{signed_in:false,plan:"anonymous",allowance:{used:1,limit:1,period:"day"}}});
        if (route==="/api/generate/status") return r.fulfill({json:{connected:true,ready:true,max_audio_seconds:28}});
        if (route==="/api/generate/"+id) return r.fulfill({json:{id,status:"done",result:{audio_url:"/sounds/sample-voice-8s.wav",duration_seconds:8}}});
        if (route==="/api/gifts/offer") return r.fulfill({json:{enabled:true,price:"9.90",orders:[]}});
        if (route.startsWith("/api/")) return r.fulfill({json:{}});
        const file = path.resolve(dist, "."+decodeURIComponent(route)+(route.endsWith("/")?"index.html":""));
        return file.startsWith(dist+"/") && fs.existsSync(file) ? r.fulfill({path:file}) : r.abort();
      });
      const p=await ctx.newPage();
      p.setDefaultTimeout(5500);
      p.on("pageerror",e=>errors.push(e.message));
      const capture=async name=>{
        await p.evaluate(()=>document.fonts.ready);
        assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),name+" overflow");
        if(process.env.QA_DIR) await p.screenshot({path:process.env.QA_DIR+"/"+name+width+".png"});
      };
      await Promise.all([p.waitForResponse(base+"/api/pay/recover"),p.goto(base+"/pricing/")]);
      assert.doesNotMatch(await p.locator("#comparison").innerText(),/8 minutes/);
      assert.equal(await p.locator("#plans [data-shipsite-checkout]").count(),4);
      for(const period of ["monthly","annual","monthly"]){
        await p.locator("label[for=billing-"+period+"]").click();
        const links=p.locator("#plans [data-shipsite-checkout]:visible");
        assert.deepEqual(await links.evaluateAll(as=>as.map(a=>new URL(a.href).searchParams.get("plan"))),["creator","studio"].map(x=>period==="annual"?x+"-annual":x));
        assert.equal(await p.locator("#plan-free .tier-figure:visible").count(),1);
        assert.ok((await p.locator("#plan-free").boundingBox()).y <= (await p.locator("#plan-creator").boundingBox()).y);
        assert.ok(await links.evaluateAll(as=>as.every(a=>new URL(a.href).searchParams.get("variant")==="mp3")));
        const copy=await p.locator("#plan-creator").innerText();
        assert.ok(period==="annual"?copy.includes("$96")&&!copy.includes("$3.49"):copy.includes("$3.49")&&copy.includes("$9.99"));
        await p.locator(".billing-toggle").evaluate(el=>window.scrollBy({top:el.getBoundingClientRect().top-105,behavior:"instant"}));
        await capture(period);
      }
      // Observe whether the page would navigate, then cancel navigation inside the test.
      const attempted = await p.evaluate(() => {
        const accepted=[];
        const capture=e=>{accepted.push(!e.defaultPrevented);e.preventDefault();};
        document.addEventListener("click",capture);
        const link=document.querySelector("#plan-creator a[data-shipsite-checkout][data-billing=monthly]");
        link.click();link.click();
        window.dispatchEvent(new PageTransitionEvent("pageshow",{persisted:true}));
        link.click();
        document.removeEventListener("click",capture);
        return accepted;
      });
      assert.deepEqual(attempted,[true,false,true]);
      await p.goto(base+"/music-gift/");
      await p.getByText(/\$9\.90.*30.day/i).first().waitFor();
      await capture("gift");
      await p.evaluate(id=>localStorage.setItem("voicetosong.job",JSON.stringify({id,at:Date.now(),completed:true})),id);
      await p.goto(base+"/");
      const offer=p.locator('[data-upgrade-reason="after_result"]'), cta=offer.locator("[data-shipsite-checkout]");
      await offer.waitFor();
      assert.equal(await p.locator("[data-shipsite-example]:visible").count(),0);
      assert.match(await cta.getAttribute("href"),/moment=result/);
      await p.locator(".tool-download-locked").click();
      await p.locator('[data-shipsite-moment="export"][data-product=creator]').waitFor();
      assert.match(await cta.getAttribute("href"),/moment=export&variant=mp3/);
      assert.match(await offer.innerText(),/review your order before paying/i);
      assert.match(await offer.innerText(),/month until canceled/i);
      assert.match(await offer.innerText(),/\$3\.49.*\$9\.99/s);
      await offer.evaluate(el=>el.scrollIntoView({block:"center",behavior:"instant"}));
      await capture("result");
      await p.locator(".tool-download-locked").click();
      assert.equal(await p.evaluate(()=>window.__shipsiteEvents.filter(e=>e.name==="download_intent").length),1);
      assert.equal(await p.locator(".result-actions > :first-child").innerText(),"Copy free share link");
      await p.getByText("Manage or delete audio").click();
      p.once("dialog",d=>d.dismiss());
      await p.getByText("Delete entire song",{exact:true}).click();
      assert.deepEqual(deletions,[]);
      p.once("dialog",d=>d.accept());
      await p.getByText("Delete source clip only",{exact:true}).click();
      await p.getByText(/Source clip deleted/).waitFor();
      assert.ok(await p.locator(".tool-result").isVisible());
      p.once("dialog",d=>d.accept());
      await p.getByText("Delete entire song",{exact:true}).click();
      await p.getByText("Song deleted",{exact:true}).waitFor();
      assert.equal(await p.locator(".tool-result").count(),0);
      assert.deepEqual(deletions,["take","song"]);
      assert.deepEqual(orders,[]);
      assert.deepEqual(errors,[]);
      console.log(width,"plans, gift, restored result and download intent OK");
      await ctx.close();
    }
  } finally { await browser.close(); }
})().catch(err=>{console.error(err);process.exitCode=1;});

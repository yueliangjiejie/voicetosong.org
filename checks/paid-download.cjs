// Offline only. Real compiled UI, Worker routes and in-memory D1, test merchant.
const {chromium}=require(process.env.PLAYWRIGHT_PATH || "playwright");
const assert=require("node:assert/strict");
const fs=require("node:fs"),path=require("node:path");
const dir=process.env.QA_DIR,dist=path.resolve("dist");
(async()=>{
  const origin="https://voice.test";
  const {fixture,job}=await import("./gift-fixture.mjs");
  const {putAudio}=await import("../backend/store.mjs");
  const browser=await chromium.launch({executablePath:process.env.CHROME_PATH});
  const original=globalThis.fetch;
  try {
    for(const width of [390,1280]){
      const {env,db,api,merchant,provider,event}=await fixture();
      Object.assign(env,{DOWNLOAD_SIGNING_KEY:"T".repeat(32),PAYMENT_MERCHANT_ID:env.PAYMENT_TEST_MERCHANT_ID});
      const song=fs.readFileSync("public/sounds/sample-pop.mp3"),other="c".repeat(24);
      await putAudio(env,"song",song,"audio/mpeg");
      await putAudio(env,"other",fs.readFileSync("public/sounds/sample-edm.mp3"),"audio/mpeg");
      db.exec("UPDATE jobs SET duration_seconds=8; INSERT INTO jobs(id,owner_key,status,style,song_key,duration_seconds) VALUES('"+other+"','user:alice','done','edm','other',8)");
      globalThis.fetch=provider;
      const ctx=await browser.newContext({viewport:{width,height:860},acceptDownloads:true,serviceWorkers:"block",reducedMotion:"reduce"});
      const errors=[],downloads=[];
      let scenario="ok",user="alice";
      await ctx.route("**/*",async r=>{
        const req=r.request(),u=new URL(req.url()),route=u.pathname;
        if(u.origin==="https://checkout.example")return r.fulfill({contentType:"text/html",body:"<h1>Local checkout</h1>"});
        if(u.origin!==origin)return r.abort();
        if(route==="/api/generate/status")return r.fulfill({json:{connected:true,ready:true,max_audio_seconds:28}});
        if(route==="/api/gifts/offer")return r.fulfill({json:{enabled:true,price:"9.90"}});
        if(route.startsWith("/api/")){
          const headers={cookie:"shipsite_session="+user,accept:req.headers().accept||"application/json","content-type":"application/json"};
          const response=await api(new Request(u,{method:req.method(),headers,body:req.postDataBuffer()||undefined}));
          const h=Object.fromEntries(response.headers),status=response.status;
          let body=Buffer.from(await response.arrayBuffer());
          if(u.searchParams.has("dl")&&req.method()==="GET"&&status===200){
            if(scenario==="empty")body=Buffer.alloc(0);
            if(scenario==="short")body=body.subarray(0,150);
            if(scenario==="truncated")body=body.subarray(0,body.length-1024);
            if(scenario==="content")body[200]^=1;
            if(scenario==="wrong")h["content-type"]="text/plain";
            if(scenario==="offline")return r.abort();
            h["content-length"]=String(body.length);
          }
          // Playwright routes only the first request of an HTTP redirect chain.
          // Replay Location as a fresh, intercepted navigation, never over the network.
          if(status===302)return r.fulfill({contentType:"text/html",body:"<script>location.replace("+JSON.stringify(h.location)+")</script>"});
          return r.fulfill({status,headers:h,body});
        }
        const file=path.resolve(dist,"."+decodeURIComponent(route)+(route.endsWith("/")?"index.html":""));
        return file.startsWith(dist+"/")&&fs.existsSync(file)?r.fulfill({path:file}):r.abort();
      });
      const p=await ctx.newPage();p.setDefaultTimeout(6500);
      p.on("download",d=>downloads.push(d));p.on("pageerror",e=>errors.push(e.message));
      const save=async name=>{
        const box=p.locator(".tool-result");
        await box.evaluate(el=>el.scrollIntoView({block:"center",behavior:"instant"}));
        assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
        if(dir)await box.screenshot({path:path.join(dir,name+width+".png"),animations:"disabled"});
      };
      await p.goto(origin+"/pricing/");
      await p.evaluate(id=>localStorage.setItem("voicetosong.job",JSON.stringify({id,at:Date.now(),completed:true})),job);
      await p.goto(origin+"/");
      const cta=p.locator(".tool-message--offer [data-shipsite-checkout]");
      await cta.waitFor();
      assert.match(await cta.getAttribute("href"),new RegExp("song="+job));
      if(width===1280){
        await p.getByText("Compare plans",{exact:true}).first().click();
        await p.locator('#plan-creator [data-billing=monthly][href*="song="]').click();
      }else await cta.click();
      await p.waitForURL("https://checkout.example/**");
      assert.equal(merchant.length,1);
      const params=merchant[0].params;
      const tab=await ctx.newPage();
      await tab.goto(origin+"/pricing/");
      await tab.evaluate(id=>localStorage.setItem("voicetosong.job",JSON.stringify({id,at:Date.now(),completed:true})),other);
      await tab.goto(origin+"/");
      await tab.locator('.tool-result audio[src*="'+other+'"]').waitFor({state:"attached"});
      await tab.evaluate(id=>localStorage.setItem("voicetosong.job",JSON.stringify({id,at:Date.now(),completed:true})),other);
      await p.bringToFront();
      const mp3=p.getByRole("button",{name:/^(Download MP3|Retry MP3 download)$/});
      await p.goto(params.successUrl+"&status=cancel");
      await p.getByText("Checkout canceled",{exact:true}).waitFor();
      assert.equal(await mp3.count(),0);await save("cancel");
      await p.goto(params.successUrl);
      await p.getByText("Waiting for payment confirmation",{exact:true}).waitFor();
      assert.equal(await mp3.count(),0);
      await p.locator('.tool-result audio[src*="'+job+'"]').waitFor({state:"attached"});
      assert.equal(await p.getByText("Resume checkout").count(),0);
      await save("pending");
      assert.equal(await p.evaluate(()=>JSON.parse(localStorage.getItem("voicetosong.job")).id),other);
      const result=await event("subscription",{orderMerchantExternalId:"local",orderMetadata:params.metadata,chargedAmount:"9.99"});
      assert.equal(result.status,200);
      await p.getByRole("button",{name:"Check payment"}).click();
      await mp3.waitFor();
      await p.reload();
      await mp3.waitFor();
      await p.locator('.tool-result audio[src*="'+job+'"]').waitFor({state:"attached"});
      await save("paid");
      const count=()=>db.prepare("SELECT count(*) n FROM shipsite_events WHERE name='entitlement_usage'").get().n;
      for(scenario of ["empty","short","truncated","content","wrong","offline"]){
        await mp3.click();
        await p.getByText(/Retrying won’t charge you again/).waitFor();
        assert.equal(downloads.length,0);assert.equal(count(),0);
      }
      assert.equal(db.prepare("SELECT count(*) n FROM shipsite_events WHERE name IN ('export','mp3_download_started')").get().n,0);
      await save("retry");
      scenario="ok";
      for(let i=0;i<2;i++){
        const [file]=await Promise.all([p.waitForEvent("download"),mp3.click()]);
        assert.deepEqual(fs.readFileSync(await file.path()),song);
        assert.equal(count(),1);
        assert.equal(merchant.length,1);
        if(dir&&i===0&&width===390)await file.saveAs(path.join(dir,"verified.mp3"));
      }
      await save("complete");
      assert.equal(db.prepare("SELECT count(*) n FROM shipsite_events WHERE name='export'").get().n,1);
      assert.equal(db.prepare("SELECT used_count FROM fulfillment_ledger WHERE entitlement_key='downloads_per_month'").get().used_count,1);
      user="bob";await p.reload();
      await p.getByText(/couldn’t find this checkout/).waitFor();
      assert.equal(await mp3.count(),0);
      assert.equal(await p.locator(".tool-result").count(),0);
      assert.deepEqual(errors,[]);
      console.log({width,downloads:downloads.length,checkouts:merchant.length,usage:count(),bytes:song.length});
      await ctx.close();
    }
  } finally {globalThis.fetch=original;await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});

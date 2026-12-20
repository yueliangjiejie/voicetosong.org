// Run against the local export. No microphone, production requests or purchases.
const { chromium } = require(process.env.PLAYWRIGHT_PATH || "playwright");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const base = "https://voicetosong.org";
const dir = process.env.QA_DIR || ".cache/journey";
fs.mkdirSync(dir,{recursive:true});
function tone(seconds) {
  const b=Buffer.alloc(44+16000*seconds);
  b.write("RIFF"); b.write("WAVEfmt ",8); b.write("data",36);
  for(const [at,v] of [[4,b.length-8],[16,16],[24,8000],[28,16000],[40,b.length-44]])b.writeUInt32LE(v,at);
  for(const [at,v] of [[20,1],[22,1],[32,2],[34,16]])b.writeUInt16LE(v,at);
  for(let i=0;i<8000*seconds;i++)b.writeInt16LE(Math.round(6000*Math.sin(i*0.15)),44+i*2);
  return {name:"tone.wav",mimeType:"audio/wav",buffer:b};
}
(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROME_PATH});
  try {
    for(const width of [390,1280]){
      const p=await browser.newPage({viewport:{width,height:844},hasTouch:width===390,serviceWorkers:"block"});
      p.setDefaultTimeout(10000);
      const errors=[];
      let release, priceMode="slow";
      const gate=new Promise(resolve=>{release=resolve});
      p.on("pageerror",e=>errors.push(e.message));
      await p.route("**/*",async r=>{
        const u=new URL(r.request().url());
        if(u.origin!==base)return r.abort();
        if(u.pathname==="/api/gifts/offer"){
          if(priceMode==="slow")await gate;
          return priceMode==="error"?r.fulfill({status:503}):r.fulfill({json:{enabled:true,price:"9.90",orders:[]}});
        }
        if(u.pathname==="/api/generate"||u.pathname.includes("contact")&&r.request().method()==="POST")errors.push(u.pathname);
        if(u.pathname.startsWith("/api/"))return r.fulfill({json:{ready:true,connected:true,max_audio_seconds:28,signed_in:true,plan:"free",allowance:{used:4,limit:30,period:"month"}}});
        const file=path.resolve("dist","."+decodeURIComponent(u.pathname)+(u.pathname.endsWith("/")?"index.html":""));
        return file.startsWith(path.resolve("dist")+"/")&&fs.existsSync(file)?r.fulfill({path:file}):r.abort();
      });
      const go=async route=>{
        await p.goto(base+route);
        await p.evaluate(()=>document.fonts.ready);
        assert.doesNotMatch(await p.locator("main").innerText(),/个性化音乐礼物|圣诞版|sent whole/);
        assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),route+" overflow");
      };
      const snap=name=>p.screenshot({path:dir+"/"+name+width+".png"});
      await go("/");
      await p.locator(".record-btn:enabled").waitFor();
      const sample=p.locator("[data-shipsite-example]");
      if(width===390)await sample.tap(); else await sample.press("Enter");
      await p.locator(".voice-ready").waitFor();
      await p.getByText(/26 songs left this month/).waitFor();
      await p.locator("#vts-style").selectOption("ballad");
      await p.locator(".voice-ready").evaluate(el=>el.scrollIntoView({block:"center",behavior:"instant"}));
      await snap("sample");
      await p.getByText("Paid MP3 downloads",{exact:true}).click();
      await p.getByRole("dialog").waitFor();
      await snap("compare");
      await p.goBack();
      await p.getByRole("dialog").waitFor({state:"hidden"});
      assert.equal(await p.locator("#vts-style").inputValue(),"ballad");
      const own=p.getByRole("button",{name:"Record my own voice"});
      if(width===390)await own.tap();else await own.press("Enter");
      await p.waitForFunction(()=>document.activeElement.matches(".record-btn"));
      assert.equal(await p.locator(".voice-ready,.is-recording").count(),0);
      const input=p.locator("input[name=take]");
      await input.setInputFiles(tone(.5));
      await p.getByText("Record at least one second.",{exact:true}).waitFor();
      await input.setInputFiles({name:"oversize.wav",mimeType:"audio/wav",buffer:Buffer.alloc(21*1048576)});
      await p.getByText(/21.0 MB.*smaller.*20 MB/).waitFor();
      await input.setInputFiles(tone(28));
      await p.locator(".voice-ready").waitFor();
      assert.match(await p.locator(".voice-ready__facts").innerText(),/0:28/);
      await input.setInputFiles(tone(45));
      await p.locator("#clip-start").fill("5");
      await p.locator("#clip-length").fill("8");
      await p.getByText("Paid MP3 downloads",{exact:true}).click();
      await p.getByRole("button",{name:"Back to my clip"}).click();
      assert.equal(await p.locator("#clip-start").inputValue(),"5");
      assert.equal(await p.locator("#clip-length").inputValue(),"8");
      await p.getByRole("button",{name:"Use this clip"}).click();
      await p.locator(".voice-ready").waitFor();
      assert.match(await p.locator(".voice-ready__facts").innerText(),/0:08/);
      console.log(width,"sample, quota, focus, pricing, 0.5/28/45 seconds and 21 MB OK");
      await go("/contact/");
      const contact=p.getByRole("link",{name:"Write to us",exact:true});
      assert((await contact.boundingBox()).y<844);
      await contact.press("Enter");
      await p.waitForFunction(()=>document.activeElement.id==="write");
      await p.waitForFunction(()=>document.querySelector("#write").getBoundingClientRect().top<190);
      await snap("contact");
      await go("/privacy/");
      await go("/turn-your-voice-into-a-song/");
      await go("/music-gift/");
      await p.locator(".mg-price").filter({hasText:/Checking gift price/}).waitFor();
      const name=p.locator("input[required]").first();
      await name.fill("Taylor");
      const y=await name.evaluate(el=>el.getBoundingClientRect().top+scrollY);
      release();
      await p.locator(".mg-price").filter({hasText:/9.90/}).waitFor();
      assert(await name.evaluate(el=>document.activeElement===el));
      assert.equal(await name.inputValue(),"Taylor");
      assert.ok(Math.abs(y-await name.evaluate(el=>el.getBoundingClientRect().top+scrollY))<2,"price shift");
      priceMode="error";
      await go("/music-gift/");
      const retry=p.getByRole("button",{name:"Check again",exact:true});
      await retry.waitFor();
      assert.doesNotMatch(await p.locator(".mg-free").innerText(),/Free|9.90/);
      priceMode="retry";
      await retry.click();
      await p.locator(".mg-free").filter({hasText:/9.90/}).waitFor();
      console.log(width,"contact, storage, gift price delay, failure and retry OK");
      await go("/demos/");
      const tracks=p.locator("#compare button");
      assert.equal(await tracks.count(),5);
      for(let i=0;i<5;i++){
        await tracks.nth(i).click();
        await p.waitForFunction(()=>{const a=document.querySelector("#compare audio");return !a.paused&&a.currentTime>.12&&a.duration>7.8&&a.duration<8.2});
        assert.equal(await tracks.nth(i).getAttribute("aria-pressed"),"true");
      }
      await snap("demos");
      await go("/audio-joiner/");
      await p.locator(".join-drop input").setInputFiles([tone(2),tone(3)]);
      await p.getByRole("button",{name:"Join as MP3"}).click();
      await p.waitForFunction(()=>document.querySelector(".join-bottom audio")?.duration>=4.9);
      const [dl]=await Promise.all([p.waitForEvent("download"),p.locator(".join-bottom a[download]").click()]);
      assert(fs.statSync(await dl.path()).size>20000);
      assert.deepEqual(errors,[]);
      console.log(width,"5 audio demos, joiner playback and download OK");
      await p.close();
    }
  } finally { await browser.close(); }
})().catch(e=>{console.error(e);process.exitCode=1});

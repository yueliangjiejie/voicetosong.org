// Regression: the uploaded take is locked visibly while the same job runs.
// All requests, including generation, are fulfilled locally; no real jobs,
// accounts, payment, microphone access, or external audio are used.
const { chromium } = require(process.env.PLAYWRIGHT_PATH || 'playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const esbuild = require('esbuild');
const origin = 'https://vts-swap.test';
const fixture = fs.readFileSync('public/sounds/sample-voice-8s.wav');
const css = fs.readFileSync('app/globals.css', 'utf8');
const bundle = esbuild.buildSync({stdin:{contents:'import Tool from "./components/native/VoiceToSongTool";import {createRoot} from "react-dom/client";createRoot(document.getElementById("root")).render(<Tool pricingHref="/pricing/" home />)',resolveDir:process.cwd(),loader:'tsx'},bundle:true,write:false,loader:{".css":"empty"},jsx:'automatic',tsconfig:'tsconfig.json',define:{'process.env.NODE_ENV':'"production"','process.env.NEXT_PUBLIC_BUILD_ENV':'"test"'},alias:{'next/link':'react'}}).outputFiles[0].text;
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROME_PATH,headless:true,args:['--disable-background-networking']});
 try {
  for(const width of [390,1280]) for(const outcome of ['success','error']) {
   const page=await browser.newPage({viewport:{width,height:844},isMobile:width===390,hasTouch:width===390,serviceWorkers:'block'});
   let release,starts=0,pickers=0,polls=0;const errors=[];
   const gate=new Promise(resolve=>{release=resolve});
   page.on('pageerror',e=>errors.push(e.message));page.on('filechooser',()=>pickers++);
   try {
    await page.route('**/*',async r=>{
     const u=new URL(r.request().url()),s=u.pathname;
     if(u.origin!==origin)return r.abort();
     if(r.request().resourceType()==='document')return r.fulfill({contentType:'text/html',body:'<meta name="viewport" content="width=device-width,initial-scale=1"><style>'+css+'</style><div id="root"></div>'});
     if(s==='/api/generate/status')return r.fulfill({json:{connected:true,ready:true,max_audio_seconds:28,max_upload_bytes:20971520}});
     if(s==='/api/auth/me')return r.fulfill({json:{signed_in:true,plan:'free',allowance:{used:0,limit:10,period:'month'}}});
     if(s==='/api/generate'){starts++;await gate;return outcome==='error'?r.fulfill({status:503,json:{error:'provider_error'}}):r.fulfill({json:{job:{id:'1234567890abcdef12345678',status:'working'}}});}
     if(s==='/api/generate/1234567890abcdef12345678'){polls++;return r.fulfill({json:{status:'done',result:{audio_url:'/result.wav',duration_seconds:8}}});}
     if(s==='/result.wav')return r.fulfill({contentType:'audio/wav',body:fixture});
     if(s.startsWith('/api/'))return r.fulfill({json:{}});
     return r.abort();
    });
    await page.goto(origin+'/'); await page.addScriptTag({content:bundle});
    const input=page.locator('input[name=take]');await input.setInputFiles({name:'fixture.wav',mimeType:'audio/wav',buffer:fixture});
    const swap=page.locator('.dropzone--swap'); await swap.waitFor();
    const original=await page.locator('audio[src^="blob:"]').first().getAttribute('src');assert.ok(original);
    await page.locator('#vts-style').selectOption('ballad');
    const primary=page.locator('[data-tool-primary]');await primary.click();
    const locked=page.locator('[data-take-locked=working]');await locked.waitFor();
    await page.waitForFunction(()=>document.querySelector('.stage-line'));
    assert.equal(await page.locator('input[name=take],.dropzone--swap').count(),0,'no hidden label or file control active');
    assert.equal(await page.getByRole('button',{name:'Replace',exact:true}).count(),0,'no disabled pseudo-action');
    assert.equal(await page.getByRole('button',{name:'Start over',exact:true}).count(),0);
    assert.equal(await page.locator('#vts-style').isDisabled(),true);
    assert.match(await locked.innerText(),/Recording locked.*\n.*swap it once this run ends/i);
    const box=await locked.boundingBox();
    for(let i=0;i<4;i++)width===390?await page.touchscreen.tap(box.x+box.width/2,box.y+box.height/2):await page.mouse.click(box.x+box.width/2,box.y+box.height/2);
    assert.equal(pickers,0,'status taps must not open the picker');
    assert.equal(await page.locator('audio[src^="blob:"]').first().getAttribute('src'),original);
    assert.equal(await page.locator('#vts-style').inputValue(),'ballad');
    assert.equal(await page.getByRole('button',{name:'Preview voice'}).isEnabled(),true);
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true,'no horizontal overflow');
    await page.waitForRequest(req=>req.url()===origin+'/api/generate',{timeout:3000}).catch(()=>{});
    assert.equal(starts,1);release();
    if(outcome==='success')await page.locator('.tool-result').waitFor({timeout:12000});
    else await page.locator('.tool-card[data-state="error"]').waitFor({timeout:12000});
    await swap.waitFor();
    assert.equal(await page.locator('input[name=take]').isEnabled(),true,'swap re-enabled');
    const replace=page.getByRole('button',{name:'Replace',exact:true});
    const [chooser]=await Promise.all([page.waitForEvent('filechooser'),replace.click()]);
    await chooser.element().dispatchEvent('cancel',{bubbles:true});
    await page.getByText('Your recording is unchanged.',{exact:true}).waitFor();
    assert.equal(await page.locator('audio[src^="blob:"]').first().getAttribute('src'),original,'cancel keeps original recording');
    assert.equal(starts,1,'no duplicate generation');assert.equal(pickers,1);
    assert.deepEqual(errors,[]);console.log(JSON.stringify({width,outcome,starts,polls,pickers,recovered:true}));
   } finally{release();await page.close();}
  }
 }finally{await browser.close();}
})().catch(err=>{console.error(err);process.exitCode=1});

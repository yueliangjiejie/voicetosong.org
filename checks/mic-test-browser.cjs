const {chromium}=require(process.env.PLAYWRIGHT_PATH||'playwright');
const assert=require('node:assert/strict');
const base=process.argv[2]||'http://127.0.0.1:8927';
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||undefined,args:['--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream']});
 try {
  for(const width of [390,1280]){
   const page=await browser.newPage({viewport:{width,height:844},hasTouch:width===390,isMobile:width===390});
   const requests=[];
   await page.route('**/*',async route=>{
    const u=new URL(route.request().url());
    if(u.origin!==new URL(base).origin)return route.abort();
    if(u.pathname.startsWith('/api/')){requests.push({path:u.pathname,body:route.request().postData()});return route.fulfill({status:200,contentType:'application/json',body:'{}'});}
    return route.continue();
   });
   await page.addInitScript(()=>{
    const get=navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
    window.qaMic={calls:0,tracks:[],mode:'normal'};
    navigator.mediaDevices.getUserMedia=async constraints=>{
     window.qaMic.calls++;
     if(window.qaMic.mode==='deny')throw new DOMException('denied','NotAllowedError');
     if(window.qaMic.mode==='missing')throw new DOMException('missing','NotFoundError');
     if(window.qaMic.mode==='late')await new Promise(resolve=>setTimeout(resolve,1000));
     const stream=await get(constraints);window.qaMic.tracks.push(...stream.getTracks());return stream;
    };
   });
   await page.goto(base+'/mic-test/',{waitUntil:'load'});
   const tester=page.locator('[data-mic-test-state]');
   const start=page.getByRole('button',{name:'Test my microphone',exact:true});
   await start.waitFor();assert.equal(await page.evaluate(()=>window.qaMic.calls),0);
   await page.evaluate(()=>window.qaMic.mode='deny');await start.click();
   await page.getByRole('alert').filter({hasText:'Microphone access was not granted'}).waitFor();
   await page.evaluate(()=>window.qaMic.mode='missing');await page.getByRole('button',{name:'Test again'}).click();
   await page.getByRole('alert').filter({hasText:'No matching microphone'}).waitFor();
   await page.evaluate(()=>window.qaMic.mode='late');await page.getByRole('button',{name:'Test again'}).click();
   await page.getByRole('button',{name:'Cancel microphone request'}).click();await page.waitForTimeout(1800);
   assert.equal(await tester.getAttribute('data-mic-test-state'),'idle');
   assert.ok(await page.evaluate(()=>window.qaMic.tracks.every(t=>t.readyState==='ended')));
   await page.evaluate(()=>window.qaMic.mode='normal');await start.click();
   await page.locator('[data-mic-test-state="live"]').waitFor();
   await page.getByRole('combobox',{name:'Microphone'}).waitFor();
   await page.waitForFunction(()=>parseInt(document.querySelector('[data-testid=mic-level]').textContent)>-96);
   await page.getByRole('button',{name:'Record 5-second sample'}).click();
   await page.locator('[data-mic-test-state="ready"]').waitFor({timeout:10000});
   assert.ok(await page.evaluate(()=>window.qaMic.tracks.every(t=>t.readyState==='ended')));
   const audio=tester.locator('audio');await audio.waitFor();
   assert.ok((await audio.getAttribute('src')).startsWith('blob:'));
   // Click is explicit: playback must run to its natural end.
   await audio.evaluate(a=>a.play());
   await page.waitForFunction(()=>document.querySelector('[data-mic-test-state] audio')?.ended,{},{timeout:12000});
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
   assert.equal(await page.locator('link[rel=canonical]').getAttribute('href'),'https://voicetosong.org/mic-test/');
   assert.equal(requests.filter(r=>r.path.includes('/generate')||r.path.includes('/pay')).length,0);
   assert.ok(requests.filter(r=>r.body).every(r=>!r.body.includes('deviceId')&&!r.body.includes('audio/')));
   console.log('PASS standalone',width,'denied/missing/cancel late grant/device/meter/5s playback/release/no upload');
   await page.goto(base+'/',{waitUntil:'load'});
   await page.getByRole('button',{name:'Test your microphone',exact:true}).click();
   await page.getByRole('dialog',{name:'Test your microphone'}).waitFor();
   assert.equal(await page.evaluate(()=>window.qaMic.calls),0);
   await page.getByRole('button',{name:'Test my microphone',exact:true}).click();
   await page.locator('[data-mic-test-state="live"]').waitFor();
   await page.getByRole('button',{name:'Close test'}).click();
   assert.ok(await page.evaluate(()=>window.qaMic.tracks.every(t=>t.readyState==='ended')));
   assert.equal(await page.locator('dialog[open]').count(),0);
   assert.ok(await page.locator('.record-btn').isEnabled());
   assert.ok(await page.locator('input[type=file]').count());
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
   await page.getByRole('button',{name:'Test your microphone',exact:true}).click();
   await page.getByRole('button',{name:'Test my microphone',exact:true}).click();
   await page.locator('[data-mic-test-state="live"]').waitFor();
   await page.keyboard.press('Escape');
   await page.locator('dialog.mic-dialog').waitFor({state:'detached'});
   assert.ok(await page.evaluate(()=>window.qaMic.tracks.every(t=>t.readyState==='ended')));
   // Complete the optional test, then use the untouched primary recorder.
   await page.getByRole('button',{name:'Test your microphone',exact:true}).click();
   await page.getByRole('button',{name:'Test my microphone',exact:true}).click();
   await page.locator('[data-mic-test-state="live"]').waitFor();
   await page.getByRole('button',{name:'Record 5-second sample'}).click();
   await page.locator('[data-mic-test-state="ready"]').waitFor({timeout:10000});
   await page.locator('.mic-dialog audio').evaluate(a=>a.play());
   await page.waitForFunction(()=>document.querySelector('.mic-dialog audio')?.ended,{},{timeout:12000});
   await page.getByRole('button',{name:'Close test'}).click();
   await page.locator('.record-btn').click();
   await page.waitForFunction(()=>document.querySelector('.record-btn')?.classList.contains('is-recording'));
   await page.waitForTimeout(1800);
   await page.locator('.record-btn').click();
   await page.locator('.voice-ready__name').waitFor();
   assert.match(await page.locator('.voice-ready__name').textContent(),/voice-recording/);
   assert.ok(await page.evaluate(()=>window.qaMic.tracks.every(t=>t.readyState==='ended')));
   const names=await page.evaluate(()=>window.__shipsiteEvents?.map(e=>e.name)||[]);
   assert.equal(names.filter(n=>n==='mic_test_inline_completed').length,1);
   assert.equal(names.filter(n=>n==='mic_test_inline_record_started').length,1);
   assert.equal(names.filter(n=>n==='mic_test_inline_song_completed').length,0);
   assert.equal(requests.filter(r=>r.path.startsWith('/api/generate')&&r.path!=='/api/generate/status').length,0);
   console.log('PASS homepage' ,width,'explicit permission, close/Escape releases tracks, original record/upload intact');
   await page.close();
  }
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exit(1)});

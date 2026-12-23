const {chromium}=require(process.env.PLAYWRIGHT_PATH||'playwright');
const assert=require('node:assert/strict');
const base=process.argv[2]||'http://127.0.0.1:8921';
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||undefined});
 try {
  for (const width of [390,1280]) {
   const page=await browser.newPage({viewport:{width,height:844},hasTouch:width===390,isMobile:width===390});
   const external=[]; const api=[];
   await page.route('**/*',async route=>{
    const url=new URL(route.request().url());
    if(url.origin!==new URL(base).origin){if(!['blob:','data:'].includes(url.protocol))external.push(url.origin);return route.abort();}
    if(url.pathname.startsWith('/api/')){api.push(url.pathname);return route.fulfill({status:200,contentType:'application/json',body:'{}'});}
    return route.continue();
   });
   await page.goto(base+'/tap-bpm/',{waitUntil:'networkidle'});
   const tap=page.getByRole('button',{name:'Tap the beat or press Space'});
   await tap.waitFor();
   const value=page.getByTestId('tap-value');
   assert.equal(await value.textContent(),'—');
   // These real touch/click and keyboard events are spaced in the browser using
   // a controlled performance clock, giving us exact, reproducible 120 BPM.
   await page.clock.install();
   await page.clock.pauseAt(new Date(Date.now()+1000));
   const hit=()=>width===390?tap.tap():tap.click();
   await hit();
   assert.equal(await value.textContent(),'—');
   await page.clock.runFor(500);
   await hit();
   assert.equal(await value.textContent(),'120.0');
   await page.clock.runFor(500);
   if(width===390) await hit(); else await page.keyboard.press('Space');
   await page.clock.runFor(500);
   if(width===390) await hit(); else await page.keyboard.press('Enter');
   assert.equal(await value.textContent(),'120.0');
   await page.getByText('Accepted taps: 4',{exact:true}).waitFor();
   // Fast repeat should leave the count and BPM unchanged.
   await page.clock.runFor(100);
   await hit();
   assert.equal(await value.textContent(),'120.0');
   await page.getByText('Accepted taps: 4',{exact:true}).waitFor();
   await page.clock.runFor(3000);
   await page.getByText('Paused. Tap again to start a fresh count.').waitFor();
   assert.equal(await value.textContent(),'120.0');
   await hit();
   assert.equal(await value.textContent(),'—');
   await page.getByText('Accepted taps: 1',{exact:true}).waitFor();
   await page.getByRole('button',{name:'Reset'}).click();
   await page.getByText('Accepted taps: 0',{exact:true}).waitFor();
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
   assert.equal(await page.locator('link[rel=canonical]').getAttribute('href'),'https://voicetosong.org/tap-bpm/');
   assert.ok((await page.locator('meta[name=robots]').evaluateAll(nodes=>nodes.map(n=>n.content))).every(content=>!content.includes('noindex')));
   assert.equal(api.filter(p=>p.includes('generate')||p.includes('pay')).length,0);
   console.log('PASS',width,'px',width===390?'touch':'pointer + space + Enter','500ms intervals → 120.0 BPM; double tap ignored; idle restart/reset/canonical; blocked external origins',new Set(external).size);
   await page.close();
  }
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});

const {chromium}=require(process.env.PLAYWRIGHT_PATH||'playwright');
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const path=require('node:path');
const base=process.argv[2]||'http://127.0.0.1:8917';
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||undefined});
 try {
  for (const width of [390,1280]) {
   const page=await browser.newPage({viewport:{width,height:844},acceptDownloads:true});
   const external=[];
   await page.route('**/*',async route=>{
    const url=new URL(route.request().url());
    if(url.origin!==new URL(base).origin){if(!['blob:','data:'].includes(url.protocol))external.push(url.origin);return route.abort();}
    if(url.pathname.startsWith('/api/'))return route.fulfill({status:200,contentType:'application/json',body:'{}'});
    return route.continue();
   });
   // Asset links and local analytics only; the test browser is excluded from production traffic.
   await page.goto(base+'/audio-trimmer/',{waitUntil:'domcontentloaded'});
   await page.getByRole('button',{name:'Try an 8-second sample'}).click();
   await page.getByText('8-second sample voice').waitFor();
   const numbers=page.getByRole('spinbutton');
   await numbers.nth(0).fill('1.25');await numbers.nth(1).fill('3.75');
   await page.getByText('2.50 seconds selected').waitFor();
   await page.getByRole('button',{name:'Preview selection'}).click();
   const preview=page.getByLabel('Preview selected range');await preview.waitFor();
   await preview.evaluate(a=>a.play());
   await page.waitForFunction(()=>document.querySelector('audio[aria-label="Preview selected range"]').ended,null,{timeout:10000});
   await page.getByRole('button',{name:'Trim as WAV'}).click();
   const wav=page.getByRole('link',{name:'Download WAV'});
   await wav.waitFor();
   const [dw]=await Promise.all([page.waitForEvent('download'),wav.click()]);
   const wavBytes=await fs.readFile(await dw.path());assert.equal(wavBytes.subarray(0,4).toString(),'RIFF');
   const sampleRate=wavBytes.readUInt32LE(24),channels=wavBytes.readUInt16LE(22),pcm=wavBytes.readUInt32LE(40);
   assert.ok(Math.abs(pcm/(sampleRate*channels*2)-2.5)<.001);
   await page.getByRole('button',{name:'Trim as MP3'}).click();
   const mp3=page.getByRole('link',{name:'Download MP3'});
   await mp3.waitFor({timeout:15000});
   const [dm]=await Promise.all([page.waitForEvent('download'),mp3.click()]);
   const mpBytes=await fs.readFile(await dm.path());assert.ok(mpBytes.length>20000);
   const result=page.getByLabel('Preview trimmed result');await result.evaluate(a=>a.play());
   await page.waitForFunction(()=>document.querySelector('audio[aria-label="Preview trimmed result"]').ended,null,{timeout:10000});
   await numbers.nth(0).fill('4');await numbers.nth(1).fill('1');assert.equal(await page.getByRole('button',{name:'Trim as MP3'}).isDisabled(),true);
   assert.equal(await mp3.count(),0,'stale result after changing selection');
   await page.getByRole('button',{name:'Reset range'}).click();
   assert.equal(await page.getByRole('button',{name:'Trim as MP3'}).isEnabled(),true);
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
   const canonical=await page.locator('link[rel=canonical]').getAttribute('href');
   assert.equal(canonical,'https://voicetosong.org/audio-trimmer/');
   console.log('PASS',width,'px sample→2.50s selected→played→downloaded',wavBytes.length,'WAV bytes and',mpBytes.length,'MP3 bytes; invalid/reset and canonical passed; external requests blocked:',[...new Set(external)].length);
   await page.close();
  }
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});

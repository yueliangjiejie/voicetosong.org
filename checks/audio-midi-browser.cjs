const {chromium}=require(process.env.PLAYWRIGHT_PATH||'playwright');
const assert=require('node:assert/strict');
const fs=require('node:fs/promises'), os=require('node:os'),path=require('node:path');
const {execFileSync}=require('node:child_process');
const base=process.argv[2]||'http://127.0.0.1:8921';
function testWav(silent=false) {
 const rate=44100,length=2.4*rate,b=Buffer.alloc(44+length*2);
 b.write('RIFF',0);b.writeUInt32LE(b.length-8,4);b.write('WAVEfmt ',8);b.writeUInt32LE(16,16);b.writeUInt16LE(1,20);b.writeUInt16LE(1,22);b.writeUInt32LE(rate,24);b.writeUInt32LE(rate*2,28);b.writeUInt16LE(2,32);b.writeUInt16LE(16,34);b.write('data',36);b.writeUInt32LE(length*2,40);
 for(let i=0;i<length&&!silent;i++){const t=i/rate,k=Math.floor(t/.8),local=t% .8,f=440*2**(([57,60,64][k]-69)/12);if(local>.08&&local<.68)b.writeInt16LE(Math.round(14000*Math.min(1,(local-.08)/.01,(.68-local)/.01)*Math.sin(2*Math.PI*f*local)),44+i*2);}
 return b;
}
function midiPitches(b){
 assert.equal(b.toString('ascii',0,4),'MThd');assert.equal(b.readUInt32BE(4),6);assert.equal(b.readUInt16BE(8),0);assert.equal(b.readUInt16BE(10),1);assert.equal(b.readUInt16BE(12),480);assert.equal(b.toString('ascii',14,18),'MTrk');assert.equal(b.readUInt32BE(18),b.length-22);
 let off=22,ends=0,notes=[],active=null;
 const vlq=()=>{let val=0,x;do{assert.ok(off<b.length);x=b[off++];val=(val<<7)|(x&127);}while(x&128);return val;};
 while(off<b.length){vlq();const s=b[off++];if(s===255){const kind=b[off++],n=vlq();off+=n;if(kind===47){assert.equal(off,b.length);ends++;}}else if(s===192){off++;}else if(s===144){assert.equal(active,null);active=b[off++];notes.push(active);assert.ok(b[off++]>0);}else if(s===128){assert.equal(b[off++],active);assert.equal(b[off++],0);active=null;}else assert.fail('Bad MIDI status '+s);}
 assert.equal(ends,1);assert.equal(active,null);return notes;
}
(async()=>{
 const tmp=await fs.mkdtemp(path.join(os.tmpdir(),'vts-midi-fixtures-'));
 const wav=testWav(),wavPath=path.join(tmp,'melody.wav'),mp3Path=path.join(tmp,'melody.mp3');
 await fs.writeFile(wavPath,wav);
 execFileSync('ffmpeg',['-v','error','-i',wavPath,'-codec:a','libmp3lame','-b:a','96k',mp3Path]);
 const mp3=await fs.readFile(mp3Path);
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||undefined});
 try{
  for(const width of [390,1280]){
   const page=await browser.newPage({viewport:{width,height:844},acceptDownloads:true});
   let nonlocal=0,api=0;
   await page.route('**/*',route=>{const u=new URL(route.request().url());if(u.origin!==new URL(base).origin){if(!['data:','blob:'].includes(u.protocol))nonlocal++;return route.abort();}if(u.pathname.startsWith('/api/')){api++;return route.fulfill({status:200,contentType:'application/json',body:'{}'});}return route.continue();});
   await page.goto(base+'/audio-to-midi/',{waitUntil:'domcontentloaded'});
   await page.getByRole('button',{name:'Try a melody sample'}).click();
   await page.getByText('5-second melody sample').waitFor();
   const convert=page.getByRole('button',{name:'Convert to MIDI'});
   await convert.click();
   await page.getByText(/8 notes ·/).waitFor();
   const dl=page.getByRole('link',{name:'Download MIDI'});
   const getMidi=async(expected)=>{const [d]=await Promise.all([page.waitForEvent('download'),dl.click()]);const b=await fs.readFile(await d.path());assert.equal(d.suggestedFilename(),'detected-melody.mid');assert.deepEqual(midiPitches(b),expected);return b.length;};
   const bytes=await getMidi([60,64,67,67,72,69,67,60]);
   const preview=page.getByLabel('Detected melody preview');await preview.evaluate(a=>a.play());
   await page.waitForFunction(()=>document.querySelector('audio[aria-label="Detected melody preview"]').ended,null,{timeout:10000});
   const input=page.getByLabel('Choose audio file');
   await input.setInputFiles({name:'test-melody.wav',mimeType:'audio/wav',buffer:wav});
   await page.getByText('test-melody.wav').waitFor();assert.equal(await dl.count(),0);
   await convert.click();await page.getByText(/3 notes ·/).waitFor();const wavBytes=await getMidi([57,60,64]);
   await input.setInputFiles({name:'test-melody.mp3',mimeType:'audio/mpeg',buffer:mp3});
   await page.getByText('test-melody.mp3').waitFor();
   await convert.click();await page.getByText(/3 notes ·/).waitFor();const mp3Bytes=await getMidi([57,60,64]);
   await input.setInputFiles({name:'silent.wav',mimeType:'audio/wav',buffer:testWav(true)});
   await page.getByText('silent.wav').waitFor();
   await convert.click();await page.getByRole('alert').getByText(/No stable melody found/).waitFor();assert.equal(await dl.count(),0);
   await page.getByRole('button',{name:'Clear audio'}).click();assert.equal(await convert.count(),0);
   await input.setInputFiles({name:'broken.wav',mimeType:'audio/wav',buffer:Buffer.from('bad data')});
   await page.getByRole('alert').getByText(/Couldn’t decode this audio/).waitFor();assert.equal(await dl.count(),0);
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
   assert.equal(await page.locator('link[rel=canonical]').getAttribute('href'),'https://voicetosong.org/audio-to-midi/');
   console.log('PASS',width,'px sample/actual WAV/actual MP3→valid MIDI',bytes,wavBytes,mp3Bytes,'bytes; preview played to end; silence, broken input, reset, canonical and no overflow; intercepted external/API requests:',nonlocal,api);
   await page.close();
  }
 }finally{await browser.close();await fs.rm(tmp,{recursive:true,force:true});}
})().catch(e=>{console.error(e);process.exitCode=1;});

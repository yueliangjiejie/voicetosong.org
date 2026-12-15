// Run against a local production export served on port 3000 and an isolated Chrome CDP instance on port 9236.
// Gate for /audio-joiner/: three local sample takes are injected, then
// per-take preview, reorder, remove, the joined MP3 export and the real file
// download are exercised. fetch/XHR/sendBeacon are wrapped before any page
// script runs and must show that nothing (least of all audio data) is sent
// anywhere: the join happens entirely in the browser.
const fs=require('node:fs'),assert=require('node:assert/strict'),os=require('node:os'),path=require('node:path');
const work=fs.mkdtempSync(path.join(os.tmpdir(),'voicetosong-audio-joiner-check-'));
function tone(name,seconds,hz){
 const frames=Math.round(44100*seconds),wav=Buffer.alloc(44+frames*4);
 wav.write('RIFF');wav.writeUInt32LE(wav.length-8,4);wav.write('WAVEfmt ',8);wav.writeUInt32LE(16,16);wav.writeUInt16LE(1,20);wav.writeUInt16LE(2,22);wav.writeUInt32LE(44100,24);wav.writeUInt32LE(176400,28);wav.writeUInt16LE(4,32);wav.writeUInt16LE(16,34);wav.write('data',36);wav.writeUInt32LE(frames*4,40);
 for(let i=0;i<frames;i++){const v=Math.round(Math.sin(i/44100*2*Math.PI*hz)*4096);wav.writeInt16LE(v,44+i*4);wav.writeInt16LE(v,46+i*4);}
 const file=path.join(work,name);fs.writeFileSync(file,wav);return file;
}
// Distinct lengths keep the three list rows and the joined export apart.
const fixtureA=tone('tone-a.wav',3,440),fixtureB=tone('tone-b.wav',2,660),fixtureC=tone('tone-c.wav',2.5,330);
console.log('Evidence directory:',work);
// Walk MP3 frame headers so the joined export is verified as a decodable MP3
// of the expected length, not just a renamed blob.
function mp3Duration(buf){
 let pos=0;
 if(buf.length>10&&buf.toString('latin1',0,3)==='ID3')pos=10+((buf[6]&127)<<21|(buf[7]&127)<<14|(buf[8]&127)<<7|(buf[9]&127));
 const BR=[0,32,40,48,56,64,80,96,112,128,160,192,224,256,320],SR=[44100,48000,32000];
 let frames=0,rate=0;
 while(pos+4<=buf.length){
  if(buf[pos]===0xff&&(buf[pos+1]&0xe0)===0xe0){
   const br=BR[(buf[pos+2]>>4)&15],sr=SR[(buf[pos+2]>>2)&3];
   if(br&&sr){frames++;rate=sr;pos+=Math.floor(144*br*1000/sr)+((buf[pos+2]>>1)&1);continue;}
  }
  pos++;
 }
 return {frames,seconds:rate?frames*1152/rate:0};
}
(async()=>{
 const tab=await(await fetch('http://127.0.0.1:9236/json/new?about:blank',{method:'PUT'})).json();
 const ws=new WebSocket(tab.webSocketDebuggerUrl); await new Promise(r=>ws.addEventListener('open',r));
 let id=0; const pending=new Map(),errors=[];
 let downloadInfo=null,downloadState='';
 ws.addEventListener('message',event=>{const m=JSON.parse(event.data);if(m.id){pending.get(m.id)?.(m);pending.delete(m.id)}
  if(m.method==='Runtime.consoleAPICalled'&&m.params.type==='error')errors.push(JSON.stringify(m.params.args));
  if(m.method==='Runtime.exceptionThrown')errors.push(m.params.exceptionDetails.text+JSON.stringify(m.params.exceptionDetails.exception));
  if(m.method==='Browser.downloadWillBegin')downloadInfo=m.params;
  if(m.method==='Browser.downloadProgress')downloadState=m.params.state});
 const send=(method,params={})=>new Promise(resolve=>{const n=++id;pending.set(n,resolve);ws.send(JSON.stringify({id:n,method,params}))});
 const ev=async expression=>{const r=await send('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(r.result?.exceptionDetails)throw Error(JSON.stringify(r.result.exceptionDetails));return r.result?.result?.value};
 const dump=async()=>JSON.stringify({text:await ev("document.body.textContent.slice(0,700)"),buttons:await ev("Array.from(document.querySelectorAll('button')).map(b=>(b.textContent||'').trim().slice(0,40)||b.getAttribute('aria-label')||'button').filter(Boolean)")});
 const wait=async expression=>{for(let i=0;i<160;i++){if(await ev(expression))return;await new Promise(r=>setTimeout(r,250))}throw Error('timeout waiting for: '+expression+' page='+await dump())};
 // Click the nth (-1 = last) enabled button whose aria-label, title or text matches.
 const clickBtn=async(regexSource,which=0)=>{
  const hits=await ev(`(()=>{const re=new RegExp(${JSON.stringify(regexSource)},'i');return Array.from(document.querySelectorAll('button')).filter(b=>!b.disabled&&!b.getAttribute('aria-disabled')&&re.test(((b.getAttribute('aria-label')||'')+' '+(b.getAttribute('title')||'')+' '+(b.textContent||'')).toLowerCase())).map(b=>(b.textContent||'').trim().slice(0,40)||b.getAttribute('aria-label')||'button')})()`);
  if(!hits.length)throw Error('no enabled button matches /'+regexSource+'/i; page='+await dump());
  const clicked=await ev(`(()=>{const re=new RegExp(${JSON.stringify(regexSource)},'i');const hits=Array.from(document.querySelectorAll('button')).filter(b=>!b.disabled&&!b.getAttribute('aria-disabled')&&re.test(((b.getAttribute('aria-label')||'')+' '+(b.getAttribute('title')||'')+' '+(b.textContent||'')).toLowerCase()));const b=hits[${which<0?'hits.length-1':String(which)}];if(!b)return false;b.click();return true})()`);
  if(!clicked)throw Error('the /'+regexSource+'/i button vanished before the click');
 };
 const setFiles=async files=>{
  const root=await send('DOM.getDocument');
  const node=await send('DOM.querySelector',{nodeId:root.result.root.nodeId,selector:'input[type=file]'});
  if(!node.result.nodeId)throw Error('no file input found');
  await send('DOM.setFileInputFiles',{nodeId:node.result.nodeId,files});
 };
 // Document order of the injected sample rows, taken from the deepest
 // elements whose own text carries each file name.
 const seq=()=>ev("(()=>{const find=stem=>{let best=null;for(const el of document.querySelectorAll('body *')){for(const n of el.childNodes){if(n.nodeType===3&&n.textContent.includes(stem))best=el;}}return best;};const a=find('tone-a'),b=find('tone-b'),c=find('tone-c');if(!a||!b||!c)return null;const first=(x,y)=>!!(x.compareDocumentPosition(y)&Node.DOCUMENT_POSITION_FOLLOWING);return [first(a,b)?1:2,first(b,c)?1:2]})()");
 await send('Runtime.enable');await send('Page.enable');
 // Wrap fetch/XHR/sendBeacon before any page script runs so the gate can prove nothing is uploaded.
 await send('Page.addScriptToEvaluateOnNewDocument',{source:"(() => { const log = window.__outbound = []; const origFetch = window.fetch; window.fetch = function (input, init) { try { const url = typeof input === 'string' ? input : (input && input.url) || String(input); const method = String((init && init.method) || (input && input.method) || 'GET').toUpperCase(); const body = init && init.body; log.push({ kind: 'fetch', url: String(url), method: method, bytes: body ? (body.byteLength || body.size || String(body).length) : 0 }); } catch (e) { log.push({ kind: 'fetch-error', message: String(e) }); } return origFetch.apply(this, arguments); }; const origOpen = XMLHttpRequest.prototype.open, origSend = XMLHttpRequest.prototype.send; XMLHttpRequest.prototype.open = function (m, u) { this.__method = String(m).toUpperCase(); this.__url = String(u); return origOpen.apply(this, arguments); }; XMLHttpRequest.prototype.send = function (b) { try { log.push({ kind: 'xhr', url: this.__url || '', method: this.__method || 'GET', bytes: b ? (b.byteLength || b.size || String(b).length) : 0 }); } catch (e) {} return origSend.apply(this, arguments); }; if (navigator.sendBeacon) { const origBeacon = navigator.sendBeacon.bind(navigator); navigator.sendBeacon = function (u, b) { log.push({ kind: 'beacon', url: String(u), bytes: b ? (b.byteLength || b.size || String(b).length) : 0 }); return origBeacon(u, b); }; } })()"});
 await send('Browser.setDownloadBehavior',{behavior:'allowAndName',downloadPath:work,eventsEnabled:true});
 await send('Page.navigate',{url:'http://127.0.0.1:3000/audio-joiner/'});
 await wait("!!document.querySelector('input[type=file]')&&/join/i.test(document.title+' '+(document.querySelector('h1')?.textContent||''))");
 const canonical=await ev("document.querySelector('link[rel=canonical]')?.href||''");
 assert.ok(canonical.endsWith('/audio-joiner/'),'canonical does not point at /audio-joiner/: '+canonical);
 assert.ok(fs.readFileSync(path.join(process.cwd(),'dist','sitemap.xml'),'utf8').includes('/audio-joiner/'),'dist/sitemap.xml is missing the /audio-joiner/ entry');
 console.log('PASS canonical, title and sitemap entry');
 const multiple=await ev("document.querySelector('input[type=file]').multiple");
 if(multiple)await setFiles([fixtureA,fixtureB,fixtureC]);
 else{const stems=['tone-a','tone-b','tone-c'];let n=0;for(const f of [fixtureA,fixtureB,fixtureC]){await setFiles([f]);await wait("document.body.textContent.includes('"+stems[n++]+"')");}}
 await wait("['tone-a','tone-b','tone-c'].every(s=>document.body.textContent.includes(s))");
 console.log('PASS three local takes imported');
 if(await ev("[...document.querySelectorAll('audio')].filter(a=>a.src).length")>=2){
  await ev("(async()=>{const a=[...document.querySelectorAll('audio')].find(x=>x.src);await a.play();return true})()");
  await wait("[...document.querySelectorAll('audio')].some(a=>a.src&&!a.paused&&a.currentTime>0.15)");
  await ev("[...document.querySelectorAll('audio')].find(a=>a.src&&!a.paused)?.pause()");
  await wait("[...document.querySelectorAll('audio')].filter(a=>a.src).every(a=>a.paused)");
  console.log('PASS per-take preview playback');
 }else{
  await clickBtn('play|preview|listen|audition',0);
  await wait("[...document.querySelectorAll('audio')].some(a=>a.src&&!a.paused&&a.currentTime>0.15)||/(pause|stop)/i.test(Array.from(document.querySelectorAll('button')).map(b=>b.textContent).join(' '))");
  try{await clickBtn('(pause|stop)',0)}catch(e){}
  console.log('PASS preview via play control');
 }
 const orderBefore=await seq();
 assert.ok(orderBefore,'the imported takes are not listed as separate rows with their file names');
 await clickBtn('move up|move earlier|(^| )up( |$)|↑|▲|⬆',-1);
 const orderAfter=await seq();
 assert.ok(orderAfter&&JSON.stringify(orderAfter)!==JSON.stringify(orderBefore),'the move control did not reorder: '+JSON.stringify(orderBefore)+' -> '+JSON.stringify(orderAfter));
 console.log('PASS reorder '+JSON.stringify(orderBefore)+' -> '+JSON.stringify(orderAfter));
 await clickBtn('remove|delete|✕|×|discard',-1);
 await wait("!document.body.textContent.includes('tone-b')&&document.body.textContent.includes('tone-a')&&document.body.textContent.includes('tone-c')");
 console.log('PASS removing one take keeps the others');
 await ev("(()=>{const selects=[document.querySelector('#audio-format'),...Array.from(document.querySelectorAll('select'))].filter(Boolean);for(const s of selects){const opt=Array.from(s.options).find(o=>/mp3/i.test(o.value+' '+(o.textContent||'')));if(opt){s.value=opt.value;s.dispatchEvent(new Event('input',{bubbles:true}));s.dispatchEvent(new Event('change',{bubbles:true}));return 'mp3:'+opt.value}}return 'no-mp3-select'})()");
 const known=[fixtureA,fixtureB,fixtureC];
 const beforeSrcs=await ev("Array.from(document.querySelectorAll('audio')).map(a=>a.src)");
 await clickBtn('join|merge|combine|concat|export|create|make mp3',0);
 let joinedSrc=null;
 for(let i=0;i<160&&!joinedSrc&&downloadState!=='completed';i++){
  joinedSrc=await ev("(Array.from(document.querySelectorAll('audio')).map(a=>a.src).find(s=>s&&!"+JSON.stringify(beforeSrcs)+".includes(s)))||null");
  if(!joinedSrc)await new Promise(r=>setTimeout(r,250));
 }
 if(!joinedSrc&&downloadState!=='completed')throw Error('no joined MP3 export or download within 40 s; page='+await dump());
 if(joinedSrc){
  const bytes=Buffer.from(await ev("(async()=>Array.from(new Uint8Array(await (await fetch("+JSON.stringify(joinedSrc)+")).arrayBuffer()))())()"));
  fs.writeFileSync(path.join(work,'joined.mp3'),bytes);
  assert.ok(bytes.length>10000&&((bytes[0]===0xff&&(bytes[1]&0xe0)===0xe0)||bytes.toString('latin1',0,3)==='ID3'),'the joined export is not MP3 data ('+bytes.length+' bytes)');
  const info=mp3Duration(bytes);
  assert.ok(info.frames>50&&info.seconds>4.6&&info.seconds<6.4,'the joined MP3 is not the remaining ~5.5 s of audio: '+JSON.stringify(info));
  console.log('PASS joined MP3 export',JSON.stringify(info));
 }else console.log('PASS export went straight to the download');
 if(downloadState!=='completed'){
  await clickBtn('download|save',0);
  for(let i=0;i<160&&downloadState!=='completed';i++)await new Promise(r=>setTimeout(r,250));
 }
 assert.equal(downloadState,'completed','the MP3 download never completed');
 assert.ok(((downloadInfo||{}).suggestedFilename||'').slice(-4).toLowerCase()==='.mp3','the downloaded file is not an MP3: '+((downloadInfo||{}).suggestedFilename||''));
 console.log('PASS real download triggered:',downloadInfo&&downloadInfo.suggestedFilename);
 const saved=fs.readdirSync(work).map(f=>path.join(work,f)).filter(f=>!known.includes(f)&&path.basename(f)!=='joined.mp3'&&fs.statSync(f).size>10000);
 assert.ok(saved.length,'no downloaded MP3 landed in the evidence directory');
 const dl=mp3Duration(fs.readFileSync(saved[0]));
 assert.ok(dl.frames>50&&dl.seconds>4.6&&dl.seconds<6.4,'the downloaded file does not decode as the ~5.5 s join: '+JSON.stringify(dl));
 console.log('PASS downloaded bytes decode as the joined audio');
 const outbound=await ev('window.__outbound||[]');
 const leaks=outbound.filter(r=>{
  const u=String(r.url||'');
  if(u.startsWith('blob:')||u.startsWith('data:'))return false;
  let same=false;try{const h=new URL(u,'http://127.0.0.1:3000/').hostname;same=h==='127.0.0.1'||h==='localhost'}catch(e){}
  if(!same)return true;
  return String(r.method||'GET').toUpperCase()!=='GET'&&(r.bytes||0)>65536;
 });
 assert.deepEqual(leaks,[],'requests left the browser: '+JSON.stringify(outbound));
 console.log('PASS nothing uploaded; requests seen:',JSON.stringify(outbound));
 await send('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});await new Promise(r=>setTimeout(r,300));
 assert.ok(await ev('document.documentElement.scrollWidth<=innerWidth'),'mobile viewport overflows horizontally');
 const shot=await send('Page.captureScreenshot',{format:'png',captureBeyondViewport:false});
 fs.writeFileSync(path.join(work,'mobile.png'),Buffer.from(shot.result.data,'base64'));
 console.log('PASS mobile no overflow');
 assert.deepEqual(errors,[]);console.log('PASS no browser exceptions');ws.close();
})().catch(e=>{console.error(e);process.exit(1)});
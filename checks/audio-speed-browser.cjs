// Run against a local production export served on port 3000 and an isolated Chrome CDP instance on port 9236.
const fs=require('node:fs'),assert=require('node:assert/strict'),os=require('node:os'),path=require('node:path');
const work=fs.mkdtempSync(path.join(os.tmpdir(),'voicetosong-audio-check-'));
const fixture=path.join(work,'tone.wav');
const presetName='Speed test '+path.basename(work);
const frames=44100*3, wav=Buffer.alloc(44+frames*4);
wav.write('RIFF');wav.writeUInt32LE(wav.length-8,4);wav.write('WAVEfmt ',8);wav.writeUInt32LE(16,16);wav.writeUInt16LE(1,20);wav.writeUInt16LE(2,22);wav.writeUInt32LE(44100,24);wav.writeUInt32LE(176400,28);wav.writeUInt16LE(4,32);wav.writeUInt16LE(16,34);wav.write('data',36);wav.writeUInt32LE(frames*4,40);
for(let i=0;i<frames;i++){const v=Math.round(Math.sin(i/44100*2*Math.PI*440)*4096);wav.writeInt16LE(v,44+i*4);wav.writeInt16LE(Math.round(Math.sin(i/44100*2*Math.PI*660)*4096),46+i*4);}fs.writeFileSync(fixture,wav);
console.log('Evidence directory:',work);
function verifyWav(name, seconds, frequencies) {
 const data=fs.readFileSync(path.join(work,name)),sampleRate=data.readUInt32LE(24),channels=data.readUInt16LE(22),frames=data.readUInt32LE(40)/(channels*2);
 assert.equal(channels,2);assert.ok(Math.abs(frames/sampleRate-seconds)<1/sampleRate);
 for(let c=0;c<channels;c++) {
  let crossings=0,power=0,count=0,previous=0;
  for(let i=Math.round(sampleRate*.25);i<frames-Math.round(sampleRate*.25);i++) { const value=data.readInt16LE(44+(i*channels+c)*2);if(previous<=0&&value>0)crossings++;previous=value;power+=value*value;count++; }
  const hz=crossings/(count/sampleRate);assert.ok(Math.abs(hz-frequencies[c])<3,`${name} channel ${c} frequency ${hz}`);assert.ok(Math.sqrt(power/count)>100);
 }
 console.log('PASS duration, stereo pitch and non-silent PCM',name);
}
(async()=>{
 const tab=await(await fetch('http://127.0.0.1:9236/json/new?about:blank',{method:'PUT'})).json();
 const ws=new WebSocket(tab.webSocketDebuggerUrl); await new Promise(r=>ws.addEventListener('open',r));
 let id=0; const pending=new Map(),errors=[];ws.addEventListener('message',event=>{const m=JSON.parse(event.data);if(m.id){pending.get(m.id)?.(m);pending.delete(m.id)}if(m.method==='Runtime.consoleAPICalled'&&m.params.type==='error')errors.push(JSON.stringify(m.params.args));if(m.method==='Runtime.exceptionThrown')errors.push(m.params.exceptionDetails.text+JSON.stringify(m.params.exceptionDetails.exception))});
 const send=(method,params={})=>new Promise(resolve=>{const n=++id;pending.set(n,resolve);ws.send(JSON.stringify({id:n,method,params}))});
 const ev=async expression=>{const r=await send('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(r.result?.exceptionDetails)throw Error(JSON.stringify(r.result.exceptionDetails));return r.result?.result?.value};
 const wait=async expression=>{for(let i=0;i<120;i++){if(await ev(expression))return;await new Promise(r=>setTimeout(r,250))}throw Error('timeout '+expression+' errors='+JSON.stringify(errors)+' '+await ev("document.querySelector('.effects-tool')?.innerText.slice(0,2000)"))};
 const set=async(sel,value)=>ev(`(()=>{const e=document.querySelector(${JSON.stringify(sel)});Object.getOwnPropertyDescriptor(e.tagName==='SELECT'?HTMLSelectElement.prototype:HTMLInputElement.prototype,'value').set.call(e,${JSON.stringify(value)});e.dispatchEvent(new Event('input',{bubbles:true}));e.dispatchEvent(new Event('change',{bubbles:true}));})()`);
 const click=selector=>ev(`document.querySelector(${JSON.stringify(selector)}).click()`);
 const upload=async(selector)=>{
  const root=await send('DOM.getDocument');const node=await send('DOM.querySelector',{nodeId:root.result.root.nodeId,selector});
  await send('DOM.setFileInputFiles',{nodeId:node.result.nodeId,files:[fixture]});
 };

 const save=async(path)=>{const arr=await ev(`(async()=>Array.from(new Uint8Array(await(await fetch(document.querySelector('.effects-result audio').src)).arrayBuffer())))()`);fs.writeFileSync(path,Buffer.from(arr))};

 await send('Runtime.enable');await send('Page.enable');await send('Page.navigate',{url:'http://127.0.0.1:3000/change-audio-speed/'});
 await wait("!!document.querySelector('#speed-keep-pitch')");await wait("Object.keys(document.querySelector('#effects-file')).some(k=>k.startsWith('__reactProps'))");await new Promise(r=>setTimeout(r,500));
 assert.equal(await ev("document.querySelector('h1').textContent"),'Change Audio Speed');
 assert.equal(await ev("document.querySelector('#speed-keep-pitch').checked"),true);
 await upload('#effects-file');await wait("!document.querySelector('.effects-render').disabled");
 await set('#audio-format','wav');await set('#effects-rate','0.5');await click('.effects-render');
 await wait("!!document.querySelector('.effects-result audio') || !!document.querySelector('.effects-error')");
 assert.equal(await ev("document.querySelector('.effects-error')?.textContent || ''"),'');
 await save(path.join(work,'keep-050.wav'));verifyWav('keep-050.wav',6,[440,660]);console.log('PASS preserve pitch 0.5x export');
 await set('#effects-rate','1.5');await click('#speed-keep-pitch');await click('.effects-render');await wait("!!document.querySelector('.effects-result audio') || !!document.querySelector('.effects-error')");
 assert.equal(await ev("document.querySelector('.effects-error')?.textContent || ''"),'');
 await save(path.join(work,'tape-150.wav'));verifyWav('tape-150.wav',2,[660,990]);console.log('PASS tape 1.5x export');
 await set('#effects-rate','0.5');await click('.effects-render');await wait("!!document.querySelector('.effects-result audio')");await save(path.join(work,'tape-050.wav'));verifyWav('tape-050.wav',6,[220,330]);
 await click('#speed-keep-pitch');await set('#effects-rate','2');await click('.effects-render');await wait("!!document.querySelector('.effects-result audio')");await save(path.join(work,'keep-200.wav'));verifyWav('keep-200.wav',1.5,[440,660]);
 await click('#speed-keep-pitch');
 await click('#speed-keep-pitch');await set('#effects-rate','1');await wait("!document.querySelector('.speed-play').disabled");await click('.speed-play');await wait("document.querySelector('.speed-play').textContent==='Pause preview'");
 await new Promise(r=>setTimeout(r,650));
 assert.ok(await ev("Number(document.querySelector('#speed-seek').value)>0"));
 await set('#effects-rate','0.75');await new Promise(r=>setTimeout(r,250));
 assert.equal(await ev("document.querySelector('.speed-play').textContent"),'Pause preview');
 await click('#speed-keep-pitch');await new Promise(r=>setTimeout(r,150));assert.equal(await ev("document.querySelector('.speed-play').textContent"),'Pause preview');
 console.log('PASS live worklet playback and speed update');
 await click('.speed-play');assert.equal(await ev("document.querySelector('.speed-play').textContent"),'Play preview');
 const pausedAt=await ev("Number(document.querySelector('#speed-seek').value)");await new Promise(r=>setTimeout(r,200));assert.ok(Math.abs(await ev("Number(document.querySelector('#speed-seek').value)")-pausedAt)<0.1);
 await click('.speed-play');await wait("document.querySelector('.speed-play').textContent==='Pause preview'");await new Promise(r=>setTimeout(r,200));assert.ok(await ev("Number(document.querySelector('#speed-seek').value)")>=pausedAt);console.log('PASS pause and resume');

 await ev("document.querySelector('.speed-preview audio').play()");await wait("document.querySelector('.speed-play').textContent==='Play preview'");console.log('PASS original player pauses effect');
 await ev("document.querySelector('.speed-preview audio').pause()");
 await set('#speed-seek','2.9');await click('.speed-play');await wait("document.querySelector('.speed-play').textContent==='Play preview' && Number(document.querySelector('#speed-seek').value)>=2.9");
 await click('.speed-play');await wait("document.querySelector('.speed-play').textContent==='Pause preview'");await new Promise(r=>setTimeout(r,150));assert.ok(await ev("Number(document.querySelector('#speed-seek').value)")<1);await click('.speed-play');console.log('PASS replay after end');

 await set('#preset-name',presetName);await ev("Array.from(document.querySelectorAll('button')).find(b=>b.textContent==='Save current settings').click()");await wait(`document.querySelector('.audio-local-panel').innerText.includes(${JSON.stringify(presetName)})`);
 const savedPitch=await ev("document.querySelector('#speed-keep-pitch').checked");
 await click('#speed-keep-pitch');
 await ev(`Array.from(document.querySelectorAll('.audio-local-panel li')).find(li=>li.innerText.includes(${JSON.stringify(presetName)})).querySelector('button').click()`);
 await wait(`document.querySelector('#speed-keep-pitch').checked===${savedPitch}`);assert.equal(await ev("document.querySelector('#speed-keep-pitch').checked"),savedPitch);console.log('PASS preset restores pitch behavior');
 await send('Emulation.setDeviceMetricsOverride',{width:1365,height:900,deviceScaleFactor:1,mobile:false});
 let shot=await send('Page.captureScreenshot',{format:'png',captureBeyondViewport:true});fs.writeFileSync(path.join(work,'desktop.png'),Buffer.from(shot.result.data,'base64'));
 await send('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});await new Promise(r=>setTimeout(r,300));assert.ok(await ev('document.documentElement.scrollWidth<=innerWidth'));
 shot=await send('Page.captureScreenshot',{format:'png',captureBeyondViewport:false});fs.writeFileSync(path.join(work,'mobile.png'),Buffer.from(shot.result.data,'base64'));
 console.log('PASS mobile no overflow');assert.deepEqual(errors,[]);console.log('PASS no browser errors');ws.close();
})().catch(e=>{console.error(e);process.exit(1)});

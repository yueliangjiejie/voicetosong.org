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
 await wait("!!document.querySelector('#effects-file')");await wait("Object.keys(document.querySelector('#effects-file')).some(k=>k.startsWith('__reactProps'))");await new Promise(r=>setTimeout(r,400));
 await upload('#effects-file');await wait("!document.querySelector('.effects-render').disabled");await set('#audio-format','wav');
 await set('#range-start','0.5');await set('#range-end','1.5');await click('#section-loop');await click('.speed-play');
 await wait("document.querySelector('.speed-play').textContent==='Pause preview'");await new Promise(r=>setTimeout(r,2600));
 assert.equal(await ev("document.querySelector('.speed-play').textContent"),'Pause preview');
 const at=await ev("Number(document.querySelector('#speed-seek').value)");assert.ok(at>=0.5&&at<=1.5);await click('.speed-play');
 await click('.effects-render');await wait("!!document.querySelector('.effects-result audio')");await save(path.join(work,'selection.wav'));verifyWav('selection.wav',1,[440,660]);console.log('PASS loop and selected export');
 await set('#preset-name',presetName);await ev("Array.from(document.querySelectorAll('button')).find(b=>b.textContent==='Save current settings').click()");await wait(`document.querySelector('.audio-local-panel').innerText.includes(${JSON.stringify(presetName)})`);
 const exported=await ev(`(async()=>{let result;const original=URL.createObjectURL;URL.createObjectURL=b=>{result=b;return original(b)};Array.from(document.querySelectorAll('.audio-local-panel li')).find(li=>li.innerText.includes(${JSON.stringify(presetName)})).querySelectorAll('button')[1].click();URL.createObjectURL=original;return await result.text()})()`);
 const preset=JSON.parse(exported);assert.equal(preset.kind,'voicetosong-preset');assert.equal(preset.settings.keepPitch,true);assert.equal(preset.blob,undefined);
 preset.name='Imported '+presetName;const imported=path.join(work,'preset.json');fs.writeFileSync(imported,JSON.stringify(preset));
 const fileInput=async(selector,files)=>{const root=await send('DOM.getDocument');const n=await send('DOM.querySelector',{nodeId:root.result.root.nodeId,selector});await send('DOM.setFileInputFiles',{nodeId:n.result.nodeId,files})};
 await fileInput('#preset-import',[imported]);await wait(`document.querySelector('.audio-local-panel').innerText.includes(${JSON.stringify(preset.name)})`);
 fs.writeFileSync(imported,JSON.stringify({...preset,mode:'pitch'}));await fileInput('#preset-import',[imported]);await wait("document.querySelector('.audio-local-panel').innerText.includes('valid preset for this tool')");console.log('PASS preset JSON export, import and invalid tool rejection');
 const second=path.join(work,'second.wav');fs.copyFileSync(fixture,second);
 await set('#effects-rate','0.5');await fileInput('.audio-batch input',[fixture,second]);await wait("document.querySelectorAll('.audio-batch li').length===2");
 await set('#effects-rate','2');await ev("Array.from(document.querySelectorAll('.audio-batch li'))[1].querySelector('button').click()");
 await ev("Array.from(document.querySelectorAll('button')).find(b=>b.textContent==='Process batch').click()");await wait("Array.from(document.querySelectorAll('.audio-batch li')).every(li=>li.innerText.includes('done'))");
 const blobs=await ev("(async()=>{const out=[];const old=URL.createObjectURL;URL.createObjectURL=b=>{out.push(b);return old(b)};for(const li of document.querySelectorAll('.audio-batch li'))Array.from(li.querySelectorAll('button')).find(b=>b.textContent==='Download').click();URL.createObjectURL=old;return await Promise.all(out.map(async b=>Array.from(new Uint8Array(await b.arrayBuffer()))))})()");
 fs.writeFileSync(path.join(work,'batch-first.wav'),Buffer.from(blobs[0]));fs.writeFileSync(path.join(work,'batch-second.wav'),Buffer.from(blobs[1]));verifyWav('batch-first.wav',6,[440,660]);verifyWav('batch-second.wav',1.5,[440,660]);console.log('PASS independent batch settings snapshots');
 await send('Emulation.setDeviceMetricsOverride',{width:1365,height:900,deviceScaleFactor:1,mobile:false});
 let shot=await send('Page.captureScreenshot',{format:'png',captureBeyondViewport:true});fs.writeFileSync(path.join(work,'desktop.png'),Buffer.from(shot.result.data,'base64'));
 await send('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});await new Promise(r=>setTimeout(r,300));assert.ok(await ev('document.documentElement.scrollWidth<=innerWidth'));
 shot=await send('Page.captureScreenshot',{format:'png',captureBeyondViewport:false});fs.writeFileSync(path.join(work,'mobile.png'),Buffer.from(shot.result.data,'base64'));
 console.log('PASS mobile no overflow');assert.deepEqual(errors,[]);console.log('PASS no browser errors');ws.close();
})().catch(e=>{console.error(e);process.exit(1)});

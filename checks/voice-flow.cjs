const {chromium}=require(process.env.PLAYWRIGHT_PATH || 'playwright')
const fs=require('fs'),dir=process.cwd(),esbuild=require(dir+'/node_modules/esbuild')
const build=contents=>esbuild.buildSync({stdin:{contents:'import Tool from "./components/native/VoiceToSongTool";const root=document.getElementById("root"),tool=<Tool pricingHref="/pricing/" />;'+contents,resolveDir:dir,loader:'tsx'},bundle:true,write:false,jsx:'automatic',tsconfig:'tsconfig.json',define:{'process.env.NODE_ENV':'"production"','process.env.NEXT_PUBLIC_BUILD_ENV':'"test"'},alias:{'next/link':'react'}}).outputFiles[0].text
const bundle=build('import {createRoot,hydrateRoot} from "react-dom/client";if(root.hasChildNodes())hydrateRoot(root,tool);else createRoot(root).render(tool)')
const prerender=build('import {renderToString} from "react-dom/server";root.innerHTML=renderToString(tool)')
;(async()=>{
const browser=await chromium.launch({executablePath:process.env.CHROME_PATH,headless:true,args:['--disable-background-networking','--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream']})
try{await Promise.all(['picker','trim','race','reload','paid','error','reading','quota','mixrestore','autoMix','offline','probeRetry','probeDown','probeBridge','mixNet','mixDecode','mixDrop','mixLostReply','return','share','translated','progress','retry','hydration','micRace','micErrors','micCancel','micPT'].map(async mode=>{
const p=await browser.newPage({viewport:{width:390,height:640},hasTouch:mode==='picker'||mode==='trim',locale:mode==='translated'?'fr-FR':mode==='micPT'?'pt-BR':'en-US',serviceWorkers:'block'})
let releaseUpload
const uploading=new Promise(resolve=>{releaseUpload=resolve})
let stems=0,probes=0,starts=0,polls=0,mixes=0,err=[],id='1234567890abcdef12345678'
let take, completions=0
p.setDefaultTimeout(6500)
p.on('pageerror',e=>err.push(e.message))
await p.route('**/*',async r=>{
 const url=new URL(r.request().url()),s=url.pathname
 const send=(json,status=200)=>r.fulfill({json,status})
 if(s==='/api/_site/events'&&r.request().postDataJSON()?.name==='task_complete')completions++
 if(r.request().resourceType()==='document')return r.fulfill({contentType:'text/html',body:'<style>.tool-result{margin-top:1500px} [data-upgrade-reason]{margin-top:850px}</style><div id="root"></div>'})
 if(mode==='hydration'&&s.startsWith('/api/'))await uploading
 if(s==='/api/generate/status'){
  // The first read is the mount check. Only the submit check is retried.
  probes++
  if(probes===2&&mode==='probeRetry')return r.abort('timedout')
  if(probes>=2&&mode==='probeDown')return send({},503)
  if(probes===2&&mode==='probeBridge')return send({connected:false,ready:false,keyState:'unverified'})
  return send({connected:true,ready:mode!=='offline',max_audio_seconds:28,max_upload_bytes:20971520})
 }
 if(s==='/api/auth/me')return send({plan:mode==='paid'?'creator':'anonymous',signed_in:mode==='paid',allowance:{used:mode==='quota'?1:0,limit:1,period:'day'}})
 if(s==='/api/generate'){
  starts++
  if(mode==='race')return r.fulfill({json:{job:{id,status:'working'}},headers:{'X-Allowance-Remaining':'0','X-Allowance-Limit':'1','X-Allowance-Period':'day'}})
  if(mode==='autoMix'||mode==='trim'){
   const form=await new Response(r.request().postDataBuffer(),{headers:r.request().headers()}).formData()
   take=Buffer.from(await form.get('source').arrayBuffer())
  }
  if(mode==='translated'||mode==='progress')await uploading
  return mode==='error'?send({error:'provider_error'},503):send({job:{id,status:'working'}})
 }
 if(mode==='retry'&&s.endsWith('/audio')&&polls===1)return send({},503)
 if(mode==='demoFail'&&s==='/api/generate'){starts++;return send({error:'provider_error'},503)}
 if(s.endsWith('/audio')&&url.searchParams.get('stem')==='backing'){
   stems++
   if(mode==='mixDrop'||(mode==='mixNet'&&stems===1))return r.abort('timedout')
   if(mode==='mixDecode'&&stems===1)return r.fulfill({contentType:'audio/mpeg',body:'truncated'})
 }
 if(s.endsWith('/audio')&&url.searchParams.get('stem')==='take')return take?r.fulfill({contentType:'audio/wav',body:take}):send({},404)
 if(s.endsWith('/audio'))return r.fulfill({contentType:'audio/wav',body:fs.readFileSync('public/sounds/sample-voice-8s.wav')})
 if(s.endsWith('/mix')){mixes++;if(mode==='mixLostReply')return r.abort();return send({status:'done',result:{audio_url:'/output.mp3',duration_seconds:8}})}
 if(s==='/api/generate/'+id){
  polls++
  if(['mixNet','mixDecode','mixDrop','mixLostReply'].includes(mode)&&!mixes)return send({status:'working',stage:'awaiting_mix'})
  if(mode==='progress'&&polls===1)return send({status:'working',stage:'backing_pending'})
  if(mode==='mixrestore'||mode==='autoMix'||mode==='retry')return send({status:'working',stage:'awaiting_mix'})
  if(mode==='reload'&&polls===1)return r.abort()
  await new Promise(ok=>setTimeout(ok,160))
  return send({status:'done',result:{audio_url:'/output.mp3',duration_seconds:8}})
 }
 if(s==='/output.mp3')return r.fulfill({contentType:'audio/wav',body:fs.readFileSync('public/sounds/sample-voice-8s.wav')})
 if(s.endsWith('/share'))return send({url:'/share/abc'})
 return send({})
})
try{
await p.goto('https://vts.test/')
if(mode==='hydration'){
 await p.addScriptTag({content:prerender})
 const controls=p.locator('.record-btn,input[type=file],[data-tool-primary]')
 if(!await controls.evaluateAll(nodes=>nodes.length===3&&nodes.every(n=>n.disabled&&n.closest('[translate=no]'))&&/Loading/.test(nodes[0].innerText)))err.push('premature interaction or translation')
 await p.addScriptTag({content:bundle})
 await p.locator('.record-btn:enabled').waitFor()
 if(!await controls.evaluateAll(nodes=>nodes.every(n=>!n.disabled&&!n.closest('[translate=no]'))))err.push('controls or translation blocked after hydration')
 await p.locator('.record-btn').click()
 await p.locator('.record-btn.is-recording').waitFor()
 await p.waitForFunction(()=>window.__shipsiteEvents?.some(e=>e.name==='mic_granted'&&e.props.wait_ms>=0))
 if(!await p.locator('input[type=file]').first().isDisabled()||!await p.locator('[data-tool-primary]').isDisabled())err.push('conflicting controls during recording')
 return
}
if(mode==='return')await p.evaluate(id=>sessionStorage.setItem('vts.checkout.song',JSON.stringify({id,completed:true,startedAt:Date.now()-65000,at:Date.now()})),id)
if(mode==='reload')await p.evaluate(id=>localStorage.setItem('voicetosong.job',JSON.stringify({id,startedAt:Date.now()-65000,at:Date.now()})),id)
if(mode==='reading')await p.evaluate(()=>{const org=File.prototype.arrayBuffer;File.prototype.arrayBuffer=async function(){await new Promise(ok=>setTimeout(ok,900));return org.call(this)}})
await p.addScriptTag({content:bundle})
const btn=p.locator('[data-tool-primary]'),events=()=>p.evaluate(()=>window.__shipsiteEvents?.map(e=>e.name)||[])
const choose = async () => {
 const [dialog]=await Promise.all([p.waitForEvent('filechooser'),p.locator('.dz-choose').tap()])
 return dialog
}
if(mode==='picker'){
 const file='public/sounds/sample-voice-8s.wav'
 const input=p.locator('input[name=take]')
 await input.locator('..').waitFor()
 await btn.evaluate(b=>b.click())
 const cancelled=await choose()
 await (cancelled.element()).dispatchEvent('cancel',{bubbles:true})
 if(!/No file selected/.test(await p.locator('.dropzone').innerText())||await input.isDisabled())err.push('no cancel recovery')
 await (await choose()).setFiles({name:'private.wav',mimeType:'audio/wav',buffer:Buffer.from('broken')})
 await p.locator('.dropzone [role=alert]').waitFor()
 await (await choose()).setFiles(file)
 await p.locator('.voice-ready').waitFor()
 const swap=await choose()
 await swap.element().dispatchEvent('cancel',{bubbles:true})
 if(!await p.locator('.voice-ready').count()||!await btn.isEnabled())err.push('lost take after cancel')
 await (await choose()).setFiles(file)
 await p.waitForFunction(()=>window.__shipsiteEvents.filter(e=>e.name==='upload').length===2)
 const seen=await events()
 for(const [name,n] of [['file_picker_requested',5],['file_picker_cancelled',2],['file_selected',3],['task_error',1]]){
  if(seen.filter(v=>v===name).length!==n)err.push('wrong '+name+' count')
 }
 if(starts||await p.evaluate(()=>JSON.stringify(window.__shipsiteEvents).includes('private.wav')))err.push('unexpected submission or filename')
 return
}
if(mode==='trim'){
 const file=await p.evaluate(()=>{
  const bytes=new Uint8Array(44+36*8000*2),view=new DataView(bytes.buffer)
  const word=(at,s)=>bytes.set(new TextEncoder().encode(s),at)
  word(0,'RIFF');word(8,'WAVEfmt ');word(36,'data')
  for(const [at,v] of [[4,bytes.length-8],[16,16],[24,8000],[28,16000],[40,bytes.length-44]])view.setUint32(at,v,true)
  for(const [at,v] of [[20,1],[22,1],[32,2],[34,16]])view.setUint16(at,v,true)
  for(let i=0;i<8000*36;i++)view.setInt16(44+i*2,i<8000*5?0:8000*Math.sin(i*0.12),true)
  return btoa(bytes.reduce((s,n)=>s+String.fromCharCode(n),''))
 })
 const cancelled=await choose()
 await cancelled.element().dispatchEvent('cancel',{bubbles:true})
 await p.getByText('No file selected.',{exact:false}).waitFor()
 const memo={name:'memo.wav',mimeType:'audio/wav',buffer:Buffer.from(file,'base64')}
 await (await choose()).setFiles(memo)
 await p.locator('#clip-start').waitFor()
 if(!await p.locator('#clip-title').evaluate(h=>h===document.activeElement)||!/28/.test(await p.locator('.clip-picker p').first().innerText()))err.push('missing clip guidance')
 await p.getByRole('button',{name:'Cancel',exact:true}).tap()
 if(!(await events()).includes('clip_cancelled')||starts)err.push('clip cancel')
 await (await choose()).setFiles(memo)
 await p.locator('#clip-start').fill('6')
 await p.locator('#clip-length').fill('12')
 if(!/6\.0s.*18\.0s/.test(await p.locator('.clip-selection').innerText()))err.push('incorrect selection times')
 await p.getByRole('button',{name:'Preview clip'}).click()
 if(starts||!await btn.isDisabled())err.push('premature submission')
 await p.getByRole('button',{name:'Use this clip'}).click()
 await p.locator('.voice-ready').waitFor()
 await p.waitForFunction(()=>document.activeElement.matches('[data-tool-primary]'))
 if(!await btn.isEnabled()||starts)err.push('clip confirmation')
 await btn.click()
 await p.locator('.tool-result').waitFor()
 if(!take||take.length!==44+12*take.readUInt32LE(28)||!take.subarray(100,400).some(Boolean)||starts!==1)err.push('wrong clip')
 if(!(await events()).includes('clip_selected'))err.push('missing clip event')
 return
}
if(mode==='micErrors'||mode==='micPT'){
 const mic=p.locator('.record-btn')
 for(const [name,reason] of [['NotAllowedError','denied'],['NotFoundError','missing'],['NotReadableError','busy']]){
  await p.evaluate(n=>{navigator.mediaDevices.getUserMedia=async()=>{throw new DOMException('private device',n)}},name)
  await mic.click()
  await p.locator('.tool-row [data-mic-state="'+reason+'"]').waitFor({timeout:1600})
  if(await p.locator('.is-missing,.has-error').count()||await p.locator('input[name=take]').isDisabled())err.push('false upload error')
 }
 if(mode==='micPT'&&(!/Grave sua voz/.test(await mic.innerText())||!/microfone/.test(await p.locator('[data-mic-state]').innerText())))err.push('Portuguese missing')
 if(!(await events()).includes('mic_denied')||await p.evaluate(()=>JSON.stringify(window.__shipsiteEvents).includes('private device')))err.push('permission events')
 return
}
if(mode==='micCancel'){
 await p.evaluate(()=>{window.grants=[];navigator.mediaDevices.getUserMedia=()=>new Promise(resolve=>window.grants.push(()=>resolve({getTracks:()=>[{stop(){window.released=true}}]})))})
 const mic=p.locator('.record-btn')
 await mic.evaluate(b=>{b.click();b.click()})
 await p.getByRole('button',{name:'Cancel'}).waitFor({timeout:1800})
 if(await p.locator('[data-mic-state=waiting]').count())err.push('hint appeared early')
 await p.locator('[data-mic-state=waiting]').waitFor({timeout:4300})
 if(await p.evaluate(()=>window.grants.length)!==1||!(await events()).includes('mic_waiting'))err.push('duplicate request or missing wait')
 await p.getByRole('button',{name:'Cancel'}).click()
 await mic.click()
 await p.evaluate(()=>window.grants[0]())
 await p.waitForFunction(()=>window.released)
 if(!await mic.isDisabled()||!(await events()).includes('mic_cancelled'))err.push('late permission reset new request')
 await p.getByRole('button',{name:'Cancel'}).click()
 if(!await mic.isEnabled()||(await events()).includes('mic_granted'))err.push('cancel did not clear')
 return
}
if(mode==='quota'){
 await p.locator('[data-quota-note] a[href*="auth/google"]').waitFor({timeout:1800})
 if((await events()).includes('sign_in_prompt'))err.push('preemptive login event')
}
if(mode==='micRace'){
 await p.evaluate(()=>{
  navigator.mediaDevices.getUserMedia=async()=>new Promise(resolve=>window.grant=()=>resolve({getTracks:()=>[{stop(){window.released=true}}]}))
 })
 await p.locator('.record-btn').evaluate(b=>{b.click();b.click()})
 await p.waitForFunction(()=>!!window.grant)
 await p.locator('input[type=file]').first().setInputFiles('public/sounds/sample-voice-8s.wav')
 await p.locator('.dropzone--swap').waitFor()
 if(!(await events()).includes('mic_cancelled'))err.push('upload did not cancel prompt')
 await p.evaluate(()=>window.grant())
 await p.waitForFunction(()=>window.released)
 if(!await p.locator('.dropzone--swap').count())err.push('late microphone permission replaced upload')
 return
}
if(mode==='translated'){
 // A translator can replace an existing elapsed text node while the POST is in flight.
 await p.locator('.record-btn').click()
 await p.locator('.record-btn.is-recording').waitFor()
 await p.waitForTimeout(1600)
 await p.locator('.record-btn').click()
 await p.locator('.dropzone--swap').waitFor()
 await btn.click()
 await p.locator('.stage-line').first().waitFor()
 await p.evaluate(()=>{
   const text=document.createTreeWalker(document.querySelector('.stage-line'),NodeFilter.SHOW_TEXT)
   const nodes=[]
   while(text.nextNode())if(text.currentNode.textContent.trim()&&!text.currentNode.parentElement.closest('[translate=no]'))nodes.push(text.currentNode)
   if(!nodes.length)throw Error("Missing timer for translation test")
   for(const node of nodes){
     const translated=document.createElement("font")
     translated.textContent=node.textContent.replace("so far","écoulées")
     node.replaceWith(translated)
   }
 })
 releaseUpload()
 await p.waitForFunction(()=>/Writing the backing track.*0:0[1-9]/.test(document.querySelector('.stage-line')?.textContent||''),null,{timeout:2800})
}
if(mode==='translated'){
 await p.evaluate(()=>{
   const text=document.createTreeWalker(document.querySelector('.stage-line'),NodeFilter.SHOW_TEXT)
   const nodes=[]
   while(text.nextNode())if(text.currentNode.textContent.trim()&&!text.currentNode.parentElement.closest('[translate=no]'))nodes.push(text.currentNode)
   if(!nodes.length)throw Error("Missing timer for translation test")
   for(const node of nodes){
     const translated=document.createElement("font")
     translated.textContent=node.textContent.replace("so far","écoulées")
     node.replaceWith(translated)
   }
 })
 releaseUpload()
 return
}
if(mode==='demoFail'){
 await p.locator('input[type=file]').first().setInputFiles('public/sounds/sample-voice-8s.wav')
 await p.waitForTimeout(380)
 await btn.click()
 await p.waitForFunction(()=>!!localStorage.getItem('voicetosong.job'))
 await p.reload()
 await p.addScriptTag({content:bundle})
 await p.locator('.tool-retry').waitFor()
 return
}
if(!['reload','return','translated'].includes(mode)){

 await p.locator('input[type=file]').first().setInputFiles('public/sounds/sample-voice-8s.wav')
 if(mode==='reading'){await p.waitForTimeout(100);if(await btn.isEnabled())err.push('early submit');return}
 await p.waitForTimeout(380);await btn.evaluate(b=>{b.click();b.click()})
 if(['mixNet','mixDecode','mixDrop','mixLostReply'].includes(mode)){
   if(mode==='mixDrop'){
     await p.locator('.tool-retry').waitFor()
     const fault=await p.evaluate(()=>window.__shipsiteEvents.find(e=>e.name==='task_error')?.props)
     if(stems!==2||mixes||!fault||fault.job_id!==id||fault.detail!=='backing_download'||/0 Hz/.test(await p.locator('body').innerText()))err.push('bad failure or unbounded retries')
     if(!await p.evaluate(()=>localStorage.getItem('voicetosong.job')))err.push('job lost')
   }else{
     await p.locator('.tool-result').waitFor({timeout:9500})
     if(stems!==(mode==='mixLostReply'?1:2)||mixes!==1||(await events()).includes('task_error'))err.push('failed to resume mix once')
   }
   if(starts!==1||(await events()).includes('paywall_shown'))err.push('duplicate job or paywall')
   return
 }
 if(mode.startsWith('probe')){
  await p.locator('.stage-line').filter({hasText:/rechecking/i}).waitFor({timeout:3000})
  if(starts||!await btn.isDisabled()||await p.getByText('Song complete',{exact:true}).count())err.push('premature upload or result')
  if(mode==='probeDown'){
   await p.getByText('Couldn’t check the connection',{exact:true}).waitFor()
   if(starts||!await p.locator('.dropzone--swap').count())err.push('lost take or created job when offline')
  }else{
   await p.locator('.tool-result').waitFor({timeout:12000})
   if(starts!==1||polls!==1)err.push('duplicate or missing job')
  }
  const log=await events(),count=name=>log.filter(n=>n===name).length
  if(probes!==3||count('task_start')!==1||count('task_error')!==(mode==='probeDown'?1:0)||count('task_complete')!==starts||count('paywall_shown'))err.push('unbounded retry or incorrect funnel')
  return
 }
 if(mode==='offline'){
  await p.locator('[data-tool-not-connected],.tool-message,.tool-msg').first().waitFor({timeout:2500}).catch(()=>{})
  if(starts||!await p.locator('.dropzone--swap').count()||!/unavailable|offline|not connected/i.test(await p.locator('body').innerText()))err.push('offline must retain input without a job')
  return
 }
 if(mode==='progress'||mode==='retry'){
  if(!await p.locator('.dropzone--swap input').isDisabled()||!await p.locator('#vts-style').isDisabled())err.push('input changes during submit')
  const line=p.locator('.stage-line').first()
  const seconds=async()=>Number((await line.innerText()).match(/0:(\d+)/)?.[1])
  await p.waitForFunction(()=>/0:0[2-9]/.test(document.querySelector('.stage-line')?.textContent||''))
  const before=await seconds()
  if(mode==='progress'){
   if(!/minute/.test(await p.locator('.tool-primary-zone').innerText()))err.push('no estimate near button')
   if(await p.getByText('Voice uploaded',{exact:true}).count())err.push('reported success before upload response')
   releaseUpload()
   await p.waitForFunction(()=>!!localStorage.getItem('voicetosong.job'))
   await p.reload()
   await p.addScriptTag({content:bundle})
  }else{
   await p.locator('.tool-retry').click()
  }
  const after=await seconds()
  if(!(after>=before))err.push('timer reset '+before+' -> '+after)
  await p.waitForTimeout(1250)
  if(!((await seconds())>after))err.push('timer stalled between polls')
  if(mode==='progress'&&(!(await line.innerText()).includes('Writing the backing track')||!await p.locator('.stage-chip.is-now').filter({hasText:'Backing track'}).count()))err.push('missing restored stage')
  if(mode==='retry'&&(await line.innerText()).includes('Writing the backing track'))err.push('backing already ready')
  await p.locator('.tool-result').waitFor()
  if(starts!==1||polls!==2||(await events()).filter(n=>n==='task_complete').length!==1)err.push('duplicate job or completion')
  return
 }
 if(mode==='autoMix'){
  await p.waitForFunction(()=>!!localStorage.getItem('voicetosong.job'))
  await p.reload()
  await p.addScriptTag({content:bundle})
  await p.locator('.tool-result').waitFor({timeout:8500})
  if(starts!==1||polls!==1||mixes!==1||completions)err.push('duplicate job, mix or server completion')
  return
 }
 if(mode==='mixrestore'){
  await p.waitForFunction(()=>!!localStorage.getItem('voicetosong.job'))
  await p.reload()
  await p.addScriptTag({content:bundle})
  await p.getByText("Your backing track is ready").waitFor()
  await p.locator('input[type=file]').first().setInputFiles('public/sounds/sample-voice-8s.wav')
  await p.locator('.dropzone--swap').waitFor()
  await btn.click()
  await p.locator('.tool-result').waitFor({timeout:12000})
  if(starts!==1||polls!==2)err.push("extra task")
  return
 }
 if(mode==='race'){await p.waitForTimeout(850);await p.evaluate(()=>{for(let i=0;i<4;i++)document.dispatchEvent(new Event('visibilitychange'))})}
}
if(mode==='demoFail'){
 await p.locator('.tool-retry').waitFor()
 const fault=await p.evaluate(()=>window.__shipsiteEvents.find(e=>e.name==='task_error')?.props)
 if(!fault||fault.reason!=='provider_error'||fault.operation!=='upload')err.push('missing failure reason')
 if(!await p.evaluate(()=>document.body.innerText.includes('The music engine returned an error')))err.push('reason not shown')
 if(starts!==1||(await events()).filter(n=>n==='task_error').length!==1)err.push('unbounded retry or incorrect funnel')
 return
}
if(['quota','error'].includes(mode)){await p.waitForTimeout(1350);if((await events()).includes('paywall_shown')||starts!==(mode==='quota'?0:1))err.push('false wall or duplicate');return}
await p.waitForTimeout(4350)
const ev=await events()
if(mode==='return'){if(!ev.includes('song_restored')||ev.includes('task_complete'))err.push('repeat result');return}
if(mode==='share'){
 await p.evaluate(()=>Object.defineProperty(navigator,'clipboard',{value:{writeText:async()=>{}}}))
 await p.locator('.result-actions button').first().click();await p.waitForTimeout(450)
 const log=await events()
 if(!log.includes('share_link_copied')||log.includes('export'))err.push('share counted as mp3')
 return
}
if(!await p.locator('.tool-result').count()||polls!==(mode==='reload'?2:1)||starts!==(mode==='reload'?0:1)||ev.filter(n=>n==='task_complete').length!==1)err.push('result or duplicate')
if(ev.includes('paywall_shown'))err.push('invisible wall')
if(mode==='paid'){if(await p.locator('[data-upgrade-reason]').count())err.push('paid wall');return}
if(mode==='race'){
 await p.locator('[data-upgrade-reason]').first().scrollIntoViewIfNeeded()
 await p.waitForTimeout(1250)
 await p.locator('.tool-download-locked').click();await p.waitForTimeout(150)
 if(await p.locator('[data-upgrade-reason]').count()!==1||(await events()).filter(n=>n==='paywall_shown').length!==1)err.push('repeat wall')
 await p.getByRole('button',{name:'Make another song'}).click()
 await p.waitForFunction(()=>{const box=document.querySelector('[data-quota-note]')?.getBoundingClientRect();return box&&box.top>=0&&box.bottom<=innerHeight},null,{timeout:1500})
}
}catch(e){err.push(e.message.slice(0,110))}finally{releaseUpload();console.log(mode,starts,polls,err);if(err.length)process.exitCode=1;await p.close()}
}))}finally{await browser.close()}
})()

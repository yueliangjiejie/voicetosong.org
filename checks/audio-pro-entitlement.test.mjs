import test from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync, sign } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { build } from 'esbuild';
const dir=mkdtempSync(join(tmpdir(),'vts-pro-tests-'));
await build({entryPoints:['backend/audio-pro.mjs'],bundle:true,platform:'node',format:'esm',outfile:join(dir,'pro.mjs'),logLevel:'silent'});
const { normalizeAudioEvent, audioAccess, audioProStatus, audioProWebhook, audioProCheckout } = await import(join(dir,'pro.mjs'));
const {privateKey, publicKey}=generateKeyPairSync('rsa',{modulusLength:2048,publicKeyEncoding:{type:'spki',format:'pem'},privateKeyEncoding:{type:'pkcs8',format:'pem'}});
const base={ mode:'test',storeId:'store',eventId:'evt',eventType:'subscription.activated',timestamp:'2026-12-01T10:00:00Z',data:{orderId:'order',merchantProvidedBuyerIdentity:'alice',currency:'USD',billingPeriod:'monthly',periodNumber:1,currentPeriodStart:'2026-12-01',currentPeriodEnd:'2027-01-01',orderMetadata:{audio_pro_intent:'intent'},productMetadata:{audio_tools_product_id:'product'}}};
const norm=(type=base.eventType,fields={},at=base.timestamp,id=type)=>normalizeAudioEvent({...base,eventType:type,eventId:id,timestamp:at,data:{...base.data,...fields}});
const active=norm();const now=Date.parse('2026-12-10');
test('cancellation retains paid-through; expiry is automatic; old arrivals cannot override renewal',()=>{
 const cancel=norm('subscription.canceling',{},'2026-12-08T10:00:00Z');
 assert.equal(audioAccess([cancel,active],now).pro,true);assert.equal(audioAccess([active,cancel],now).cancel_at_period_end,true);
 assert.equal(audioAccess([active,cancel],Date.parse('2027-01-01')).pro,false);
 const renew=norm('subscription.renewed',{periodNumber:2,currentPeriodStart:'2027-01-01',currentPeriodEnd:'2027-02-01'},'2027-01-01T10:00:00Z');
 assert.equal(audioAccess([renew,cancel,active],Date.parse('2027-01-10')).paid_through,'2027-02-01T00:00:00.000Z');
});
test('partial refunds retain access; full current-period refund revokes; old-period refund does not revoke renewal',()=>{
 const refund=norm('refund.succeeded',{refundStatus:'succeeded',paymentId:'pay',refundedAmount:'5.00',originalChargedAmount:'19.90'},'2026-12-09T10:00:00Z','refund1');
 assert.equal(audioAccess([active,refund],now).pro,true);
 const rest=norm('refund.succeeded',{refundStatus:'succeeded',paymentId:'pay',refundedAmount:'14.90',originalChargedAmount:'19.90'},'2026-12-09T11:00:00Z','refund2');
 assert.equal(audioAccess([active,refund,rest],now).pro,false);
 const renew=norm('subscription.renewed',{periodNumber:2,currentPeriodStart:'2027-01-01',currentPeriodEnd:'2027-02-01'},'2027-01-01T10:00:00Z');
 assert.equal(audioAccess([active,refund,rest,renew],Date.parse('2027-01-10')).pro,true);
});
function database(){const db=new DatabaseSync(':memory:');db.exec(readFileSync('migrations/0001_init.sql','utf8'));db.exec(readFileSync('migrations/0004_audio_tools_pro.sql','utf8'));db.prepare('INSERT INTO audio_pro_checkouts VALUES (?,?,?,?,?)').run('intent','alice','test','product',new Date().toISOString());
 return {db,DB:{prepare(sql){return{bind(...args){return{async first(){return db.prepare(sql).get(...args)},async all(){return{results:db.prepare(sql).all(...args)}},async run(){const r=db.prepare(sql).run(...args);return{meta:{changes:r.changes}}}}}}}}};}
function request(event,t=Date.now(),key=privateKey){const raw=JSON.stringify(event);const signature=sign('RSA-SHA256',Buffer.from(`${t}.${raw}`),key).toString('base64');return new Request('https://example.test/api/audio-pro/webhook',{method:'POST',headers:{'x-waffo-signature':`t=${t},v1=${signature}`},body:raw})}
const envFor=DB=>({DB,SHIPSITE_ENVIRONMENT:'preview',WAFFO_TEST_STORE_ID:'store',WAFFO_TEST_AUDIO_PRO_PRODUCT_ID:'product',WAFFO_TEST_WEBHOOK_PUBLIC_KEY:publicKey});
test('real RSA verification + SQLite ledger: duplicates and environment/identity isolation',async()=>{
 const {db,DB}=database(),env=envFor(DB);
 assert.equal((await audioProWebhook(request(base),env)).status,200);
 assert.equal((await audioProWebhook(request(base),env)).status,200);
 assert.equal(db.prepare('SELECT count(*) n FROM audio_pro_events').get().n,1);
 assert.equal((await audioProWebhook(request({...base,eventId:'other',data:{...base.data,merchantProvidedBuyerIdentity:'bob'}}),env)).status,409);
 assert.equal((await audioProWebhook(request({...base,mode:'prod'}),env)).status,403);
 assert.equal((await audioProWebhook(request(base,Date.now()-3600000),env)).status,401);
 const bad=new Request('https://example.test/api/audio-pro/webhook',{method:'POST',headers:{'x-waffo-signature':'t=1,v1=bad'},body:JSON.stringify(base)});
 assert.equal((await audioProWebhook(bad,env)).status,401);
 assert.equal(db.prepare('SELECT count(*) n FROM entitlements').get().n,0,'AI-song entitlements untouched');
});
test('beta is explicit, no fake paid claim, checkout remains closed regardless of env flag',async()=>{
 const {DB}=database(),env={...envFor(DB),AUDIO_PRO_SALES_ENABLED:'true'};
 const status=await(await audioProStatus(new Request('https://example.test/api/audio-pro/status'),env)).json();
 assert.equal(status.pro,false);assert.equal(status.preview,true);assert.equal(status.advanced_access,true);assert.equal(status.sales_open,false);
 assert.equal((await audioProCheckout(new Request('https://example.test/api/audio-pro/checkout',{method:'POST',headers:{origin:'https://example.test'}}),env,new URL('https://example.test/api/audio-pro/checkout'))).status,503);
});

test('closed sales never grant free PRO after preview ends',async()=>{
 const paidFile=join(dir,'pro-paid.mjs');
 await build({entryPoints:['backend/audio-pro.mjs'],bundle:true,platform:'node',format:'esm',outfile:paidFile,logLevel:'silent',plugins:[{name:'paid-policy',setup(builder){builder.onLoad({filter:/pro-policy\.mjs$/},()=>({contents:'export const AUDIO_PRO_PREVIEW = false;',loader:'js'}));}}]});
 const paid=await import(paidFile);const {DB}=database();
 const response=await paid.audioProStatus(new Request('https://example.test/api/audio-pro/status'),{...envFor(DB),AUDIO_PRO_SALES_ENABLED:'false'});
 const status=await response.json();assert.equal(status.preview,false);assert.equal(status.sales_open,false);assert.equal(status.advanced_access,false);assert.equal(status.pro,false);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { build } from 'esbuild';
const dir=mkdtempSync(join(tmpdir(),'vts-audit-test-'));
await build({entryPoints:['backend/audio-pro-audit.mjs'],bundle:true,platform:'node',format:'esm',outfile:join(dir,'audit.mjs'),logLevel:'silent'});
const {withAudioProAudit}=await import(join(dir,'audit.mjs'));
const db=new DatabaseSync(':memory:');db.exec(readFileSync('migrations/0005_audio_pro_operations.sql','utf8'));
const env={SHIPSITE_ENVIRONMENT:'preview',DB:{prepare(sql){return {bind(...args){return {async run(){db.prepare(sql).run(...args)}}}}}}};
const request=new Request('https://example.test/api/audio-pro/portal',{method:'POST'});
test('billing response remains intact; persisted reference contains only minimal observed result',async()=>{
 const result=await withAudioProAudit(request,env,'portal',async()=>Response.json({portal_url:'https://provider.test/#token=DO_NOT_LOG'}));
 const ref=result.headers.get('X-Audio-Pro-Reference');assert.ok(ref);assert.equal(result.headers.get('Referrer-Policy'),'no-referrer');
 assert.equal((await result.json()).portal_url,'https://provider.test/#token=DO_NOT_LOG');
 const row=db.prepare('SELECT * FROM audio_pro_operations WHERE id=?').get(ref);assert.equal(row.operation,'portal');assert.equal(row.http_status,200);assert.equal(row.code,'ok');assert.equal(JSON.stringify(row).includes('DO_NOT_LOG'),false);
});
test('exceptions produce traceable safe errors, never raw provider errors',async()=>{
 const result=await withAudioProAudit(request,env,'checkout',async()=>{throw new Error('private-secret-token')});
 assert.equal(result.status,503);assert.deepEqual(await result.json(),{error:'service_unavailable'});
 const row=db.prepare('SELECT * FROM audio_pro_operations WHERE id=?').get(result.headers.get('X-Audio-Pro-Reference'));assert.equal(row.code,'service_unavailable');assert.equal(JSON.stringify(row).includes('private-secret'),false);
});
test('successful polling and invalid webhook do not create database write amplification',async()=>{
 const before=db.prepare('SELECT count(*) n FROM audio_pro_operations').get().n;
 await withAudioProAudit(request,env,'status',async()=>Response.json({pro:false}));
 await withAudioProAudit(request,env,'webhook',async()=>Response.json({error:'invalid_signature'},{status:401}));
 assert.equal(db.prepare('SELECT count(*) n FROM audio_pro_operations').get().n,before);
});

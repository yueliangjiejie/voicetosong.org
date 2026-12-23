import test from 'node:test';
import assert from 'node:assert/strict';
import ts from 'typescript';
import {readFile} from 'node:fs/promises';
const {outputText}=ts.transpileModule(await readFile('lib/audio/mic-level.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2020}});
const {micLevel}=await import('data:text/javascript;base64,'+Buffer.from(outputText).toString('base64'));
test('silence is finite and never clips',()=>assert.deepEqual(micLevel(new Float32Array(2048)),{peak:-96,rms:-96,clipping:false}));
test('RMS and peak in dBFS are distinct and clipping is detected',()=>{
 const result=micLevel(new Float32Array([0,-0.5,0,0.5]));
 assert.ok(Math.abs(result.peak+6.0206)<0.001);
 assert.ok(Math.abs(result.rms+9.0309)<0.001);
 assert.equal(result.clipping,false);
 assert.equal(micLevel(new Float32Array([0,-0.99,0])).clipping,true);
});

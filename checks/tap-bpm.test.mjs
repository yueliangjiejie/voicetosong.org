import test from 'node:test';
import assert from 'node:assert/strict';
import ts from 'typescript';
import { readFile } from 'node:fs/promises';
const source=await readFile('lib/audio/tap-bpm.ts','utf8');
const {outputText}=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2020}});
const {emptyTaps,recordTap,estimateBpm}=await import('data:text/javascript;base64,'+Buffer.from(outputText).toString('base64'));
const taps=times=>times.reduce(recordTap,emptyTaps());
test('initial state and exact tempo calculations',()=>{
 assert.equal(estimateBpm(emptyTaps().intervals),null);
 assert.equal(estimateBpm(taps([0,500,1000,1500]).intervals).bpm,120);
 assert.equal(estimateBpm(taps([0,750,1500,2250]).intervals).bpm,80);
 assert.equal(estimateBpm(taps([0,250]).intervals).bpm,240);
 assert.equal(estimateBpm(taps([0,2000]).intervals).bpm,30);
});
test('filters accidental fast taps and skips a long miss in a steady estimate',()=>{
 const s=taps([0,100,500,1000,1500,2500,3000]);
 assert.equal(s.taps,6);
 assert.equal(estimateBpm(s.intervals).bpm,120);
 assert.equal(estimateBpm(s.intervals).ignored,1);
});
test('restarts after a gap and limits recent history',()=>{
 const s=taps([0,500,1000,3200]);assert.equal(s.taps,1);
 assert.equal(estimateBpm(s.intervals),null);
 const full=taps(Array.from({length:20},(_,i)=>i*600));
 assert.equal(full.intervals.length,8);assert.equal(estimateBpm(full.intervals).bpm,100);
 assert.equal(recordTap(full,NaN),full);
});

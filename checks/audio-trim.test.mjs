import test from 'node:test';
import assert from 'node:assert/strict';
import ts from 'typescript';
import { readFile } from 'node:fs/promises';
const source=await readFile('lib/audio/trim.ts','utf8');
const {outputText}=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2020}});
const {trimFrames,trimAudio}=await import('data:text/javascript;base64,'+Buffer.from(outputText).toString('base64'));
test('trim range resolves exact decoded frames and clamps last sample',()=>{
  assert.deepEqual(trimFrames(44100*8,44100,1.25,3.75),{first:55125,last:165375,length:110250});
  assert.deepEqual(trimFrames(100,100,0.25,1.001),{first:25,last:100,length:75});
  assert.throws(()=>trimFrames(100,100,1,1));
  assert.throws(()=>trimFrames(100,100,0,NaN));
});
test('trim preserves channel data and never the rest of the original recording',()=>{
  class FakeAudioBuffer {
    constructor({length,sampleRate,numberOfChannels}){Object.assign(this,{length,sampleRate,numberOfChannels});this.data=Array.from({length:numberOfChannels},()=>new Float32Array(length));}
    getChannelData(i){return this.data[i]} copyToChannel(ch,i){this.data[i].set(ch)}
  }
  globalThis.AudioBuffer=FakeAudioBuffer;
  const b=new FakeAudioBuffer({length:8,sampleRate:4,numberOfChannels:2});b.data[0].set([0,1,2,3,4,5,6,7]);b.data[1].set([10,11,12,13,14,15,16,17]);
  const out=trimAudio(b,.5,1.5);
  assert.equal(out.length,4);assert.equal(out.sampleRate,4);assert.deepEqual([...out.data[0]],[2,3,4,5]);assert.deepEqual([...out.data[1]],[12,13,14,15]);assert.equal(b.length,8);
});

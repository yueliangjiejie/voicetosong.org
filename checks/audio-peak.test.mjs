import test from 'node:test';
import assert from 'node:assert/strict';
import { protectedSample, peakProtection } from '../lib/audio/peak-protection.mjs';
test('normal levels unchanged, louder signals bounded and symmetric',()=>{
 for(const v of [-0.8,-0.3,0,0.3,0.8]) assert.equal(protectedSample(v),v);
 for(const v of [0.81,1,2,10,100]) {assert.ok(protectedSample(v)<=1);assert.equal(protectedSample(-v),-protectedSample(v));}
});
test('live/offline helper creates a finite monotonic bounded shared curve',()=>{
 const node={};assert.equal(peakProtection({createWaveShaper:()=>node}),node);
 assert.equal(node.oversample,'none');assert.equal(node.curve.length,4097);
 for(let i=0;i<node.curve.length;i++){assert.ok(Number.isFinite(node.curve[i]));assert.ok(Math.abs(node.curve[i])<=1);if(i)assert.ok(node.curve[i]>=node.curve[i-1]);}
});

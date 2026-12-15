import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import ts from "typescript";
const {outputText} = ts.transpileModule(await readFile("lib/audio/melody.ts","utf8"),{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2020}});
const {melody}=await import("data:text/javascript;base64,"+Buffer.from(outputText).toString("base64"));
const rate=44100;
const tone=f=>Float32Array.from({length:rate*2},(_,i)=>0.4*Math.sin(2*Math.PI*i*f/rate));
function amplitude(x,f){
  let a=0,b=0;
  for(let i=0;i<x.length;i++){
    a+=x[i]*Math.sin(2*Math.PI*i*f/rate);
    b+=x[i]*Math.cos(2*Math.PI*i*f/rate);
  }
  return Math.hypot(a,b)*2/x.length;
}
test("silence is rejected and extracted instruments follow two different notes",()=>{
  assert.equal(melody(tone(0),rate,"instrument"),null);
  const x=tone(220);
  x.set(tone(330).subarray(rate),rate);
  const y=melody(x,rate,"instrument");
  assert.equal(y.length,x.length);
  assert.ok(amplitude(y.subarray(0,rate),220)>.15);
  assert.ok(amplitude(y.subarray(rate),329.63)>.15);
});
test("hum keeps the lead with a higher doubling, speech pulls a sustained pitch to a scale note",()=>{
  const hum=melody(tone(220),rate,"humming");
  assert.ok(amplitude(hum,220)>.25 && amplitude(hum,440)>.015);
  const speech=melody(tone(238),rate,"speech");
  assert.ok(amplitude(speech,220)>.23);
  assert.ok(amplitude(speech,238)<.05);
});

const keySource=await readFile("lib/audio/key.ts","utf8");
const keyCode=ts.transpileModule(keySource,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2020}}).outputText;
const {estimateKey}=await import("data:text/javascript;base64,"+Buffer.from(keyCode).toString("base64"));
test("key estimates distinguish major and minor chords and decline single tones",()=>{
  assert.equal(estimateKey(tone(0),rate),null);
  assert.equal(estimateKey(tone(440),rate),null);
  for(const [key,notes] of [["C major",[261.63,329.63,392]],["A minor",[220,261.63,329.63]],["G major",[196,246.94,293.66]]]){
    const chord=notes.map(tone).reduce((a,b)=>a.map((v,i)=>v+b[i]));
    assert.equal(estimateKey(chord,rate)?.key,key);
  }
});

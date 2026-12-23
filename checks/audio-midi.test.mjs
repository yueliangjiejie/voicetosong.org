import test from 'node:test';
import assert from 'node:assert/strict';
import ts from 'typescript';
import {readFile} from 'node:fs/promises';
const source=await readFile('lib/audio/audio-midi.ts','utf8');
const {outputText}=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2020}});
const {ANALYSIS_RATE,MAX_SECONDS,audioToNotes,notesToMidi,monoWav,noteName,synthNotes,SAMPLE_NOTES}=await import('data:text/javascript;base64,'+Buffer.from(outputText).toString('base64'));
function parseMidi(bytes) {
  const b=Buffer.from(bytes);assert.equal(b.toString('ascii',0,4),'MThd');
  assert.equal(b.readUInt32BE(4),6);assert.equal(b.readUInt16BE(8),0);assert.equal(b.readUInt16BE(10),1);assert.equal(b.readUInt16BE(12),480);
  assert.equal(b.toString('ascii',14,18),'MTrk');assert.equal(b.readUInt32BE(18),b.length-22);
  let i=22,tick=0,tempo=0,notes=[],open;
  const readVlq=()=>{let value=0,n;do{assert.ok(i<b.length);n=b[i++];value=(value<<7)|(n&127);}while(n&128);return value;};
  while(i<b.length){
    tick+=readVlq();const status=b[i++];
    if(status===0xff){const kind=b[i++],length=readVlq();if(kind===0x51){assert.equal(length,3);tempo=b.readUIntBE(i,3);}if(kind===0x2f){assert.equal(length,0);assert.equal(i,b.length);break;}i+=length;}
    else if(status===0xc0){assert.equal(b[i++],0);}
    else if(status===0x90){assert.equal(open,undefined);open={pitch:b[i++],start:tick};assert.ok(b[i++]>0);}
    else if(status===0x80){assert.ok(open);assert.equal(b[i++],open.pitch);assert.equal(b[i++],0);notes.push({...open,end:tick});open=undefined;}
    else assert.fail('unexpected MIDI event '+status);
  }
  assert.equal(tempo,500000);assert.equal(open,undefined);return notes;
}
test('single-note pitch tracking distinguishes melody, repeated note and rests',async()=>{
  const notes=await audioToNotes(synthNotes(SAMPLE_NOTES,5.2));
  assert.deepEqual(notes.map(n=>n.pitch),SAMPLE_NOTES.map(n=>n.pitch));
  notes.forEach((n,i)=>{assert.ok(Math.abs(n.start-SAMPLE_NOTES[i].start)<.075,JSON.stringify(n));assert.ok(Math.abs(n.end-SAMPLE_NOTES[i].end)<.075);});
  assert.ok(notes[2].end<notes[3].start);
});
test('pitch tracker rejects silence and noise, handles low/high notes',async()=>{
  assert.deepEqual(await audioToNotes(new Float32Array(ANALYSIS_RATE)),[]);
  let x=17; const noise=Float32Array.from({length:ANALYSIS_RATE},()=>{x=(x*48271)%2147483647;return x/2147483647-.5;});
  assert.deepEqual(await audioToNotes(noise),[]);
  const pitches=[36,48,79,83].map((pitch,i)=>({pitch,start:i*.75+.1,end:i*.75+.63}));
  assert.deepEqual((await audioToNotes(synthNotes(pitches,3))).map(n=>n.pitch),[36,48,79,83]);
});
test('standard MIDI file has real note on/off, correct timing, tempo and proper track length',()=>{
  const notes=parseMidi(notesToMidi(SAMPLE_NOTES));
  assert.deepEqual(notes,SAMPLE_NOTES.map(n=>({pitch:n.pitch,start:Math.round(n.start*960),end:Math.round(n.end*960)})));
  assert.equal(noteName(60),'C4');assert.equal(noteName(69),'A4');
  assert.throws(()=>notesToMidi([{pitch:60,start:3,end:2}]));
  assert.throws(()=>notesToMidi([{pitch:60,start:0,end:2},{pitch:60,start:1,end:3}]));
  assert.throws(()=>notesToMidi([{pitch:60,start:0,end:MAX_SECONDS+1}]));
});
test('preview is a decodable mono PCM WAV and processing can be cancelled',async()=>{
  const samples=synthNotes(SAMPLE_NOTES,5.2);const wav=Buffer.from(monoWav(samples));
  assert.equal(wav.toString('ascii',0,4),'RIFF');assert.equal(wav.toString('ascii',8,12),'WAVE');
  assert.equal(wav.readUInt32LE(24),ANALYSIS_RATE);assert.equal(wav.readUInt16LE(22),1);assert.equal(wav.readUInt32LE(40),samples.length*2);
  const c=new AbortController();await assert.rejects(audioToNotes(samples,()=>c.abort(),c.signal),/cancelled/);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import ts from 'typescript';
import { readFile } from 'node:fs/promises';
const source = await readFile('lib/audio/exports.ts', 'utf8');
const { outputText } = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2020 } });
const { encodeWav } = await import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`);

test('WAV contains correctly interleaved, clamped stereo PCM and preserves sample rate', async () => {
 const blob = encodeWav([new Float32Array([1, -1, 2]), new Float32Array([0.5, -0.5, -2])], 48000);
 const bytes = await blob.arrayBuffer(), v = new DataView(bytes);
 assert.equal(new TextDecoder().decode(bytes.slice(0,4)), 'RIFF');
 assert.equal(v.getUint32(24,true),48000);assert.equal(v.getUint16(22,true),2);assert.equal(v.getUint16(34,true),16);
 assert.equal(v.getUint32(40,true),12);assert.equal(v.getUint32(4,true),bytes.byteLength-8);
 assert.deepEqual(Array.from({length:6},(_,i)=>v.getInt16(44+i*2,true)),[32767,16384,-32768,-16384,32767,-32768]);
});
test('mono WAV records silence and correct byte rate', async () => {
 const v=new DataView(await encodeWav([new Float32Array(44100)],44100).arrayBuffer());
 assert.equal(v.getUint16(22,true),1);assert.equal(v.getUint32(28,true),88200);assert.equal(v.byteLength,88244);
});

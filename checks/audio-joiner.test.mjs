import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const root = process.cwd();
const esbuild = createRequire(import.meta.url)(path.join(root, 'node_modules', 'esbuild'));

// lib/audio/joiner.ts is browser-first TypeScript, so the tests bundle it once
// (decode.ts and encode-mp3.ts stay inlined) and import the result from .cache.
const bundlePath = path.join(root, '.cache', 'audio-joiner.bundle.mjs');
mkdirSync(path.dirname(bundlePath), { recursive: true });
esbuild.buildSync({
  entryPoints: [path.join(root, 'lib', 'audio', 'joiner.ts')],
  bundle: true,
  format: 'esm',
  platform: 'browser',
  target: 'es2020',
  outfile: bundlePath,
  logLevel: 'silent',
});
const { joinBuffers, joinFiles, exportJoinedMp3 } = await import(pathToFileURL(bundlePath).href);

const clip = (sampleRate, seconds, channels, value) => {
  const length = Math.round(sampleRate * seconds);
  const data = Array.from({ length: channels }, () => new Float32Array(length).fill(value));
  return {
    sampleRate, length, duration: length / sampleRate, numberOfChannels: channels,
    getChannelData: channel => data[channel], copyFromChannel() {}, copyToChannel() {},
  };
};

const stereoClip = () => {
  const left = new Float32Array(2205).fill(-0.5);
  const right = new Float32Array(2205).fill(-0.75);
  return {
    sampleRate: 22050, length: 2205, duration: 0.1, numberOfChannels: 2,
    getChannelData: channel => (channel === 0 ? left : right), copyFromChannel() {}, copyToChannel() {},
  };
};

// Smallest WAV that sniffSampleRate accepts: the fmt chunk carries the real rate.
const wavBytes = sampleRate => {
  const bytes = new ArrayBuffer(48), view = new DataView(bytes);
  const text = (at, value) => { for (let i = 0; i < value.length; i++) view.setUint8(at + i, value.charCodeAt(i)); };
  text(0, 'RIFF'); view.setUint32(4, 40, true); text(8, 'WAVE'); text(12, 'fmt ');
  view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true); view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true); view.setUint16(34, 16, true); text(36, 'data'); view.setUint32(40, 4, true);
  return bytes;
};

test('clips are joined in order at one sample rate with aligned channels', () => {
  const joined = joinBuffers([clip(44100, 0.1, 1, 0.5), stereoClip()], { sampleRate: 44100 });
  const left = joined.getChannelData(0), right = joined.getChannelData(1);
  assert.equal(joined.sampleRate, 44100);
  assert.equal(joined.numberOfChannels, 2);
  assert.equal(joined.length, 8820);
  assert.equal(Math.round(joined.duration * 1000), 200);
  assert.equal(left[0], 0.5);
  assert.equal(left[4409], 0.5);
  assert.equal(left[4410], -0.5);
  assert.equal(left[8819], -0.5);
  assert.equal(right[0], 0.5);
  assert.equal(right[4409], 0.5);
  assert.equal(right[6000], -0.75);
});

test('joinFiles decodes two local files in order and never touches the network', async () => {
  const decodedRates = [];
  let takes = 0;
  // Web Audio only exists in browsers; the stub proves the decode/join order.
  globalThis.AudioContext = class {
    constructor(options) { this.sampleRate = options?.sampleRate ?? 48000; }
    decodeAudioData() {
      const rate = this.sampleRate, length = Math.round(rate * 0.1), value = ++takes === 1 ? 0.25 : -0.25;
      decodedRates.push(rate);
      return Promise.resolve({
        sampleRate: rate, length, duration: length / rate, numberOfChannels: 1,
        getChannelData: () => new Float32Array(length).fill(value), copyFromChannel() {}, copyToChannel() {},
      });
    }
    close() {}
  };
  const requested = [];
  const originalFetch = globalThis.fetch;
  globalThis.fetch = (...args) => { requested.push(String(args[0])); throw new Error('network upload attempted'); };
  try {
    const joined = await joinFiles([
      new Blob([wavBytes(44100)], { type: 'audio/wav' }),
      new Blob([wavBytes(22050)], { type: 'audio/wav' }),
    ]);
    assert.deepEqual(decodedRates, [44100, 22050]);
    assert.equal(joined.sampleRate, 44100);
    assert.equal(joined.length, 8820);
    assert.equal(Math.round(joined.duration * 1000), 200);
    const data = joined.getChannelData(0);
    assert.equal(data[0], 0.25);
    assert.equal(data[4409], 0.25);
    assert.equal(data[4410], -0.25);
    assert.equal(data[8819], -0.25);
    assert.deepEqual(requested, []);
  } finally {
    delete globalThis.AudioContext;
    globalThis.fetch = originalFetch;
  }
});

test('export returns a decodable MP3 blob and every byte is produced locally', async () => {
  const joined = joinBuffers([clip(44100, 0.1, 2, 0.4), clip(44100, 0.1, 2, -0.4)]);
  const requested = [];
  const originalFetch = globalThis.fetch;
  globalThis.fetch = (...args) => { requested.push(String(args[0])); throw new Error('network upload attempted'); };
  try {
    const blob = await exportJoinedMp3(joined);
    assert.equal(blob.type, 'audio/mpeg');
    assert.ok(blob.size > 1000);
    const head = new Uint8Array(await blob.slice(0, 2).arrayBuffer());
    assert.equal(head[0], 0xff);
    assert.equal(head[1] & 0xe0, 0xe0);
    assert.equal(head[1] & 0x18, 0x18);
    assert.equal(head[1] & 0x06, 0x02);
    assert.deepEqual(requested, []);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('broken input fails with a retryable message instead of empty audio', async () => {
  assert.throws(() => joinBuffers([]), /at least one/);
  assert.throws(() => joinBuffers([{ sampleRate: 44100, length: 0, numberOfChannels: 1, getChannelData: () => new Float32Array(0) }]), /Clip 1/);
  await assert.rejects(() => joinFiles([]), /at least one/);
  await assert.rejects(() => joinFiles([new Blob([new ArrayBuffer(12)])]), /Clip 1/);
});

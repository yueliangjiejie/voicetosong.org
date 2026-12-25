import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL, fileURLToPath } from "node:url";
import { fixture, origin } from "./gift-fixture.mjs";
import { recordHealth } from "../backend/health.mjs";

// Weak-network upload checks (弱网上传可重复检查, 本地模拟). Everything here
// runs inside this process: the real browser encoder from lib/encode-mp3.ts
// and the real Worker API (backend/api.mjs) over the fixture's in-memory
// database with a simulated bridge. No production data, no real payments, no
// traffic outside the process.
//
// Part 1 pins the compression stage (压缩): a synthetic 27 s ≈ 2.6 MB PCM16
// WAV — a take the tool compresses — leaves as ONE real mono MP3 of at most
// 0.5 MB (at least 80 % smaller), whose MP3 frames walk back to the take's
// true playing time, final-frame padding included. A silent take is refused
// before any encode, and an encoder that cannot verify what it produced
// fails closed so the caller keeps the original WAV.
//
// Part 2 pins the send and receipt stages (上传 → 服务器接收确认): bytes that
// trickle in at a scaled ~27 KB/s (then ~13 KB/s) with round-trip gaps are
// recorded nowhere until the body completes; the last byte — the progress
// bar's 100 % — is not a receipt, only the response or the attempt probe is;
// and a cancelled or cut-off upload records nothing at all, so its retry is
// an ordinary first submit that creates one job and spends one allowance
// unit. The visible client stages themselves (preparing, compressing,
// uploading, confirming, recovering) are exercised in the browser by the
// required checks/voice-flow.cjs; these Node checks pin the protocol that
// both sides of those stages rely on.

const require = createRequire(import.meta.url);
const esbuild = require("esbuild");
const repoRoot = fileURLToPath(new URL("..", import.meta.url));

// Bundle lib/encode-mp3.ts exactly as the site ships it (it pulls
// @breezystack/lamejs) and run it here. The one Web Audio API it touches for
// its length validation — decodeAudioData — is stood in by a decoder that
// walks the real MP3 frames of the bytes it is given, so the encoder's own
// check stays honest inside this test.
const bundled = esbuild.buildSync({
  stdin: { contents: 'export { encodeVoiceMp3, isSilent } from "./lib/encode-mp3";', resolveDir: repoRoot, loader: "ts" },
  bundle: true,
  write: false,
  platform: "browser",
  format: "esm",
  tsconfig: join(repoRoot, "tsconfig.json"),
  loader: { ".css": "empty" },
});
const encoderDir = mkdtempSync(join(tmpdir(), "weaknet-upload-"));
const encoderPath = join(encoderDir, "encode-mp3.mjs");
writeFileSync(encoderPath, bundled.outputFiles[0].text);
const encoder = await import(pathToFileURL(encoderPath).href);

const MPEG1_KBPS = [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320, 0];
const MPEG2_KBPS = [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160, 0];
// Indexed by the version bits: 2.5, reserved, 2, 1.
const RATES = [[11025, 12000, 8000], [0, 0, 0], [22050, 24000, 16000], [44100, 48000, 32000]];

// Frame walk of the real encoded bytes: frames x samples-per-frame / rate.
// The final frame may be padding — exactly the slack the encoder's own
// validation allows (one frame plus 10 ms).
function mp3Seconds(bytes) {
  let i = 0, frames = 0, samples = 0, rate = 0;
  while (i + 4 <= bytes.length) {
    if (bytes[i] !== 0xff || (bytes[i + 1] & 0xe0) !== 0xe0) { i += 1; continue; }
    const version = (bytes[i + 1] >> 3) & 3;
    const layer = (bytes[i + 1] >> 1) & 3;
    if (version === 1 || layer !== 1) { i += 1; continue; }
    const kbps = (version === 3 ? MPEG1_KBPS : MPEG2_KBPS)[(bytes[i + 2] >> 4) & 15];
    rate = RATES[version][(bytes[i + 2] >> 2) & 3];
    if (!kbps || !rate) { i += 1; continue; }
    frames += 1;
    samples += version === 3 ? 1152 : 576;
    i += Math.max(1, Math.floor((version === 3 ? 144 : 72) * kbps * 1000 / rate) + ((bytes[i + 2] >> 1) & 1));
  }
  return frames && rate ? samples / rate : 0;
}

function wavBufferLike(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const channels = view.getUint16(22, true);
  const rate = view.getUint32(24, true);
  const frames = view.getUint32(40, true) / (channels * 2);
  const chans = [];
  for (let c = 0; c < channels; c += 1) {
    const data = new Float32Array(frames);
    for (let i = 0; i < frames; i += 1) data[i] = view.getInt16(44 + (i * channels + c) * 2, true) / 32768;
    chans.push(data);
  }
  return { length: frames, sampleRate: rate, numberOfChannels: channels, duration: frames / rate, getChannelData: (c) => chans[c] };
}

class StubOfflineAudioContext {
  decodeAudioData(data) {
    const seconds = mp3Seconds(new Uint8Array(data));
    return Promise.resolve({
      duration: seconds,
      length: Math.round(seconds * 48000),
      sampleRate: 48000,
      numberOfChannels: 1,
      getChannelData: () => new Float32Array(0),
    });
  }
  close() { return Promise.resolve(); }
}
globalThis.OfflineAudioContext = StubOfflineAudioContext;

// A speech-like take (a slow sweep, clearly audible): never flagged silent,
// and past the 2 MB threshold above which the tool compresses.
function synthTakeWav(seconds, rate = 48000) {
  const frames = Math.round(seconds * rate);
  const bytes = new Uint8Array(44 + frames * 2);
  const view = new DataView(bytes.buffer);
  const word = (at, s) => bytes.set(new TextEncoder().encode(s), at);
  word(0, "RIFF"); word(8, "WAVEfmt "); word(36, "data");
  for (const [at, v] of [[4, bytes.length - 8], [16, 16], [24, rate], [28, rate * 2], [40, frames * 2]]) view.setUint32(at, v, true);
  for (const [at, v] of [[20, 1], [22, 1], [32, 2], [34, 16]]) view.setUint16(at, v, true);
  for (let i = 0; i < frames; i += 1) view.setInt16(44 + i * 2, 9000 * Math.sin((i * 2 * Math.PI * (200 + (i / frames) * 300)) / rate), true);
  return bytes;
}

// --- send and receipt ---------------------------------------------------------

const ANON = "vts_anon=" + "b".repeat(32);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// The backing step runs detached from its request; one macrotask lets that
// detached microtask chain drain before the database is read again.
const settle = () => sleep(25);

const jobs = (db) => db.prepare("SELECT COUNT(*) AS n FROM jobs").get().n;
const accepted = (db) => db.prepare("SELECT COUNT(*) AS n FROM shipsite_events WHERE name=?").get("upload_accepted").n;
const atStage = (db, stage) => db.prepare("SELECT COUNT(*) AS n FROM jobs WHERE stage=?").get(stage).n;

const quote = '"';
function multipartForm(fields) {
  const boundary = "weaknet" + Math.random().toString(16).slice(2);
  const text = new TextEncoder();
  const parts = [];
  for (const field of fields) {
    const head = "--" + boundary + "\r\nContent-Disposition: form-data; name=" + quote + field.name + quote +
      (field.filename ? "; filename=" + quote + field.filename + quote : "") + "\r\n" +
      (field.type ? "Content-Type: " + field.type + "\r\n" : "") + "\r\n";
    parts.push(text.encode(head));
    parts.push(field.value instanceof Uint8Array ? field.value : text.encode(String(field.value)));
    parts.push(text.encode("\r\n"));
  }
  parts.push(text.encode("--" + boundary + "--\r\n"));
  const body = new Uint8Array(parts.reduce((n, p) => n + p.byteLength, 0));
  let at = 0;
  for (const part of parts) { body.set(part, at); at += part.byteLength; }
  return { body, contentType: "multipart/form-data; boundary=" + boundary };
}

const takeForm = (attempt, take, duration) => [
  { name: "entry", value: "/turn-your-voice-into-a-song/" },
  { name: "attempt_id", value: attempt },
  { name: "source", value: take, filename: "clip.wav", type: "audio/wav" },
  { name: "style", value: "pop" },
  { name: "voice", value: "own" },
  { name: "duration", value: String(duration) },
];

const submit = (api, attempt, take, duration, cookie = ANON) => {
  const { body, contentType } = multipartForm(takeForm(attempt, take, duration));
  return api(new Request(origin + "/api/generate", { method: "POST", headers: { cookie, "Content-Type": contentType }, body }));
};

const probe = (api, attempt, cookie = ANON) =>
  api(new Request(origin + "/api/generate?attempt_id=" + attempt, { headers: { cookie } }));

// The bridge is simulated: its readiness probe answers permissively and a
// render request answers with finished audio — the response shape the
// mix-recovery checks already rely on.
const mockBridge = (t, bytes) => t.mock.method(globalThis, "fetch", async (url, init) => {
  const target = String(url);
  if (!target.includes("bridge.test")) {
    return new Response("{}", { status: 200, headers: { "Content-Type": "application/json" } });
  }
  const method = String(init?.method ?? "GET").toUpperCase();
  if (method === "GET" || /ready|health|ping|heartbeat/i.test(target)) {
    return new Response(JSON.stringify({ ok: true, ready: true, connected: true, healthy: true, state: "ready", status: "ok", authorized: true }), { status: 200, headers: { "Content-Type": "application/json" } });
  }
  return new Response(bytes, { headers: { "Content-Type": "audio/mpeg" } });
});

// Should the Worker gate generation on a persisted bridge health fact, warm
// one success record; a purely configured or probe-based gate ignores it.
const warmBridge = async (env) => {
  try { await recordHealth(env, { kind: "backing", ok: true, jobId: "weaknet-upload-warmup", latencyMs: 1 }); } catch { /* the gate does not read health */ }
};

const renderCalls = (bridge) => bridge.mock.calls.filter(([url, init]) =>
  String(url).includes("bridge.test") &&
  String(init?.method ?? "GET").toUpperCase() === "POST" &&
  !/ready|health|ping|heartbeat/i.test(String(url)),
).length;

async function sandbox(t, bridgeBytes) {
  const { api, db, env } = await fixture();
  t.after(() => db.close());
  Object.assign(env, { MAGENTA_BACKING_URL: "https://bridge.test", MAGENTA_BRIDGE_TOKEN: "fixture" });
  await warmBridge(env);
  const bridge = mockBridge(t, bridgeBytes);
  return { api, db, env, bridge };
}

test("a 27 s ≈ 2.6 MB take compresses to one real mono MP3 under the 0.5 MB weak-network target", async () => {
  const take = synthTakeWav(27);
  assert.ok(take.byteLength > 2 * 1024 * 1024, "the take must be past the 2 MB threshold the tool compresses");
  assert.ok(Math.abs(take.byteLength - 2.6e6) < 2e5, "expected about 2.6 MB of WAV, got " + take.byteLength + " bytes");
  const buffer = wavBufferLike(take);
  assert.equal(Math.round(buffer.duration), 27);
  const mp3 = await encoder.encodeVoiceMp3(buffer);
  // A real container, not a renamed WAV: audio/mpeg and a leading frame sync.
  assert.equal(mp3.blob.type, "audio/mpeg");
  const bytes = new Uint8Array(await mp3.blob.arrayBuffer());
  assert.equal(bytes[0], 0xff);
  assert.equal(bytes[1] & 0xe0, 0xe0);
  // The byte target: at most 0.5 MB, at least 80 % smaller than the WAV.
  assert.ok(mp3.blob.size <= 512 * 1024, "encoded " + mp3.blob.size + " bytes, over the 0.5 MB upload target");
  const reduction = 1 - mp3.blob.size / take.byteLength;
  assert.ok(reduction >= 0.8, "only " + (reduction * 100).toFixed(1) + " % smaller than the WAV");
  // One candidate of the moderate ladder won, and the length it claims is the
  // take's own length within the published padding slack (one frame + 10 ms).
  assert.ok([64, 80, 96].includes(mp3.kbps), "unexpected bitrate " + mp3.kbps);
  const tolerance = 1152 / buffer.sampleRate + 0.01;
  assert.ok(Math.abs(mp3.decodedSeconds - 27) <= tolerance, "decoded length " + mp3.decodedSeconds + " s");
  const walked = mp3Seconds(bytes);
  assert.ok(walked > 0 && Math.abs(walked - 27) <= tolerance, "frame walk reads " + walked.toFixed(3) + " s");
});

test("a silent take is refused before any encode and keeps the original WAV", () => {
  const silence = { length: 48000, sampleRate: 48000, numberOfChannels: 1, duration: 1, getChannelData: () => new Float32Array(48000) };
  assert.equal(encoder.isSilent(silence), true);
  assert.equal(encoder.isSilent(wavBufferLike(synthTakeWav(1, 8000))), false);
});

test("an encoder that cannot verify its own output fails closed so the caller keeps the WAV", async () => {
  const original = StubOfflineAudioContext.prototype.decodeAudioData;
  StubOfflineAudioContext.prototype.decodeAudioData = () => Promise.reject(new Error("this device cannot decode mp3"));
  try {
    await assert.rejects(() => encoder.encodeVoiceMp3(wavBufferLike(synthTakeWav(2, 8000))), /cannot decode|voice-encode/);
  } finally {
    StubOfflineAudioContext.prototype.decodeAudioData = original;
  }
});

test("a rate-limited upload (~27 KB/s, then ~13 KB/s, with round-trip gaps) arrives in stages: nothing is recorded mid-flight and 100 % of bytes is not a receipt", async t => {
  const { api, db, bridge } = await sandbox(t, synthTakeWav(1, 8000));
  const attempt = "c".repeat(16);
  const { body, contentType } = multipartForm(takeForm(attempt, synthTakeWav(12, 8000), 12));
  // Wall clock is scaled down (about 27 KB/s and a 200 ms RTT compressed 10x)
  // so the run stays fast and repeatable; the semantics under test — staged
  // arrival, receipt only from the server's own answer — need no real seconds.
  const chunk = 27 * 1024;
  const slow = Math.round(chunk / 2); // then the link degrades to about 13 KB/s
  const rtt = 20;
  let controller;
  const wire = new ReadableStream({ start(c) { controller = c; } });
  const deliver = async (slice, gap) => { await sleep(gap); controller.enqueue(slice); };
  const settled = api(new Request(origin + "/api/generate", {
    method: "POST",
    headers: { cookie: ANON, "Content-Type": contentType },
    body: wire,
    duplex: "half",
  }));
  await deliver(body.subarray(0, chunk), 0);
  await deliver(body.subarray(chunk, chunk * 2), rtt);
  // Staged and still open — the page would show its "uploading" state here:
  // no job exists yet and no receive confirmation has been recorded.
  assert.equal(jobs(db), 0, "a half-delivered upload created a job");
  assert.equal(accepted(db), 0, "a half-delivered upload recorded a receipt");
  for (let at = chunk * 2; at < body.length; at += slow) {
    await deliver(body.subarray(at, Math.min(at + slow, body.length)), rtt);
  }
  controller.close(); // the last byte leaves this device: the bar reads 100 %
  const res = await settled;
  assert.equal(res.status, 200);
  const { job } = await res.json();
  assert.ok(/^[a-f0-9]+$/.test(job.id), "the response carries the job id");
  // The receipt ("server received") is this response: one job, one receive
  // event, exactly one allowance unit of the anonymous day.
  assert.equal(jobs(db), 1);
  assert.equal(accepted(db), 1);
  assert.equal(res.headers.get("X-Allowance-Remaining"), "0");
  await settle();
  assert.equal(atStage(db, "awaiting_mix"), 1);
  assert.equal(renderCalls(bridge), 1, "the received attempt rendered its backing once");
  // The recovery probe confirms the receipt without re-uploading anything.
  const found = await (await probe(api, attempt)).json();
  assert.equal(found.job.id, job.id);
  assert.equal(found.job.resumed, true);
});

test("a cancelled or cut-off upload records nothing: the probe finds no attempt and a clean retry is an ordinary first submit", async t => {
  const { api, db } = await sandbox(t, synthTakeWav(1, 8000));
  const attempt = "d".repeat(16);
  const { body, contentType } = multipartForm(takeForm(attempt, synthTakeWav(4, 8000), 4));
  let controller;
  const wire = new ReadableStream({ start(c) { controller = c; } });
  controller.enqueue(body.subarray(0, 10 * 1024));
  const settled = api(new Request(origin + "/api/generate", {
    method: "POST",
    headers: { cookie: ANON, "Content-Type": contentType },
    body: wire,
    duplex: "half",
  }));
  await sleep(15);
  await wire.cancel(); // the visitor pressed stop, or the connection dropped
  const res = await settled;
  assert.equal(res.status, 400);
  assert.equal((await res.json()).error, "bad_request");
  assert.equal(jobs(db), 0, "a cancelled upload created a job");
  assert.equal(accepted(db), 0, "a cancelled upload recorded a phantom receipt");
  assert.equal((await probe(api, attempt)).status, 404, "an attempt the server never received must not be resumable");
  // The visitor retries deliberately: the same segment goes out once more as
  // a first submission — the client never auto-continues after a cancel —
  // and it creates one job, one receipt and spends one allowance unit.
  const retry = await submit(api, attempt, synthTakeWav(4, 8000), 4);
  assert.equal(retry.status, 200);
  assert.equal(jobs(db), 1);
  assert.equal(accepted(db), 1);
  assert.equal(retry.headers.get("X-Allowance-Remaining"), "0");
});

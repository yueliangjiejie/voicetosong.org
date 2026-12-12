// Regression reproduction for the voice-to-song upload validation chain.
// Run: node scripts/repro-audio-validate.mjs
//
// Reproduces the owner's reported production failures against the CURRENT
// backend/validate.mjs + the proposed normalized-PCM-WAV client contract:
//   1. ffmpeg 48 kHz 3 s M4A into validateAudio(expectSeconds: 3) -> audio_undecodable
//   2. 12 s WebM misjudged as MP3 (0.024 s) -> audio_too_short, and api.mjs:313 passes it through
//   3. corrupt WAV reported as a duration problem instead of undecodable
//   4. a normalized PCM16 WAV (what the fixed client sends) passes cleanly
//   5. too-short / too-long / duration-mismatch are each their own error
// When ffmpeg is available on the runner, real codec files are generated;
// otherwise faithful container-header fixtures (EBML/ftyp bytes) are used.

import { strict as assert } from "node:assert";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { validateAudio, decodedAudio, wavDuration } from "../backend/validate.mjs";

const results = [];
const check = (name, fn) => {
  try {
    fn();
    results.push({ name, ok: true });
  } catch (e) {
    results.push({ name, ok: false, error: e.message });
  }
};

// --- fixtures ---------------------------------------------------------- //

function wavFile(seconds, rate = 48000, channels = 1, corrupt = false) {
  const samples = Math.max(1, Math.round(seconds * rate));
  const dataBytes = samples * channels * 2;
  const buf = Buffer.alloc(44 + dataBytes);
  buf.write("RIFF", 0);
  buf.writeUInt32LE(36 + dataBytes, 4);
  buf.write("WAVE", 8);
  buf.write("fmt ", 12);
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20); // PCM
  buf.writeUInt16LE(channels, 22);
  buf.writeUInt32LE(rate, 24);
  buf.writeUInt32LE(rate * channels * 2, 28);
  buf.writeUInt16LE(channels * 2, 32);
  buf.writeUInt16LE(16, 34);
  buf.write("data", 36);
  buf.writeUInt32LE(dataBytes, 40);
  // a quiet sine so the bytes look like audio
  for (let i = 0; i < samples; i += 1) {
    const v = Math.round(Math.sin((2 * Math.PI * 440 * i) / rate) * 12000);
    buf.writeInt16LE(v, 44 + i * channels * 2);
  }
  // corrupt: the file is really truncated (a download cut off), so the data
  // chunk claims more bytes than the file carries
  return corrupt ? buf.subarray(0, 44 + Math.floor(dataBytes / 3)) : buf;
}

// EBML magic + Segment: what every WebM/Opus file starts with.
const webmFixture = Buffer.concat([
  Buffer.from([0x1a, 0x45, 0xdf, 0xa3]),
  Buffer.alloc(2048, 0x42),
]);
// ftyp box + mdat: what every MP4/M4A/AAC file starts with.
const m4aFixture = Buffer.concat([
  Buffer.from([0, 0, 0, 24]),
  Buffer.from("ftypM4A ", "ascii"),
  Buffer.from([0, 0, 0, 0]),
  Buffer.from("M4A mp42isom", "ascii"),
  Buffer.alloc(2048, 0x00),
]);

const withFfmpeg = (args, out) => {
  execFileSync("ffmpeg", ["-loglevel", "error", "-y", ...args, out], { stdio: "pipe" });
  return existsSync(out) ? readFileSync(out) : null;
};

const dir = mkdtempSync(join(tmpdir(), "vts-repro-"));
let real = {};
try {
  real.m4a = withFfmpeg(
    ["-f", "lavfi", "-i", "sine=frequency=440:duration=3", "-ar", "48000", "-c:a", "aac"],
    join(dir, "take.m4a"),
  );
  real.webm = withFfmpeg(
    ["-f", "lavfi", "-i", "sine=frequency=440:duration=12", "-ar", "48000", "-c:a", "libopus"],
    join(dir, "take.webm"),
  );
  real.mp3 = withFfmpeg(
    ["-f", "lavfi", "-i", "sine=frequency=440:duration=3", "-ar", "44100", "-c:a", "libmp3lame", "-b:a", "128k"],
    join(dir, "take.mp3"),
  );
  real.wav = withFfmpeg(
    ["-f", "lavfi", "-i", "sine=frequency=440:duration=3", "-ar", "48000", "-c:a", "pcm_s16le"],
    join(dir, "take.wav"),
  );
} catch {
  real = {};
}

const src = (name) => (real[name] ? "ffmpeg" : "fixture");
const webm = real.webm ?? webmFixture;
const m4a = real.m4a ?? m4aFixture;

// --- the contract the fixed server must hold --------------------------- //

// (4) The normalized PCM16 WAV the fixed client sends passes cleanly, with the
// real duration measured from the bytes.
check("normalized PCM16 WAV (3 s, 48 kHz) passes with expectSeconds 3", () => {
  const r = validateAudio(wavFile(3), { mime: "audio/wav", label: "Recording", expectSeconds: 3, maxSeconds: 28 });
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.equal(r.info.format, "wav");
  assert.ok(Math.abs(r.info.seconds - 3) < 0.05, `seconds=${r.info.seconds}`);
});

check("wavDuration reads a real WAV's data chunk", () => {
  const d = wavDuration(wavFile(2.5));
  assert.ok(d && Math.abs(d.seconds - 2.5) < 0.02, JSON.stringify(d));
});

// (1) M4A/AAC must never be reported as a duration mismatch: it is an
// unsupported/undecodable format here, and the error says so.
check("M4A/AAC (3 s, 48 kHz) -> audio_undecodable, not audio_duration_mismatch", () => {
  const r = validateAudio(m4a, { mime: "audio/mp4", label: "Upload", expectSeconds: 3, maxSeconds: 28 });
  assert.equal(r.ok, false, "M4A must be rejected, the engine takes WAV/MP3");
  assert.equal(r.error, "audio_undecodable", `got ${r.error}: ${r.message}`);
  assert.ok(r.message.toLowerCase().includes("audio"), r.message);
});

check("M4A bytes are not decoded as MP3", () => {
  const d = decodedAudio(m4a, "audio/mp4");
  assert.equal(d, null, `m4a decoded as ${JSON.stringify(d)}`);
});

// (2) A 12 s WebM must not be misjudged as a 0.024 s MP3 (the sync-scan
// fallback), and must not slip through as audio_too_short.
check("WebM/Opus (12 s) -> audio_undecodable, not audio_too_short", () => {
  const d = decodedAudio(webm, "audio/webm");
  assert.equal(d, null, `webm decoded as ${JSON.stringify(d)}`);
  const r = validateAudio(webm, { mime: "audio/webm", label: "Recording", expectSeconds: 12, maxSeconds: 28 });
  assert.equal(r.ok, false);
  assert.equal(r.error, "audio_undecodable", `got ${r.error}: ${r.message}`);
});

check("WebM without expectSeconds is still rejected (no container passthrough)", () => {
  const r = validateAudio(webm, { mime: "audio/webm", label: "Recording", maxSeconds: 28 });
  assert.equal(r.ok, false, "a container the server cannot decode must not pass as seconds:null");
  assert.equal(r.error, "audio_undecodable");
});

// (3) A corrupt file is undecodable, never a "duration mismatch".
check("corrupt WAV (truncated data) -> audio_undecodable", () => {
  const r = validateAudio(wavFile(3, 48000, 1, true), { mime: "audio/wav", label: "Upload", expectSeconds: 3 });
  assert.equal(r.ok, false);
  assert.equal(r.error, "audio_undecodable", `got ${r.error}`);
});

// Too-short is its own error and is always rejected.
check("0.3 s WAV under minSeconds -> audio_too_short (rejected)", () => {
  const r = validateAudio(wavFile(0.3), { mime: "audio/wav", label: "Recording", minSeconds: 1, maxSeconds: 28 });
  assert.equal(r.ok, false);
  assert.equal(r.error, "audio_too_short");
});

// Too-long is its own error.
check("40 s WAV over maxSeconds 28 -> audio_too_long", () => {
  const r = validateAudio(wavFile(40), { mime: "audio/wav", label: "Recording", maxSeconds: 28 });
  assert.equal(r.ok, false);
  assert.equal(r.error, "audio_too_long");
});

// A real MP3 sample passes (samples and paid mixes are MP3).
if (real.mp3) {
  check("real MP3 (3 s) passes with expectSeconds 3", () => {
    const r = validateAudio(real.mp3, { mime: "audio/mpeg", label: "Sample", expectSeconds: 3, maxSeconds: 28 });
    assert.equal(r.ok, true, JSON.stringify(r));
    assert.equal(r.info.format, "mp3");
  });
} else {
  check("real MP3 (skipped: no ffmpeg on runner)", () => {});
}

// Empty and oversized keep their own errors.
check("empty bytes -> empty_audio", () => {
  const r = validateAudio(Buffer.alloc(0), { mime: "audio/wav", label: "Upload" });
  assert.equal(r.error, "empty_audio");
});
check("over 20 MiB -> audio_too_large at the status limit", () => {
  const r = validateAudio(Buffer.alloc(20971521), { mime: "audio/wav", label: "Upload", maxBytes: 20971520 });
  assert.equal(r.error, "audio_too_large");
});

rmSync(dir, { recursive: true, force: true });

// --- report ------------------------------------------------------------ //

let failed = 0;
for (const r of results) {
  if (!r.ok) failed += 1;
  console.log(`${r.ok ? "PASS" : "FAIL"}  ${r.name}${r.ok ? "" : `\n      -> ${r.error}`}`);
}
console.log(`\nfixtures: ${src("m4a")} m4a, ${src("webm")} webm, ${src("mp3")} mp3`);
console.log(`${results.length - failed}/${results.length} passed${failed ? ` — ${failed} regression(s) reproduced` : ""}`);
process.exit(failed ? 1 : 0);

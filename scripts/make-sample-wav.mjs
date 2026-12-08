// Builds the tool's sample take as a real audio file: an 8.000 s, 16 kHz mono
// 16-bit PCM WAV converted with ffmpeg from public/sounds/sample-voice.mp3.
// The output is committed (public/sounds/sample-voice-8s.wav) so the build is
// deterministic and does not need ffmpeg; rerun this script to regenerate it:
//   node scripts/make-sample-wav.mjs
import { execFileSync } from "node:child_process";
import { statSync } from "node:fs";
import ffmpeg from "ffmpeg-static";

const src = "public/sounds/sample-voice.mp3";
const out = "public/sounds/sample-voice-8s.wav";

execFileSync(ffmpeg, [
  "-y",
  "-i", src,
  "-t", "8",
  "-ac", "1",
  "-ar", "16000",
  "-acodec", "pcm_s16le",
  "-af", "apad",
  out,
], { stdio: ["ignore", "ignore", "inherit"] });

// Read the length back from the WAV header so the fixture is verified, not assumed.
const buf = execFileSync("node", ["-e", `
const b = require("node:fs").readFileSync(${JSON.stringify(out)});
let pos = 12, rate = 0, channels = 0, bits = 0, dataSize = 0;
while (pos + 8 <= b.length) {
  const id = b.toString("ascii", pos, pos + 4), size = b.readUInt32LE(pos + 4);
  if (id === "fmt ") { channels = b.readUInt16LE(pos + 10); rate = b.readUInt32LE(pos + 12); bits = b.readUInt16LE(pos + 22); }
  else if (id === "data") { dataSize = Math.min(size, b.length - pos - 8); break; }
  pos += 8 + size + (size % 2);
}
const frames = dataSize / (channels * bits / 8);
console.log(JSON.stringify({ rate, channels, bits, seconds: frames / rate, bytes: b.length }));
`]).toString();
const info = JSON.parse(buf);
console.log(out, info, statSync(out).size, "bytes");
if (info.rate !== 16000 || info.channels !== 1 || Math.abs(info.seconds - 8) > 0.01) {
  console.error("fixture is not 8 s 16 kHz mono", info);
  process.exit(1);
}

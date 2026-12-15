// Worker-side checks on the audio the site receives: the size and the real
// decoded duration are measured from the bytes, never taken from what the
// sender claimed.

export const MAX_AUDIO_BYTES = 25 * 1024 * 1024;
export const MAX_BRIDGE_BYTES = 14_000_000;
const MAX_SCAN_BYTES = 4 * 1024 * 1024;

const BITRATES = [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320, 0];
const BITRATES2 = [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160, 0];
const RATES = [44100, 48000, 32000, 0];
const RATES2 = [22050, 24000, 16000, 0];
const RATES25 = [11025, 12000, 8000, 0];

// Decodes the MP3 frame by frame and returns the played length in seconds, or
// null when the bytes are not a decodable MPEG audio stream.
function toArrayBuffer(b) {
  return ArrayBuffer.isView(b) ? b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) : b;
}

export function mp3Duration(bytes, excerpt = false) {
  const offsets = excerpt ? [] : null;
  bytes = toArrayBuffer(bytes);
  const v = new DataView(bytes);
  let pos = 0;
  if (bytes.byteLength > 10 && v.getUint32(0) === 0x49443302) {
    // "ID3" version 2: the size is four 7-bit groups.
    const size = ((v.getUint8(6) & 0x7f) << 21) | ((v.getUint8(7) & 0x7f) << 14) | ((v.getUint8(8) & 0x7f) << 7) | (v.getUint8(9) & 0x7f);
    pos = 10 + size;
  }
  let frames = 0;
  let sampleRate = 0;
  let samplesPerFrame = 1152;
  let firstFramePos = -1;
  let xingFrames = 0;
  const end = Math.min(bytes.byteLength, MAX_SCAN_BYTES);
  while (pos + 4 <= end) {
    if (v.getUint8(pos) !== 0xff || (v.getUint8(pos + 1) & 0xe0) !== 0xe0) {
      pos += 1;
      continue;
    }
    const h1 = v.getUint8(pos + 1);
    const h2 = v.getUint8(pos + 2);
    const h3 = v.getUint8(pos + 3);
    const versionBits = (h1 >> 3) & 0x03;
    const layerBits = (h1 >> 1) & 0x03;
    if (versionBits === 1 || layerBits !== 1) {
      pos += 1;
      continue;
    }
    const mpeg1 = versionBits === 3;
    const rate = RATES[(h2 >> 2) & 0x03];
    const bitrateIdx = (h2 >> 4) & 0x0f;
    const bitrateK = (mpeg1 ? BITRATES : BITRATES2)[bitrateIdx];
    if (!rate || !bitrateIdx || bitrateIdx === 15) {
      pos += 1;
      continue;
    }
    const padding = (h2 >> 1) & 0x01;
    const spf = mpeg1 ? 1152 : 576;
    const frameLen = Math.floor((spf / 8) * (bitrateK * 1000) / rate) + padding;
    if (frameLen < 24) {
      pos += 1;
      continue;
    }
    if (firstFramePos < 0) {
      firstFramePos = pos;
      sampleRate = rate;
      samplesPerFrame = spf;
      // A Xing/Info header carries the exact frame count of the whole file.
      const tag = String.fromCharCode(v.getUint8(pos + 4), v.getUint8(pos + 5), v.getUint8(pos + 6), v.getUint8(pos + 7));
      if ((tag === "Xing" || tag === "Info") && pos + 12 <= end) {
        const flags = v.getUint32(pos + 8);
        if (flags & 1 && pos + 16 <= end) xingFrames = v.getUint32(pos + 12);
      }
    }
    if (offsets && pos+frameLen<=end) offsets.push(pos);
    frames += 1;
    pos += frameLen;
  }
  if (!sampleRate) return null;
  if (offsets) {
    // Only complete middle frames. Omit the file header and its full-length seek table.
    const count = Math.min(Math.floor(15*sampleRate/samplesPerFrame),Math.floor(offsets.length/2));
    if (!count) return null;
    const start = Math.floor((offsets.length-count)/2);
    return bytes.slice(offsets[start],offsets[start+count]);
  }
  if (xingFrames > 0 && frames < xingFrames) frames = xingFrames;
  return { seconds: (frames * samplesPerFrame) / sampleRate, sampleRate, bytes: bytes.byteLength };
}

export function wavDuration(bytes) {
  bytes = toArrayBuffer(bytes);
  if (bytes.byteLength < 44) return null;
  const v = new DataView(bytes);
  if (v.getUint32(0) !== 0x52494646 || v.getUint32(8) !== 0x57415645) return null;
  let pos = 12;
  let rate = 0;
  let byteRate = 0;
  while (pos + 8 <= bytes.byteLength) {
    const id = v.getUint32(pos);
    const size = v.getUint32(pos + 4, true);
    if (id === 0x666d7420 && pos + 20 <= bytes.byteLength) {
      rate = v.getUint32(pos + 12, true);
      byteRate = v.getUint32(pos + 16, true);
    } else if (id === 0x64617461) {
      // A truncated or corrupt file claims more data than it carries: refuse
      // it instead of measuring the length from a header that lies.
      if (size > bytes.byteLength - (pos + 8)) return null;
      // The duration comes from the data chunk's own size, not the fmt chunk's.
      return rate && byteRate ? { seconds: size / byteRate, sampleRate: rate, bytes: bytes.byteLength } : null;
    }
    if (size === 0) break;
    pos += 8 + size + (size & 1);
  }
  return null;
}

// Returns { format, seconds, sampleRate, bytes } or null when undecodable.
export function decodedAudio(bytes, mime = "") {
  bytes = toArrayBuffer(bytes);
  const type = String(mime).toLowerCase();
  if (type.includes("wav") || (bytes.byteLength > 12 && new DataView(bytes).getUint32(0) === 0x52494646)) {
    const d = wavDuration(bytes);
    return d ? { format: "wav", ...d } : null;
  }
  // Non-MPEG containers must never reach the MP3 frame scanner: a byte-scan
  // over WebM/EBML, MP4/M4A or Ogg finds stray 0xFF-sync bytes and reports a
  // bogus tiny duration. Their magic bytes decide: not MP3 -> undecodable.
  const v = new DataView(bytes);
  const startsWith = (sig, at = 0) =>
    bytes.byteLength >= at + sig.length && sig.every((c, i) => v.getUint8(at + i) === c);
  // EBML (WebM/MKV): 1A 45 DF A3
  if (startsWith([0x1a, 0x45, 0xdf, 0xa3])) return null;
  // ISO-BMFF (MP4/M4A/MOV): "ftyp" at offset 4
  if (startsWith([0x66, 0x74, 0x79, 0x70], 4)) return null;
  // Ogg: "OggS"
  if (startsWith([0x4f, 0x67, 0x67, 0x53])) return null;
  const m = mp3Duration(bytes);
  return m ? { format: "mp3", ...m } : null;
}

// Checks a whole file the site received. Returns { ok: true, info } or
// { ok: false, error, message }.
export function validateAudio(bytes, { mime, label = "audio", minSeconds = 0.5, maxSeconds = null, expectSeconds = null, tolerance = 2, maxBytes = MAX_AUDIO_BYTES } = {}) {
  const size = bytes.byteLength;
  if (!size) return { ok: false, error: "empty_audio", message: `${label} is empty.` };
  if (size > maxBytes) return { ok: false, error: "audio_too_large", message: `${label} is larger than the ${Math.round(maxBytes / 1048576)} MB limit.` };
  const info = decodedAudio(bytes, mime);
  if (info) {
    if (info.seconds < minSeconds) return { ok: false, error: "audio_too_short", message: `${label} plays for under ${minSeconds} second.` };
    if (maxSeconds != null && info.seconds > maxSeconds + tolerance) {
      return { ok: false, error: "audio_too_long", message: `${label} plays for ${info.seconds.toFixed(1)} seconds, over the ${maxSeconds} second limit.` };
    }
    if (expectSeconds != null && Math.abs(info.seconds - expectSeconds) > tolerance) {
      return { ok: false, error: "audio_duration_mismatch", message: `${label} plays for ${info.seconds.toFixed(1)} seconds, not the ${expectSeconds} seconds requested.` };
    }
  } else {
    // The bytes are not a stream this check can decode (WebM/Opus, MP4/AAC,
    // M4A, OGG, a corrupt WAV, or random data). There is no measured duration
    // to vouch for, so the upload is refused instead of passed through as a
    // container of unknown length. Senders normalize to WAV/MP3 first.
    return { ok: false, error: "audio_undecodable", message: `${label} is not a playable audio file. Send WAV or MP3.` };
  }
  return { ok: true, info };
}

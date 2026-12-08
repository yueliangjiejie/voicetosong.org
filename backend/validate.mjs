// Worker-side checks on the audio the site receives: the size and the real
// decoded duration are measured from the bytes, never taken from what the
// sender claimed.

export const MAX_AUDIO_BYTES = 25 * 1024 * 1024;
export const MAX_BRIDGE_BYTES = 14_000_000;
const MAX_SCAN_BYTES = 4 * 1024 * 1024;

const BITRATES = [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320, 0];
const BITRATES2 = [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160, 0];
// One sample-rate table per MPEG version: MPEG1 (versionBits 3), MPEG2
// (2, half rates) and MPEG2.5 (0, quarter rates). A 22050 Hz MP3 is MPEG2;
// reading it against the MPEG1 table mis-indexes 44100 and mis-measures
// every frame (an 8 s take read as ~3.7 s), so the table follows the header.
const RATES_MPEG1 = [44100, 48000, 32000, 0];
const RATES_MPEG2 = [22050, 24000, 16000, 0];
const RATES_MPEG25 = [11025, 12000, 8000, 0];
const RATES_BY_VERSION = { 3: RATES_MPEG1, 2: RATES_MPEG2, 0: RATES_MPEG25 };

// Decodes the MP3 frame by frame and returns the played length in seconds, or
// null when the bytes are not a decodable MPEG audio stream.
function toArrayBuffer(b) {
  return ArrayBuffer.isView(b) ? b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) : b;
}

export function mp3Duration(bytes) {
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
    const rate = (RATES_BY_VERSION[versionBits] ?? RATES_MPEG1)[(h2 >> 2) & 0x03];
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
    frames += 1;
    pos += frameLen;
  }
  if (!sampleRate) return null;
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
  } else if (expectSeconds != null) {
    // The bytes are not a stream this check can decode, and a length was promised.
    return { ok: false, error: "audio_undecodable", message: `${label} is not a playable audio file.` };
  }
  return { ok: true, info: info ?? { format: "container", seconds: null, sampleRate: null, bytes: size } };
}

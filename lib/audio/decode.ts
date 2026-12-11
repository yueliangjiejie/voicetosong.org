// Reads the sample rate from an audio file's own header (WAV, MP3, M4A/AAC, OGG),
// so the export is written at the source rate instead of the browser default.
export const DEFAULT_SAMPLE_RATE = 48000;

export function sniffSampleRate(data: ArrayBuffer): number {
  const bytes = new Uint8Array(data.slice(0, 262144));
  const view = new DataView(bytes.buffer);
  const text = (at: number, length: number) => String.fromCharCode(...bytes.subarray(at, at + length));

  if (bytes.length > 44 && text(0, 4) === "RIFF" && text(8, 4) === "WAVE") {
    let at = 12;
    while (at + 8 <= bytes.length) {
      const id = text(at, 4), size = view.getUint32(at + 4, true);
      if (id === "fmt " && at + 16 <= bytes.length) return view.getUint32(at + 12, true) || DEFAULT_SAMPLE_RATE;
      at += 8 + size + (size % 2);
    }
    return DEFAULT_SAMPLE_RATE;
  }

  if (bytes.length > 48 && text(0, 4) === "OggS") {
    const codec = text(28, 9);
    if (codec.includes("OpusHead")) return 48000;
    if (codec.includes("vorbis") && bytes.length > 44) return view.getUint32(40, true) || DEFAULT_SAMPLE_RATE;
  }

  if (bytes.length > 12 && text(4, 4) === "ftyp") {
    const esds = indexOf(bytes, "esds", 0);
    if (esds < 0 || esds + 40 > bytes.length) return DEFAULT_SAMPLE_RATE;
    let at = esds + 8; // past the box size and type
    const skipDescriptorLength = () => { let n = 0; for (let i = 0; i < 4 && at < bytes.length; i++) { const b = bytes[at++]; n += b & 0x7f; if (!(b & 0x80)) break; } return n; };
    if (bytes[at] === 0x03) { at++; skipDescriptorLength(); at += 3; }
    if (bytes[at] === 0x04) {
      at++; skipDescriptorLength();
      if (at + 13 > bytes.length) return DEFAULT_SAMPLE_RATE;
      at += 13; // objectTypeIndication, streamType, bufferSize, max and average bitrate
      if (bytes[at] === 0x05) {
        at++; skipDescriptorLength();
        if (at + 2 > bytes.length) return DEFAULT_SAMPLE_RATE;
        let bits = (bytes[at] << 8) | bytes[at + 1];
        let objectType = bits >> 11;
        if (objectType === 31) { bits = (bytes[at + 1] << 16) | (bytes[at + 2] << 8) | bytes[at + 3]; }
        const shift = objectType === 31 ? 9 : 7;
        const index = (bits >> shift) & 0xf;
        const rates = [96000, 88200, 64000, 48000, 44100, 32000, 24000, 22050, 16000, 12000, 11025, 8000, 7350];
        return rates[index] ?? DEFAULT_SAMPLE_RATE;
      }
    }
    return DEFAULT_SAMPLE_RATE;
  }

  // MP3: the first valid frame header carries the sample rate index.
  const rates = [44100, 48000, 32000];
  for (let at = 0; at + 4 < bytes.length; at++) {
    if (bytes[at] !== 0xff || (bytes[at + 1] & 0xe0) !== 0xe0) continue;
    const version = (bytes[at + 1] >> 3) & 3, index = (bytes[at + 2] >> 2) & 3, layer = (bytes[at + 1] >> 1) & 3;
    if (version === 1 || index === 3 || layer === 0) continue;
    const rate = rates[index] ?? DEFAULT_SAMPLE_RATE;
    return version === 3 ? rate : version === 2 ? rate / 2 : rate / 4;
  }
  return DEFAULT_SAMPLE_RATE;
}

function indexOf(bytes: Uint8Array, needle: string, from: number): number {
  const first = needle.charCodeAt(0);
  for (let at = from; at + needle.length <= bytes.length; at++) {
    if (bytes[at] !== first) continue;
    if (needle === String.fromCharCode(...bytes.subarray(at, at + needle.length))) return at;
  }
  return -1;
}

// Decodes at the file's own sample rate when the browser allows that rate.
export async function decodeAudio(input: ArrayBuffer, fallbackRate = DEFAULT_SAMPLE_RATE): Promise<{ buffer: AudioBuffer; sampleRate: number }> {
  const sampleRate = sniffSampleRate(input);
  let context: AudioContext;
  try { context = new AudioContext({ sampleRate }); }
  catch { context = new AudioContext({ sampleRate: fallbackRate }); }
  try {
    const buffer = await context.decodeAudioData(input.slice(0));
    return { buffer, sampleRate: context.sampleRate };
  } finally { void context.close(); }
}

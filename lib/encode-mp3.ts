function floatToInt16(input: Float32Array): Int16Array {
  const out = new Int16Array(input.length);
  for (let i = 0; i < input.length; i += 1) {
    const v = Math.max(-1, Math.min(1, input[i]));
    out[i] = v < 0 ? v * 0x8000 : v * 0x7fff;
  }
  return out;
}

export async function encodeMp3(buffer: AudioBuffer, onPct: (pct: number) => void): Promise<Blob> {
  const { Mp3Encoder } = await import("@breezystack/lamejs");
  const left = floatToInt16(buffer.getChannelData(0));
  const right = buffer.numberOfChannels > 1 ? floatToInt16(buffer.getChannelData(1)) : left;
  const encoder = new Mp3Encoder(2, buffer.sampleRate, 128);
  const blockSize = 1152 * 20;
  const chunks: BlobPart[] = [];
  for (let i = 0; i < left.length; i += blockSize) {
    const part = encoder.encodeBuffer(
      left.subarray(i, i + blockSize),
      right.subarray(i, i + blockSize),
    );
    if (part.length > 0) chunks.push(new Uint8Array(part));
    onPct(62 + Math.min(26, Math.round((i / left.length) * 26)));
    if ((i / blockSize) % 4 === 0) await new Promise<void>(resolve => setTimeout(resolve, 0));
  }
  const rest = encoder.flush();
  if (rest.length > 0) chunks.push(new Uint8Array(rest));
  return new Blob(chunks, { type: "audio/mpeg" });
}

// --- voice upload profile ----------------------------------------------------

// One MP3 frame carries 1152 samples (MPEG-2/2.5 carry 576), so the final
// frame is padded with silence: a take's playing time may grow by up to one
// long frame. The voice profile validates that padding before a compressed
// file may stand in for the take.
const MP3_FRAME_SAMPLES = 1152;

// Mono speech ladders from the smallest moderate bitrate up: the first
// candidate that encodes and decodes back to the take's real length wins
// (the smallest upload that survives the check). A candidate that fails on
// this device is skipped; if every candidate fails, the caller keeps the WAV.
const VOICE_KBPS_STEPS = [64, 80, 96];

// A take whose loudest sample never leaves this noise floor carries nothing a
// lossy encoder could keep, so it is reported silent instead of compressed.
const SILENCE_FLOOR = 0.004;

export type VoiceMp3 = { blob: Blob; kbps: number; decodedSeconds: number };

function downmixMono(buffer: AudioBuffer): Float32Array {
  const out = new Float32Array(buffer.length);
  for (let c = 0; c < buffer.numberOfChannels; c += 1) {
    const data = buffer.getChannelData(c);
    for (let i = 0; i < out.length; i += 1) out[i] += data[i];
  }
  if (buffer.numberOfChannels > 1) {
    for (let i = 0; i < out.length; i += 1) out[i] /= buffer.numberOfChannels;
  }
  return out;
}

export function isSilent(buffer: AudioBuffer): boolean {
  for (let c = 0; c < buffer.numberOfChannels; c += 1) {
    const data = buffer.getChannelData(c);
    for (let i = 0; i < data.length; i += 1) {
      if (Math.abs(data[i]) > SILENCE_FLOOR) return false;
    }
  }
  return true;
}

async function decodedSeconds(blob: Blob): Promise<number> {
  const ctx = new OfflineAudioContext(1, 1, 44100);
  try {
    return (await ctx.decodeAudioData(await blob.arrayBuffer())).duration;
  } finally {
    void ctx.close();
  }
}

// Encode a take as a real mono MP3 (audio/mpeg bytes, .mp3 file, decoded
// length verified against the source within one frame of padding). Throws
// when no bitrate on this device produces a verifiable file: the caller then
// sends the original PCM16 WAV instead.
export async function encodeVoiceMp3(buffer: AudioBuffer): Promise<VoiceMp3> {
  const pcm = floatToInt16(downmixMono(buffer));
  const { Mp3Encoder } = await import("@breezystack/lamejs");
  const lengthTolerance = MP3_FRAME_SAMPLES / buffer.sampleRate + 0.01;
  let lastError: unknown = new Error("voice-encode-failed");
  for (const kbps of VOICE_KBPS_STEPS) {
    try {
      const encoder = new Mp3Encoder(1, buffer.sampleRate, kbps);
      const blockSize = 1152 * 20;
      const chunks: BlobPart[] = [];
      for (let i = 0; i < pcm.length; i += blockSize) {
        const part = encoder.encodeBuffer(pcm.subarray(i, i + blockSize));
        if (part.length > 0) chunks.push(new Uint8Array(part));
        await new Promise<void>(resolve => setTimeout(resolve, 0));
      }
      const rest = encoder.flush();
      if (rest.length > 0) chunks.push(new Uint8Array(rest));
      const blob = new Blob(chunks, { type: "audio/mpeg" });
      // The file must play as long as the take it replaces before it may be
      // uploaded in its place.
      const seconds = await decodedSeconds(blob);
      if (!Number.isFinite(seconds) || Math.abs(seconds - buffer.duration) > lengthTolerance) {
        throw new Error("voice-encode-length");
      }
      return { blob, kbps, decodedSeconds: seconds };
    } catch (error) {
      lastError = error;
    }
  }
  throw lastError;
}

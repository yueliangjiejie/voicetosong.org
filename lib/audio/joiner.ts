// Joins locally imported audio clips into one continuous recording and encodes
// it to MP3. Every step runs in the browser: files are read with
// Blob.arrayBuffer() and encoded by @breezystack/lamejs, so private recordings
// are never uploaded to a server.
import { decodeAudio } from "./decode";
import { encodeMp3 } from "../encode-mp3";

export interface JoinOptions {
  /** Output sample rate for the joined clip. Defaults to the first clip's rate. */
  sampleRate?: number;
  /** Receives 0–100 while files are decoded and clips are joined. */
  onProgress?: (percent: number) => void;
  /** Receives encoder progress while the MP3 is written. */
  onEncode?: (percent: number) => void;
  /** Cancels decoding and joining between clips. */
  signal?: AbortSignal;
}

function resampleChannel(data: Float32Array, sourceRate: number, targetRate: number): Float32Array {
  if (sourceRate === targetRate || data.length === 0) return data;
  const outLength = Math.max(1, Math.round((data.length * targetRate) / sourceRate));
  const out = new Float32Array(outLength);
  const step = data.length / outLength;
  for (let i = 0; i < outLength; i += 1) {
    const at = i * step;
    const left = Math.floor(at);
    const right = Math.min(left + 1, data.length - 1);
    out[i] = data[left] + (data[right] - data[left]) * (at - left);
  }
  return out;
}

function downmix(clip: AudioBuffer): Float32Array {
  const count = Math.max(1, clip.numberOfChannels);
  const mono = new Float32Array(clip.length);
  for (let c = 0; c < count; c += 1) {
    const data = clip.getChannelData(c);
    for (let i = 0; i < mono.length; i += 1) mono[i] += data[i] / count;
  }
  return mono;
}

// Brings one clip to the shared channel count and sample rate.
function alignClip(clip: AudioBuffer, channels: number, targetRate: number): Float32Array[] {
  let source: Float32Array[];
  if (clip.numberOfChannels > channels) {
    source = [downmix(clip)];
  } else {
    source = Array.from({ length: channels }, (_, c) => clip.getChannelData(Math.min(c, clip.numberOfChannels - 1)));
  }
  const resampled = source.map(data => resampleChannel(data, clip.sampleRate, targetRate));
  while (resampled.length < channels) resampled.push(resampled[resampled.length - 1]);
  return resampled;
}

// Buffers are only read here, so a plain object keeps non-browser runs (unit
// tests, Node scripts) working without a Web Audio context.
function createBuffer(channels: number, length: number, sampleRate: number): AudioBuffer {
  if (typeof AudioBuffer === "function") {
    try {
      return new AudioBuffer({ length, numberOfChannels: channels, sampleRate });
    } catch { /* Unusual sample rate: fall through to the plain object. */ }
  }
  const data: Float32Array[] = Array.from({ length: channels }, () => new Float32Array(length));
  return {
    length,
    duration: length / sampleRate,
    sampleRate,
    numberOfChannels: channels,
    getChannelData: (channel: number) => data[channel],
    copyFromChannel: () => {},
    copyToChannel: () => {},
  } as unknown as AudioBuffer;
}

export function joinBuffers(clips: AudioBuffer[], options: JoinOptions = {}): AudioBuffer {
  if (clips.length < 1) throw new Error("Add at least one audio clip to join.");
  clips.forEach((clip, index) => {
    if (!clip || !Number.isFinite(clip.sampleRate) || clip.sampleRate <= 0 || clip.length < 1 || clip.numberOfChannels < 1 || typeof clip.getChannelData !== "function") {
      throw new Error(`Clip ${index + 1} could not be read. Remove it and pick the file again.`);
    }
  });
  const targetRate = options.sampleRate ?? clips[0].sampleRate;
  if (!Number.isFinite(targetRate) || targetRate <= 0) throw new Error("Choose a valid output sample rate.");
  const channels = Math.min(2, Math.max(...clips.map(clip => clip.numberOfChannels)));
  const parts = clips.map((clip, index) => {
    const part = alignClip(clip, channels, targetRate);
    options.onProgress?.(Math.round(((index + 1) / clips.length) * 100));
    return part;
  });
  const total = parts.reduce((sum, part) => sum + part[0].length, 0);
  const offsets = new Array<number>(channels).fill(0);
  const joined = createBuffer(channels, total, targetRate);
  for (const part of parts) {
    for (let channel = 0; channel < channels; channel += 1) joined.getChannelData(channel).set(part[channel], offsets[channel]);
    for (let channel = 0; channel < channels; channel += 1) offsets[channel] += part[channel].length;
  }
  return joined;
}

// Decodes each local file in order (no upload) and joins the clips.
export async function joinFiles(files: Blob[], options: JoinOptions = {}): Promise<AudioBuffer> {
  if (files.length < 1) throw new Error("Add at least one audio file to join.");
  const decoded: AudioBuffer[] = [];
  for (let index = 0; index < files.length; index += 1) {
    options.signal?.throwIfAborted();
    let bytes: ArrayBuffer;
    try {
      bytes = await files[index].arrayBuffer();
    } catch (error) {
      throw new Error(`Clip ${index + 1} could not be read. Pick the file again.`, { cause: error });
    }
    try {
      decoded.push((await decodeAudio(bytes)).buffer);
    } catch (error) {
      throw new Error(`Clip ${index + 1} is not playable audio. Use WAV, MP3, M4A or OGG.`, { cause: error });
    }
    options.onProgress?.(Math.round(((index + 1) / files.length) * 100));
  }
  return joinBuffers(decoded, options);
}

// Encodes the joined PCM to MP3 entirely in the browser and returns the Blob.
export async function exportJoinedMp3(buffer: AudioBuffer, onPercent?: (percent: number) => void): Promise<Blob> {
  if (!buffer || buffer.length < 1) throw new Error("Join at least one clip before exporting.");
  return encodeMp3(buffer, percent => onPercent?.(percent));
}

export async function joinFilesToMp3(files: Blob[], options: JoinOptions = {}): Promise<Blob> {
  const buffer = await joinFiles(files, options);
  options.signal?.throwIfAborted();
  return exportJoinedMp3(buffer, options.onEncode);
}

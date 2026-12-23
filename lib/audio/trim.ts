/** Resolve a selection against actual decoded samples, not rounded file metadata. */
export function trimFrames(length: number, rate: number, start: number, end: number) {
  if (!Number.isInteger(length) || length < 1 || !(rate > 0) || ![start, end].every(Number.isFinite)) throw new Error("invalid-range");
  const first = Math.min(length, Math.max(0, Math.round(start * rate)));
  const last = Math.min(length, Math.max(0, Math.round(end * rate)));
  if (last <= first) throw new Error("invalid-range");
  return { first, last, length: last - first };
}
export function trimAudio(buffer: AudioBuffer, start: number, end: number): AudioBuffer {
  const range = trimFrames(buffer.length, buffer.sampleRate, start, end);
  const channels = Math.min(2, buffer.numberOfChannels);
  const output = new AudioBuffer({length:range.length, sampleRate:buffer.sampleRate, numberOfChannels:channels});
  for (let i=0;i<channels;i++) output.copyToChannel(buffer.getChannelData(i).slice(range.first, range.last), i);
  return output;
}

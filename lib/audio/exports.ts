export type ExportFormat = "mp3-128" | "mp3-320" | "wav";

export function encodeWav(channels: Float32Array[], sampleRate: number): Blob {
  const frames = channels[0].length;
  const bytes = new ArrayBuffer(44 + frames * channels.length * 2);
  const view = new DataView(bytes);
  const text = (offset: number, value: string) => { for (let i = 0; i < value.length; i++) view.setUint8(offset + i, value.charCodeAt(i)); };
  text(0, "RIFF"); view.setUint32(4, bytes.byteLength - 8, true); text(8, "WAVE"); text(12, "fmt ");
  view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, channels.length, true);
  view.setUint32(24, sampleRate, true); view.setUint32(28, sampleRate * channels.length * 2, true);
  view.setUint16(32, channels.length * 2, true); view.setUint16(34, 16, true); text(36, "data"); view.setUint32(40, bytes.byteLength - 44, true);
  for (let i = 0; i < frames; i++) for (let c = 0; c < channels.length; c++) {
    const value = Math.max(-1, Math.min(1, channels[c][i]));
    view.setInt16(44 + (i * channels.length + c) * 2, Math.round(value < 0 ? value * 32768 : value * 32767), true);
  }
  return new Blob([bytes], { type: "audio/wav" });
}

export function encodeAudio(buffer: AudioBuffer, format: ExportFormat, signal: AbortSignal, progress: (percent: number) => void): Promise<Blob> {
  signal.throwIfAborted();
  const channels = Array.from({ length: Math.min(2, buffer.numberOfChannels) }, (_, c) => buffer.getChannelData(c).slice());
  if (format === "wav") return Promise.resolve(encodeWav(channels, buffer.sampleRate));
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL("./export.worker.ts", import.meta.url), { type: "module" });
    const finish = () => { worker.terminate(); signal.removeEventListener("abort", abort); };
    const abort = () => { finish(); reject(new DOMException("Cancelled", "AbortError")); };
    signal.addEventListener("abort", abort, { once: true });
    worker.onerror = () => { finish(); reject(new Error("MP3 encoder could not start. Try WAV.")); };
    worker.onmessage = ({ data }) => {
      if (data.blob) { finish(); resolve(data.blob); }
      else if (data.error) { finish(); reject(new Error(data.error)); }
      else progress(data.progress);
    };
    worker.postMessage({ channels, sampleRate: buffer.sampleRate, bitrate: format === "mp3-320" ? 320 : 128 }, channels.map(c => c.buffer));
  });
}

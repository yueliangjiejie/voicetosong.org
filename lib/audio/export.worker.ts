import { Mp3Encoder } from "@breezystack/lamejs";

self.onmessage = ({ data }: MessageEvent<{ channels: Float32Array[]; sampleRate: number; bitrate: number }>) => {
  try {
    const { channels, sampleRate, bitrate } = data;
    const pcm = channels.map(channel => Int16Array.from(channel, value => {
      const v = Math.max(-1, Math.min(1, value));
      return Math.round(v < 0 ? v * 32768 : v * 32767);
    }));
    const encoder = new Mp3Encoder(pcm.length, sampleRate, bitrate);
    const chunks: Uint8Array[] = [];
    for (let i = 0; i < pcm[0].length; i += 1152 * 20) {
      const left = pcm[0].subarray(i, i + 1152 * 20);
      const bytes = pcm.length === 1 ? encoder.encodeBuffer(left) : encoder.encodeBuffer(left, pcm[1].subarray(i, i + 1152 * 20));
      if (bytes.length) chunks.push(new Uint8Array(bytes));
      self.postMessage({ progress: Math.min(99, Math.round((i + left.length) / pcm[0].length * 100)) });
    }
    const tail = encoder.flush();
    if (tail.length) chunks.push(new Uint8Array(tail));
    self.postMessage({ blob: new Blob(chunks as BlobPart[], { type: "audio/mpeg" }) });
  } catch { self.postMessage({ error: "MP3 encoding failed. Try WAV or a shorter file." }); }
};

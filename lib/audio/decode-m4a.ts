import { AudioBufferSink, BlobSource, Input, MP4 } from "mediabunny";

// Some WebKit builds play M4A in <audio> but reject it in decodeAudioData.
// Read the audio track locally and use WebCodecs only on that failure path.
export async function decodeM4a(file: Blob): Promise<AudioBuffer> {
  const input = new Input({ formats: [MP4], source: new BlobSource(file) });
  try {
    const track = await input.getPrimaryAudioTrack();
    if (!track) throw new Error("decode-failed");
    const sampleRate = await track.getSampleRate();
    const numberOfChannels = Math.min(2, await track.getNumberOfChannels());
    // AAC priming packets can start before zero and the last packet can be padded.
    const start = Math.max(0, await track.getFirstTimestamp());
    const length = Math.round((await track.computeDuration() - start) * sampleRate);
    if (!Number.isSafeInteger(length) || length <= 0) throw new Error("decode-failed");
    // Bound PCM allocation even for a small compressed file with a huge timeline.
    if (length * numberOfChannels * Float32Array.BYTES_PER_ELEMENT > 128 * 1024 * 1024) {
      throw new Error("decoded-too-large");
    }
    const output = new AudioBuffer({ length, sampleRate, numberOfChannels });
    let written = 0;
    for await (const { buffer, timestamp } of new AudioBufferSink(track).buffers()) {
      if (buffer.sampleRate !== sampleRate) throw new Error("decode-failed");
      const offset = Math.round((timestamp - start) * sampleRate);
      if (offset + buffer.length <= 0 || offset >= length) continue;
      for (let channel = 0; channel < numberOfChannels; channel++) {
        const frames = buffer.getChannelData(channel).subarray(Math.max(0, -offset), length - offset);
        output.copyToChannel(frames, channel, Math.max(0, offset));
      }
      written = offset + buffer.length;
    }
    if (written < length - 1) throw new Error("decode-failed");
    return output;
  } finally {
    input.dispose();
  }
}

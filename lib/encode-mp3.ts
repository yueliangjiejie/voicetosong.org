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

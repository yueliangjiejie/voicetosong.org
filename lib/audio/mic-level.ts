// Digital peak/RMS relative to full scale, not a calibrated sound-pressure meter.
export function micLevel(samples: Float32Array) {
  let power = 0, peak = 0;
  for (const sample of samples) {
    const magnitude = Math.abs(sample);
    peak = Math.max(peak, magnitude);
    power += sample * sample;
  }
  const db = (value: number) => Math.max(-96, 20 * Math.log10(value || 1e-8));
  return { peak: db(peak), rms: db(Math.sqrt(power / Math.max(1, samples.length))), clipping: peak >= 0.98 };
}

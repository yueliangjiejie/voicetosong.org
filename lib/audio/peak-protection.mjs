// Identical soft saturation in live and offline graphs. It cannot repair clipped source audio.
export function protectedSample(value) {
  const level = Math.abs(value);
  return level <= 0.8 ? value : Math.sign(value) * (0.8 + 0.2 * Math.tanh((level - 0.8) / 0.2));
}
export function peakProtection(context) {
  const node = context.createWaveShaper();
  const curve = new Float32Array(4097);
  for (let i = 0; i < curve.length; i++) curve[i] = protectedSample(i / (curve.length - 1) * 2 - 1);
  node.curve = curve;
  // No oversampling: resampling could reintroduce inter-sample overshoot.
  node.oversample = 'none';
  return node;
}

// Extract one fundamental per 40 ms of solo voice. Average down to ~8 kHz
// for the lag search, then render at the recording's original sample rate.
export type Lead = "speech" | "humming" | "instrument";
const hz = (note: number) => 440 * 2 ** ((note - 69) / 12);

function pitch(frame: Float32Array, rate: number) {
  const max = Math.ceil(rate / 74);
  const scores = new Float32Array(max + 1);
  for (let lag = Math.floor(rate / 620); lag <= max; lag++) {
    let dot = 0, energy = 0;
    for (let i = lag; i < frame.length; i++) {
      const a = frame[i], b = frame[i - lag];
      dot += a * b;
      energy += a * a + b * b;
    }
    if (energy > 0.003) scores[lag] = 2 * dot / energy;
  }
  const threshold = Math.max(0.64, Math.max(...scores) * 0.93);
  for (let i = 1; i < max; i++) {
    const a = scores[i-1], b = scores[i], c = scores[i+1];
    if (b >= threshold && b > a && b >= c) {
      const period = i + 0.5 * (a - c) / (a - 2 * b + c);
      return 69 + 12 * Math.log2(rate / period / 440);
    }
  }
  return 0;
}

export function melody(samples: Float32Array, rate: number, lead: Lead) {
  const stride = Math.max(1, Math.round(rate / 8000));
  const hop = Math.round(rate * 0.04);
  const frame = new Float32Array(Math.floor(hop / stride));
  const notes: number[] = [];
  for (let start = 0; start < samples.length; start += hop) {
    for (let i = 0; i < frame.length; i++) {
      let sum = 0;
      for (let j = 0; j < stride; j++) sum += samples[start + i * stride + j] || 0;
      frame[i] = sum / stride;
    }
    notes.push(pitch(frame, rate / stride));
  }
  if (notes.filter(Boolean).length < 4) return null;
  const result = new Float32Array(samples.length);
  if (lead === "speech") {
    // Pitch-synchronous overlap-add. Reuse successive periods at new
    // spacings, leaving unvoiced consonants and the original timing intact.
    const weights = new Float32Array(samples.length);
    const scale = [0, 2, 4, 7, 9];
    let target = 0, previous = 0, anchor = 0;
    for (let t = 0; t < samples.length;) {
      const n = notes[Math.floor(t / hop)];
      if (!n) { t += hop; previous = 0; continue; }
      if (!previous || Math.abs(n - previous) > 2) {
        anchor = t;
        target = Array.from({length: 7}, (_, i) => Math.round(n) + i - 3)
          .filter(v => scale.includes(v % 12)).sort((a,b) => Math.abs(a-n) - Math.abs(b-n))[0];
      }
      const period = rate / hz(n);
      anchor += Math.round((t - anchor) / period) * period;
      for (let j = -Math.floor(period); j <= period; j++) {
        const out = Math.round(t) + j, src = Math.round(anchor) + j;
        if (out < 0 || out >= samples.length || src < 0 || src >= samples.length) continue;
        const w = 0.5 + 0.5 * Math.cos(Math.PI * j / period);
        result[out] += samples[src] * w;
        weights[out] += w;
      }
      previous = n;
      t += rate / hz(target);
    }
    for (let i = 0; i < result.length; i++) {
      const wet = Math.min(1, weights[i]);
      result[i] = result[i] / Math.max(1, weights[i]) + (1 - wet) * samples[i];
    }
  } else {
    // Reject isolated pitch jumps and join repeated frames into notes.
    const keys = notes.map((n, i) => Math.round([notes[i-1] ?? n, n, notes[i+1] ?? n].sort((a,b) => a-b)[1]));
    for (let first = 0, end; first < keys.length; first = end) {
      end = first + 1;
      while (end < keys.length && keys[first] === keys[end]) end++;
      if (!keys[first]) continue;
      const length = Math.min(samples.length - first * hop, (end - first) * hop);
      const frequency = hz(keys[first]) * (lead === "humming" ? 2 : 1);
      for (let i = 0; i < length; i++) {
        const time = i / rate, phase = 2 * Math.PI * frequency * time;
        const envelope = Math.min(1, time / 0.012, (length - i) / rate / 0.03) * Math.exp(-1.5 * time);
        result[first * hop + i] = envelope * (Math.sin(phase) + 0.24 * Math.sin(2 * phase) + 0.1 * Math.sin(3 * phase));
      }
    }
    let peak = 0;
    for (const x of samples) peak = Math.max(peak, Math.abs(x));
    for (let i = 0; i < result.length; i++) {
      result[i] = lead === "humming" ? samples[i] * 0.76 + result[i] * 0.18 * peak : result[i] * 0.45;
    }
  }
  return result;
}

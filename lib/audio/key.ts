export const notes = ["C", "C♯ / D♭", "D", "D♯ / E♭", "E", "F", "F♯ / G♭", "G", "G♯ / A♭", "A", "A♯ / B♭", "B"];

// Sample across the recording, using Goertzel filters at concert pitch.
// Fold octaves into twelve pitch classes and compare tonic, triad and scale fit.
export function estimateKey(samples: Float32Array, rate: number) {
  const chroma = Array(12).fill(0) as number[];
  const stride = Math.max(1, Math.round(rate / 8000));
  const frame = new Float32Array(Math.round(0.36 * rate / stride));
  const count = Math.min(80, Math.floor(samples.length / (frame.length * stride)));
  const bins = Array.from({length:48}, (_, i) => 2 * Math.cos(2 * Math.PI * 440 * 2 ** ((i - 33) / 12) * stride / rate));
  for (let block = 0; block < count; block++) {
    const start = Math.floor((samples.length - frame.length * stride) * (block + 0.5) / count);
    for (let i = 0; i < frame.length; i++) {
      let sum = 0;
      for (let j = 0; j < stride; j++) sum += samples[start + i * stride + j];
      frame[i] = sum / stride * (1 - Math.cos(2 * Math.PI * i / frame.length));
    }
    bins.forEach((coef, index) => {
      let a = 0, b = 0;
      for (let i = 0; i < frame.length; i++) {
        const next = frame[i] + coef * a - b;
        b = a;
        a = next;
      }
      chroma[index % 12] += Math.sqrt(Math.max(0, a*a + b*b - coef*a*b));
    });
  }
  const peak = Math.max(...chroma);
  if (peak < 0.1 || chroma.filter(x => x > peak * 0.12).length < 3) return null;
  const total = chroma.reduce((sum, x) => sum+x, 0);
  const scores = notes.flatMap((note, root) => ["major","minor"].map(mode => {
    const scale = mode === "major" ? [0,2,4,5,7,9,11] : [0,2,3,5,7,8,10];
    const fit = scale.reduce((sum, step, i) => sum + chroma[(root + step) % 12] * [3,1,2,1,2,1,1][i], 0);
    return {root, label:note+" "+mode, score:fit/total};
  })).sort((a,b) => b.score-a.score);
  if (scores[0].score < 1.1) return null;
  return {root:scores[0].root, key:scores[0].label, alternative:scores[1].label, close:scores[0].score - scores[1].score < 0.12};
}

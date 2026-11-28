// 基频检测（归一化自相关法）与音高换算
var F_MIN_HZ = 55; // 低于此频率视为无效（C2 约 65Hz，留余量）
var F_MAX_HZ = 1300; // 高于此频率视为无效（C6 约 1047Hz，留余量）
var RMS_THRESHOLD = 90; // 16bit 采样 RMS 门限，低于视为无声或噪声
var PERIODICITY_RATIO = 0.45; // 自相关峰值需达到平均能量的比例才算浊音

// samples: Int16Array，sampleRate: 采样率；返回基频 Hz，未检测到浊音返回 null
function detectPitch(samples, sampleRate) {
  var n = samples.length;
  if (n < 64) return null;

  // 去直流并计算能量
  var mean = 0;
  var i;
  for (i = 0; i < n; i++) mean += samples[i];
  mean /= n;
  var x = new Float64Array(n);
  var energy = 0;
  for (i = 0; i < n; i++) {
    var v = samples[i] - mean;
    x[i] = v;
    energy += v * v;
  }
  var meanSquare = energy / n;
  if (meanSquare < RMS_THRESHOLD * RMS_THRESHOLD) return null;

  var minLag = Math.max(2, Math.floor(sampleRate / F_MAX_HZ));
  var maxLag = Math.min(n - 2, Math.ceil(sampleRate / F_MIN_HZ));
  var lagCount = maxLag - minLag + 1;
  if (lagCount < 2) return null;
  var scores = new Float64Array(lagCount);
  for (var lag = minLag; lag <= maxLag; lag++) {
    var sum = 0;
    for (i = 0; i + lag < n; i++) sum += x[i] * x[i + lag];
    scores[lag - minLag] = sum / (n - lag);
  }
  var threshold = PERIODICITY_RATIO * meanSquare;

  // 取第一个高于门限的局部极大值作为基频周期，避免在高次倍周期处误判
  var peakIdx = -1;
  for (var idx = 1; idx < lagCount - 1; idx++) {
    if (scores[idx] >= scores[idx - 1] && scores[idx] > scores[idx + 1] && scores[idx] > threshold) {
      peakIdx = idx;
      break;
    }
  }
  if (peakIdx < 0) {
    // 兑底：搜索范围内全局最大且高于门限
    var bestScore = -1;
    for (var j = 0; j < lagCount; j++) {
      if (scores[j] > bestScore) {
        bestScore = scores[j];
        peakIdx = j;
      }
    }
    if (peakIdx < 0 || bestScore <= threshold) return null;
  }

  // 抛物线插值细化峰值位置
  var refinedLag = peakIdx + minLag;
  if (peakIdx > 0 && peakIdx < lagCount - 1) {
    var a = scores[peakIdx - 1];
    var b = scores[peakIdx];
    var c = scores[peakIdx + 1];
    var denom = a - 2 * b + c;
    if (denom !== 0) {
      var shift = 0.5 * (a - c) / denom;
      if (shift > -0.5 && shift < 0.5) refinedLag = peakIdx + minLag + shift;
    }
  }
  var freq = sampleRate / refinedLag;
  if (freq < F_MIN_HZ || freq > F_MAX_HZ) return null;
  return freq;
}

function freqToMidiFloat(freq) {
  return 69 + 12 * Math.log(freq / 440) / Math.LN2;
}

module.exports = {
  detectPitch: detectPitch,
  freqToMidiFloat: freqToMidiFloat
};

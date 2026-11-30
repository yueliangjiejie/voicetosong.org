// 清唱效果处理：变速（sped up / slowed）+ 混响（Schroeder），输出 16bit PCM WAV
var SAMPLE_RATE = 16000;

// 线性插值重采样：factor > 1 加速（更短、音高上扬），factor < 1 放慢（更长、音高下沉）
function resample(input, factor) {
  var outLen = Math.max(1, Math.floor(input.length / factor));
  var out = new Float32Array(outLen);
  for (var i = 0; i < outLen; i++) {
    var pos = i * factor;
    var i0 = Math.floor(pos);
    var frac = pos - i0;
    var s0 = input[i0];
    var s1 = i0 + 1 < input.length ? input[i0 + 1] : s0;
    out[i] = s0 + frac * (s1 - s0);
  }
  return out;
}

function allpass(x, delay, g) {
  var buf = new Float32Array(delay);
  var out = new Float32Array(x.length);
  var idx = 0;
  for (var i = 0; i < x.length; i++) {
    var bufOut = buf[idx];
    var y = -g * x[i] + bufOut;
    buf[idx] = x[i] + g * y;
    out[i] = y;
    idx = (idx + 1) % delay;
  }
  return out;
}

// Schroeder 混响：4 个阻尼梳状滤波器 + 2 个全通滤波器，按 (1-feedback) 归一化湿声电平
function reverb(x) {
  var combDelays = [565, 587, 541, 516];
  var feedback = 0.78;
  var damp = 0.35;
  var n = x.length;
  var mix = new Float32Array(n);
  for (var c = 0; c < combDelays.length; c++) {
    var D = combDelays[c];
    var buf = new Float32Array(D);
    var idx = 0;
    var d = 0;
    for (var i = 0; i < n; i++) {
      var input = x[i] + feedback * d;
      var out = buf[idx];
      d = out + damp * (d - out);
      buf[idx] = input;
      mix[i] += out;
      idx = (idx + 1) % D;
    }
  }
  var norm = (1 - feedback) / combDelays.length;
  for (var j = 0; j < n; j++) mix[j] *= norm;
  mix = allpass(mix, 20, 0.5);
  mix = allpass(mix, 27, 0.5);
  return mix;
}

// samples: Int16Array 原始录音；factor: 变速倍率；withReverb: 是否叠加混响
function applyEffect(samples, factor, withReverb) {
  var dry = resample(samples, factor);
  var out = new Float32Array(dry.length);
  if (withReverb) {
    var wet = reverb(dry);
    for (var i = 0; i < dry.length; i++) {
      out[i] = dry[i] * 0.85 + wet[i] * 0.55;
    }
  } else {
    out.set(dry);
  }
  var peak = 0;
  for (var k = 0; k < out.length; k++) {
    var a = Math.abs(out[k]);
    if (a > peak) peak = a;
  }
  if (peak > 32000) {
    var scale = 32000 / peak;
    for (var m = 0; m < out.length; m++) out[m] *= scale;
  }
  var int16 = new Int16Array(out.length);
  for (var p = 0; p < out.length; p++) {
    var v = Math.round(out[p]);
    int16[p] = v > 32767 ? 32767 : (v < -32768 ? -32768 : v);
  }
  return int16;
}

// 解析 WAV 文件（RIFF），返回 { sampleRate, samples: Int16Array（单声道） }
function parseWav(arrayBuffer) {
  var view = new DataView(arrayBuffer);
  var byteLength = arrayBuffer.byteLength;
  if (byteLength < 12) throw new Error('wav: file too short');
  function readStr(off, len) {
    var s = '';
    for (var i = 0; i < len; i++) s += String.fromCharCode(view.getUint8(off + i));
    return s;
  }
  if (readStr(0, 4) !== 'RIFF' || readStr(8, 4) !== 'WAVE') {
    throw new Error('wav: bad magic');
  }
  var fmt = null;
  var offset = 12;
  while (offset + 8 <= byteLength) {
    var id = readStr(offset, 4);
    var size = view.getUint32(offset + 4, true);
    if (id === 'fmt ' && offset + 8 + size <= byteLength) {
      fmt = {
        audioFormat: view.getUint16(offset + 8, true),
        numChannels: view.getUint16(offset + 10, true) || 1,
        sampleRate: view.getUint32(offset + 12, true),
        bitsPerSample: view.getUint16(offset + 22, true) || 16
      };
    } else if (id === 'data' && fmt) {
      var dataStart = offset + 8;
      var dataLen = Math.min(size, byteLength - dataStart);
      return {
        sampleRate: fmt.sampleRate,
        samples: extractPcm(view, dataStart, dataLen, fmt)
      };
    }
    offset += 8 + size + (size % 2);
  }
  throw new Error('wav: no data chunk');
}

// 从 data 块提取 PCM 样本：支持 16bit / 8bit / 32bit float，多声道取均值混为单声道
function extractPcm(view, dataStart, dataLen, fmt) {
  var ch = fmt.numChannels;
  var bits = fmt.bitsPerSample;
  var bytesPerSample = bits / 8;
  var frames = Math.floor(dataLen / (ch * bytesPerSample));
  var out = new Int16Array(frames);
  for (var i = 0; i < frames; i++) {
    var sum = 0;
    for (var c = 0; c < ch; c++) {
      var pos = dataStart + (i * ch + c) * bytesPerSample;
      var v;
      if (bits === 16) {
        v = view.getInt16(pos, true);
      } else if (bits === 8) {
        v = (view.getUint8(pos) - 128) * 256;
      } else if (bits === 32 && fmt.audioFormat === 3) {
        v = view.getFloat32(pos, true) * 32768;
      } else {
        v = 0;
      }
      sum += v;
    }
    var m = sum / ch;
    out[i] = m > 32767 ? 32767 : (m < -32768 ? -32768 : Math.round(m));
  }
  return out;
}

// 线性插值重采样到目标采样率（用于把非 16kHz 录音统一为 16kHz 处理）
function resampleToRate(input, fromRate, toRate) {
  if (!(fromRate > 0) || fromRate === toRate) return input;
  var ratio = toRate / fromRate;
  var outLen = Math.max(1, Math.floor(input.length * ratio));
  var out = new Int16Array(outLen);
  for (var i = 0; i < outLen; i++) {
    var pos = i / ratio;
    var i0 = Math.floor(pos);
    var frac = pos - i0;
    var s0 = input[i0];
    var s1 = i0 + 1 < input.length ? input[i0 + 1] : s0;
    var v = s0 + frac * (s1 - s0);
    out[i] = v > 32767 ? 32767 : (v < -32768 ? -32768 : Math.round(v));
  }
  return out;
}

// 编码为单声道 16bit WAV（16kHz）
function encodeWav(int16, sampleRate) {
  var dataBytes = int16.length * 2;
  var buf = new ArrayBuffer(44 + dataBytes);
  var view = new DataView(buf);
  function writeStr(offset, str) {
    for (var i = 0; i < str.length; i++) view.setUint8(offset + i, str.charCodeAt(i));
  }
  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + dataBytes, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, dataBytes, true);
  var samples = new Int16Array(buf, 44);
  samples.set(int16);
  return buf;
}

module.exports = {
  SAMPLE_RATE: SAMPLE_RATE,
  parseWav: parseWav,
  resampleToRate: resampleToRate,
  applyEffect: applyEffect,
  encodeWav: encodeWav
};

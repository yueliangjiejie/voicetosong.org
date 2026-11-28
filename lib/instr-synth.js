// 虚拟乐器音色合成引擎：端内 WebAudio 程序化合成，按乐器类型渲染 PCM 并缓存播放。
var TAU = Math.PI * 2;
var DEFAULT_SAMPLE_RATE = 44100;
var MIN_SR = 8000;
var MAX_SR = 96000;
var MAX_CACHE_ENTRIES = 48;
var MAX_CACHE_SAMPLES = 48000 * 60;

var ctx = null;
var masterGain = null;
var isUnlocked = false;
var unlockPromise = null;
var bufferCache = new Map();
var cachedSamples = 0;

function midiToHz(midi) {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

function getContext() {
  if (ctx) return ctx;
  if (typeof wx === 'undefined' || typeof wx.createWebAudioContext !== 'function') return null;
  try {
    var created = wx.createWebAudioContext();
    if (!created || typeof created.createBuffer !== 'function' || typeof created.createBufferSource !== 'function') {
      return null;
    }
    var gainNode = typeof created.createGain === 'function' ? created.createGain() : null;
    if (!gainNode || !gainNode.gain || typeof gainNode.connect !== 'function') {
      try { created.close(); } catch (e) {}
      return null;
    }
    gainNode.gain.value = 1;
    gainNode.connect(created.destination);
    ctx = created;
    masterGain = gainNode;
    isUnlocked = created.state === 'running';
    try {
      created.onstatechange = function () { isUnlocked = created.state === 'running'; };
    } catch (e) {}
    return ctx;
  } catch (e) {
    ctx = null;
    masterGain = null;
    return null;
  }
}

function unlock() {
  var audioCtx = getContext();
  if (!audioCtx) return Promise.resolve({ ok: false, status: 'unavailable' });
  if (audioCtx.state === 'closed') return Promise.resolve({ ok: false, status: 'unavailable' });
  if (audioCtx.state === 'running') {
    isUnlocked = true;
    return Promise.resolve({ ok: true });
  }
  if (unlockPromise) return unlockPromise;
  if (typeof audioCtx.resume !== 'function') {
    return Promise.resolve({ ok: false, status: 'suspended' });
  }
  var resumeCall;
  try {
    // 在点击手势帧内同步调用 resume()，满足 iOS/微信 WebAudio 策略
    resumeCall = audioCtx.resume();
  } catch (e) {
    return Promise.resolve({ ok: false, status: 'failed' });
  }
  var p = Promise.resolve(resumeCall)
    .then(function () {
      unlockPromise = null;
      if (audioCtx.state === 'running') {
        isUnlocked = true;
        return { ok: true };
      }
      return { ok: false, status: 'suspended' };
    })
    .catch(function () {
      unlockPromise = null;
      return { ok: false, status: 'failed' };
    });
  unlockPromise = p;
  return p;
}

function softLimit(out) {
  for (var i = 0; i < out.length; i++) {
    var v = Math.tanh(out[i] * 1.1);
    out[i] = v > 1 ? 1 : (v < -1 ? -1 : v);
  }
  return out;
}

// ---------- 旋律乐器音色 ----------

// 木琴：基音 + 约 4 倍频泛音的短衰减敲击体
function renderMarimba(freq, sr) {
  var dur = 0.9;
  var n = Math.round(dur * sr);
  var out = new Float32Array(n);
  var parts = [[1, 1, 5.2], [3.98, 0.3, 7.5], [10.1, 0.07, 10]];
  var phase = [0, 0, 0];
  for (var i = 0; i < n; i++) {
    var t = i / sr;
    var attack = t < 0.003 ? t / 0.003 : 1;
    var s = 0;
    for (var p = 0; p < 3; p++) {
      phase[p] += TAU * freq * parts[p][0] / sr;
      s += parts[p][1] * Math.sin(phase[p]) * Math.exp(-t * parts[p][2]);
    }
    out[i] = s * attack * 0.55;
  }
  return softLimit(out);
}

// 卡林巴：柔和基音 + 轻微金属泛音，衰减比木琴慢
function renderKalimba(freq, sr) {
  var dur = 1.4;
  var n = Math.round(dur * sr);
  var out = new Float32Array(n);
  var parts = [[1, 1, 3], [2.01, 0.35, 3.8], [3.02, 0.14, 4.8], [5.4, 0.05, 6]];
  var phase = [0, 0, 0, 0];
  for (var i = 0; i < n; i++) {
    var t = i / sr;
    var attack = t < 0.003 ? t / 0.003 : 1;
    var s = 0;
    for (var p = 0; p < 4; p++) {
      phase[p] += TAU * freq * parts[p][0] / sr;
      s += parts[p][1] * Math.sin(phase[p]) * Math.exp(-t * parts[p][2]);
    }
    out[i] = s * attack * 0.5;
  }
  return softLimit(out);
}

// 吉他：拨弦谐波叠加（含轻微失谐与拨弦瞬态），衰减慢、余音长
function renderGuitar(freq, sr) {
  var dur = 2.4;
  var n = Math.round(dur * sr);
  var out = new Float32Array(n);
  var H = 7;
  var phase = new Array(H);
  var phaseD = new Array(H);
  for (var h = 0; h < H; h++) { phase[h] = 0; phaseD[h] = 0; }
  for (var i = 0; i < n; i++) {
    var t = i / sr;
    var attack = t < 0.005 ? t / 0.005 : 1;
    var s = 0;
    for (var k = 0; k < H; k++) {
      var hn = k + 1;
      var ratio = hn * (1 + 0.0012 * hn * hn);
      var amp = Math.pow(hn, -1.35);
      var dec = Math.exp(-t * (1.5 + hn * 0.14));
      phase[k] += TAU * freq * ratio / sr;
      phaseD[k] += TAU * freq * ratio * 1.003 / sr;
      s += amp * (Math.sin(phase[k]) + 0.5 * Math.sin(phaseD[k])) * dec;
    }
    if (t < 0.012) s += (Math.random() * 2 - 1) * 0.25 * (1 - t / 0.012);
    out[i] = s * attack * 0.28;
  }
  return softLimit(out);
}

// 尤克里里：更亮的拨弦，衰减更快
function renderUkulele(freq, sr) {
  var dur = 1.5;
  var n = Math.round(dur * sr);
  var out = new Float32Array(n);
  var H = 6;
  var phase = new Array(H);
  for (var h = 0; h < H; h++) phase[h] = 0;
  for (var i = 0; i < n; i++) {
    var t = i / sr;
    var attack = t < 0.004 ? t / 0.004 : 1;
    var s = 0;
    for (var k = 0; k < H; k++) {
      var hn = k + 1;
      phase[k] += TAU * freq * hn / sr;
      s += Math.pow(hn, -1.1) * Math.sin(phase[k]) * Math.exp(-t * (2.6 + hn * 0.2));
    }
    if (t < 0.01) s += (Math.random() * 2 - 1) * 0.2 * (1 - t / 0.01);
    out[i] = s * attack * 0.32;
  }
  return softLimit(out);
}

// 小提琴：锯齿波谐波 + 颤音的拉弦长音
function renderViolin(freq, sr) {
  var dur = 1.8;
  var n = Math.round(dur * sr);
  var out = new Float32Array(n);
  var H = 12;
  var phase = new Array(H);
  for (var h = 0; h < H; h++) phase[h] = 0;
  var releaseStart = dur - 0.3;
  for (var i = 0; i < n; i++) {
    var t = i / sr;
    var env;
    if (t < 0.09) env = t / 0.09;
    else if (t > releaseStart) env = Math.max(0, 1 - (t - releaseStart) / 0.3);
    else env = 1;
    var f = freq * (1 + 0.004 * Math.sin(TAU * 5.5 * t));
    var s = 0;
    for (var k = 0; k < H; k++) {
      phase[k] += TAU * f * (k + 1) / sr;
      s += Math.sin(phase[k]) / (k + 1);
    }
    out[i] = s * env * 0.22;
  }
  return softLimit(out);
}

// 手风琴：双振荡器微失谐的簧片长音 + 轻微颤音
function renderAccordion(freq, sr) {
  var dur = 1.6;
  var n = Math.round(dur * sr);
  var out = new Float32Array(n);
  var odds = [1, 3, 5, 7, 9];
  var phaseA = [0, 0, 0, 0, 0];
  var phaseB = [0, 0, 0, 0, 0];
  var releaseStart = dur - 0.25;
  for (var i = 0; i < n; i++) {
    var t = i / sr;
    var env;
    if (t < 0.02) env = t / 0.02;
    else if (t > releaseStart) env = Math.max(0, 1 - (t - releaseStart) / 0.25);
    else env = 1;
    var tremolo = 1 + 0.08 * Math.sin(TAU * 6 * t);
    var s = 0;
    for (var k = 0; k < 5; k++) {
      var h = odds[k];
      phaseA[k] += TAU * freq * h * 0.997 / sr;
      phaseB[k] += TAU * freq * h * 1.003 / sr;
      s += (Math.sin(phaseA[k]) + Math.sin(phaseB[k])) / h;
    }
    out[i] = s * env * tremolo * 0.16;
  }
  return softLimit(out);
}

function renderPitch(instrument, freq, sr) {
  switch (instrument) {
    case 'marimba': return renderMarimba(freq, sr);
    case 'kalimba': return renderKalimba(freq, sr);
    case 'guitar': return renderGuitar(freq, sr);
    case 'ukulele': return renderUkulele(freq, sr);
    case 'violin': return renderViolin(freq, sr);
    case 'accordion': return renderAccordion(freq, sr);
    default: return renderMarimba(freq, sr);
  }
}

// ---------- 鼓组音色 ----------

function renderKick(sr) {
  var dur = 0.5;
  var n = Math.round(dur * sr);
  var out = new Float32Array(n);
  var phase = 0;
  for (var i = 0; i < n; i++) {
    var t = i / sr;
    var f = 46 + 105 * Math.exp(-t * 26);
    phase += TAU * f / sr;
    var env = (t < 0.002 ? t / 0.002 : 1) * Math.exp(-t * 6.2);
    var click = t < 0.01 ? (Math.random() * 2 - 1) * 0.4 * (1 - t / 0.01) : 0;
    out[i] = (Math.sin(phase) * env + click) * 0.9;
  }
  return softLimit(out);
}

function renderSnare(sr) {
  var dur = 0.35;
  var n = Math.round(dur * sr);
  var out = new Float32Array(n);
  var prev = 0;
  for (var i = 0; i < n; i++) {
    var t = i / sr;
    var white = Math.random() * 2 - 1;
    var hp = white - prev * 0.85;
    prev = white;
    var tone = Math.sin(TAU * 190 * t) * Math.exp(-t * 16) * 0.5;
    var noise = hp * Math.exp(-t * 12) * 0.8;
    out[i] = (tone + noise) * 0.8;
  }
  return softLimit(out);
}

function renderHihat(sr) {
  var dur = 0.12;
  var n = Math.round(dur * sr);
  var out = new Float32Array(n);
  var prev = 0;
  for (var i = 0; i < n; i++) {
    var t = i / sr;
    var white = Math.random() * 2 - 1;
    var hp = white - prev * 0.85;
    prev = white;
    out[i] = hp * Math.exp(-t * 48) * 0.55;
  }
  return softLimit(out);
}

function renderTom(base, sr) {
  var dur = 0.5;
  var n = Math.round(dur * sr);
  var out = new Float32Array(n);
  var phase = 0;
  for (var i = 0; i < n; i++) {
    var t = i / sr;
    var f = base * 0.55 + base * 0.5 * Math.exp(-t * 7);
    phase += TAU * f / sr;
    var env = (t < 0.002 ? t / 0.002 : 1) * Math.exp(-t * 7);
    out[i] = Math.sin(phase) * env * 0.85;
  }
  return softLimit(out);
}

function renderCrash(sr) {
  var dur = 1.6;
  var n = Math.round(dur * sr);
  var out = new Float32Array(n);
  var prev = 0;
  for (var i = 0; i < n; i++) {
    var t = i / sr;
    var white = Math.random() * 2 - 1;
    var hp = white - prev * 0.8;
    prev = white;
    var metal = (Math.sin(TAU * 5230 * t) + Math.sin(TAU * 7100 * t)) * Math.exp(-t * 4) * 0.03;
    out[i] = hp * Math.exp(-t * 2.4) * 0.4 + metal;
  }
  return softLimit(out);
}

function renderRide(sr) {
  var dur = 1.0;
  var n = Math.round(dur * sr);
  var out = new Float32Array(n);
  var prev = 0;
  for (var i = 0; i < n; i++) {
    var t = i / sr;
    var white = Math.random() * 2 - 1;
    var hp = white - prev * 0.85;
    prev = white;
    var ping = Math.sin(TAU * 520 * t) * Math.exp(-t * 7) * 0.3;
    out[i] = hp * Math.exp(-t * 5) * 0.35 + ping;
  }
  return softLimit(out);
}

function renderDrum(pad, sr) {
  switch (pad) {
    case 'kick': return renderKick(sr);
    case 'snare': return renderSnare(sr);
    case 'hihat': return renderHihat(sr);
    case 'crash': return renderCrash(sr);
    case 'tomHigh': return renderTom(240, sr);
    case 'tomMid': return renderTom(170, sr);
    case 'tomLow': return renderTom(110, sr);
    case 'ride': return renderRide(sr);
    default: return renderHihat(sr);
  }
}

function renderSpec(spec, sr) {
  if (spec.type === 'drum') return renderDrum(spec.pad, sr);
  return renderPitch(spec.instrument, midiToHz(spec.midi), sr);
}

function getBuffer(audioCtx, spec, sr) {
  var key = sr + ':' + JSON.stringify(spec);
  var hit = bufferCache.get(key);
  if (hit) return hit;
  var pcm = renderSpec(spec, sr);
  var buffer = audioCtx.createBuffer(1, pcm.length, sr);
  buffer.getChannelData(0).set(pcm);
  while (bufferCache.size > 0
    && (bufferCache.size >= MAX_CACHE_ENTRIES || cachedSamples + pcm.length > MAX_CACHE_SAMPLES)) {
    var oldestKey = bufferCache.keys().next().value;
    if (oldestKey === undefined) break;
    var evicted = bufferCache.get(oldestKey);
    bufferCache.delete(oldestKey);
    if (evicted) cachedSamples = Math.max(0, cachedSamples - evicted.length);
  }
  bufferCache.set(key, buffer);
  cachedSamples += pcm.length;
  return buffer;
}

function playSpec(spec) {
  return unlock().then(function (res) {
    if (!res || !res.ok) return res;
    try {
      var raw = ctx.sampleRate;
      var sr = (typeof raw === 'number' && raw >= MIN_SR && raw <= MAX_SR) ? Math.round(raw) : DEFAULT_SAMPLE_RATE;
      var buffer = getBuffer(ctx, spec, sr);
      var source = ctx.createBufferSource();
      source.buffer = buffer;
      source.connect(masterGain);
      source.start();
      return { ok: true };
    } catch (e) {
      return { ok: false, status: 'failed', error: e && e.message };
    }
  });
}

module.exports = { playSpec: playSpec, unlock: unlock };

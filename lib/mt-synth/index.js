// Deterministic procedural SFX, loopable instrumental BGM, and WebAudio clock for WeChat Mini Programs.
// Importing this module starts no audio context, timer, or network request.

var DEFAULT_SAMPLE_RATE = 44100;
var MIN_SAMPLE_RATE = 8000;
var MAX_SAMPLE_RATE = 96000;
var MAX_SFX_DURATION = 2;
var MAX_BGM_DURATION = 30;
var MIN_BPM = 40;
var MAX_BPM = 240;
var MAX_CACHE_ENTRIES = 64;
var MAX_CACHE_SAMPLES = 48000 * 90;
var TIMELINE_LEAD_SECONDS = 0.05;
var TAU = Math.PI * 2;

var SFX_PRESETS = Object.freeze({
  click: Object.freeze({ kind: 'sweep', f0: 1800, f1: 920, duration: 0.045, decay: 65, gain: 0.45, harmonic: 0.12 }),
  tap: Object.freeze({ kind: 'sweep', f0: 640, f1: 260, duration: 0.06, decay: 48, gain: 0.42, harmonic: 0.15 }),
  pop: Object.freeze({ kind: 'sweep', f0: 420, f1: 1020, duration: 0.085, decay: 30, gain: 0.45, harmonic: 0.1 }),
  toggle: Object.freeze({ kind: 'notes', notes: Object.freeze([69, 76]), step: 0.045, duration: 0.12, decay: 26, gain: 0.4, harmonic: 0.2 }),
  success: Object.freeze({ kind: 'notes', notes: Object.freeze([72, 76, 79]), step: 0.075, duration: 0.38, decay: 9, gain: 0.45, harmonic: 0.28 }),
  error: Object.freeze({ kind: 'notes', notes: Object.freeze([64, 58]), step: 0.1, duration: 0.3, decay: 11, gain: 0.45, harmonic: 0.35 }),
  bell: Object.freeze({ kind: 'bell', midi: 81, duration: 0.55, decay: 6.5, gain: 0.42 }),
  tick: Object.freeze({ kind: 'tick', f0: 1250, duration: 0.035, decay: 85, gain: 0.38 }),
  whoosh: Object.freeze({ kind: 'whoosh', cutoff: 950, duration: 0.32, gain: 0.36 }),
  coin: Object.freeze({ kind: 'notes', notes: Object.freeze([83, 88]), step: 0.065, duration: 0.3, decay: 10, gain: 0.44, harmonic: 0.25 }),
  jump: Object.freeze({ kind: 'sweep', f0: 230, f1: 690, duration: 0.22, decay: 11, gain: 0.45, harmonic: 0.22 }),
  powerup: Object.freeze({ kind: 'notes', notes: Object.freeze([72, 76, 79, 84]), step: 0.065, duration: 0.42, decay: 8, gain: 0.45, harmonic: 0.3 })
});

var STYLE_PRESETS = Object.freeze({
  calm: Object.freeze({
    bpm: 84,
    chords: Object.freeze([
      Object.freeze([60, 64, 67, 71]),
      Object.freeze([57, 60, 64, 67]),
      Object.freeze([53, 57, 60, 64]),
      Object.freeze([55, 59, 62, 67])
    ]),
    kickGain: 0.16,
    kickHalfOnly: true,
    hatGain: 0.05,
    bassGain: 0.22,
    arpGain: 0.14,
    padGain: 0.18,
    harmonic: 0.18,
    swing: 0
  }),
  warm: Object.freeze({
    bpm: 92,
    chords: Object.freeze([
      Object.freeze([53, 57, 60, 64]),
      Object.freeze([52, 55, 59, 62]),
      Object.freeze([50, 53, 57, 60]),
      Object.freeze([48, 52, 55, 59])
    ]),
    kickGain: 0.28,
    kickHalfOnly: true,
    hatGain: 0.08,
    bassGain: 0.25,
    arpGain: 0.15,
    padGain: 0.16,
    harmonic: 0.25,
    swing: 0.03
  }),
  upbeat: Object.freeze({
    bpm: 116,
    chords: Object.freeze([
      Object.freeze([60, 64, 67]),
      Object.freeze([55, 59, 62]),
      Object.freeze([57, 60, 64]),
      Object.freeze([53, 57, 60])
    ]),
    kickGain: 0.48,
    kickHalfOnly: false,
    hatGain: 0.13,
    bassGain: 0.28,
    arpGain: 0.17,
    padGain: 0.1,
    harmonic: 0.3,
    swing: 0
  }),
  focus: Object.freeze({
    bpm: 100,
    chords: Object.freeze([
      Object.freeze([50, 53, 57, 60]),
      Object.freeze([46, 50, 53, 57]),
      Object.freeze([53, 57, 60, 64]),
      Object.freeze([57, 62, 64, 67])
    ]),
    kickGain: 0.26,
    kickHalfOnly: false,
    hatGain: 0.07,
    bassGain: 0.24,
    arpGain: 0.15,
    padGain: 0.15,
    harmonic: 0.2,
    swing: 0
  }),
  lofi: Object.freeze({
    bpm: 78,
    chords: Object.freeze([
      Object.freeze([50, 53, 57, 60]),
      Object.freeze([55, 59, 62, 65]),
      Object.freeze([48, 52, 55, 59]),
      Object.freeze([57, 61, 64, 67])
    ]),
    kickGain: 0.36,
    kickHalfOnly: true,
    hatGain: 0.09,
    bassGain: 0.27,
    arpGain: 0.13,
    padGain: 0.17,
    harmonic: 0.16,
    swing: 0.06
  }),
  retro: Object.freeze({
    bpm: 128,
    chords: Object.freeze([
      Object.freeze([57, 60, 64]),
      Object.freeze([53, 57, 60]),
      Object.freeze([60, 64, 67]),
      Object.freeze([55, 59, 62])
    ]),
    kickGain: 0.44,
    kickHalfOnly: false,
    hatGain: 0.14,
    bassGain: 0.28,
    arpGain: 0.2,
    padGain: 0.08,
    harmonic: 0.45,
    swing: 0
  })
});

function hasOwn(obj, key) {
  return Object.prototype.hasOwnProperty.call(obj, key);
}

function hashSeed(input) {
  var text = String(input === undefined ? 20261117 : input);
  var hash = 2166136261 >>> 0;
  for (var i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 16777619) >>> 0;
  }
  return (hash || 20261117) >>> 0;
}

function createRng(seed) {
  var state;
  if (typeof seed === 'number' && Number.isFinite(seed)) {
    state = (Math.floor(seed) >>> 0) || 20261117;
  } else {
    state = hashSeed(seed);
  }
  return function nextRandom() {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

function validateSampleRate(sampleRate) {
  var sr = sampleRate === undefined ? DEFAULT_SAMPLE_RATE : sampleRate;
  if (typeof sr !== 'number' || !Number.isFinite(sr) || sr < MIN_SAMPLE_RATE || sr > MAX_SAMPLE_RATE) {
    throw new RangeError('MT_SYNTH_SAMPLE_RATE_INVALID:' + String(sampleRate));
  }
  return Math.round(sr);
}

function midiToHz(midi) {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

function canonicalize(value) {
  if (value === null || value === undefined) return 'null';
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) return '"non-finite"';
    return String(Math.round(value * 1000000) / 1000000);
  }
  if (typeof value === 'boolean' || typeof value === 'string') {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    var items = [];
    for (var i = 0; i < value.length; i++) items.push(canonicalize(value[i]));
    return '[' + items.join(',') + ']';
  }
  if (typeof value === 'object') {
    var keys = Object.keys(value).sort();
    var pairs = [];
    for (var k = 0; k < keys.length; k++) {
      var key = keys[k];
      if (value[key] !== undefined && typeof value[key] !== 'function') {
        pairs.push(JSON.stringify(key) + ':' + canonicalize(value[key]));
      }
    }
    return '{' + pairs.join(',') + '}';
  }
  return JSON.stringify(String(value));
}

function softLimitBuffer(buffer, drive) {
  var scale = drive === undefined ? 1.05 : drive;
  for (var i = 0; i < buffer.length; i++) {
    var sample = Math.tanh(buffer[i] * scale);
    if (!Number.isFinite(sample)) sample = 0;
    if (sample > 1) sample = 1;
    if (sample < -1) sample = -1;
    buffer[i] = sample;
  }
  return buffer;
}

function normalizeSfxSpec(nameOrSpec) {
  var presetName;
  var raw = {};
  if (typeof nameOrSpec === 'string') {
    presetName = nameOrSpec;
  } else if (nameOrSpec && typeof nameOrSpec === 'object') {
    presetName = typeof nameOrSpec.preset === 'string' ? nameOrSpec.preset
      : typeof nameOrSpec.type === 'string' ? nameOrSpec.type : '';
    raw = nameOrSpec;
  } else {
    throw new RangeError('MT_SYNTH_SFX_SPEC_INVALID');
  }
  if (!presetName || !hasOwn(SFX_PRESETS, presetName)) {
    throw new RangeError('MT_SYNTH_SFX_PRESET_UNKNOWN:' + String(presetName));
  }
  var base = SFX_PRESETS[presetName];
  var pitch = raw.pitch === undefined ? 1 : raw.pitch;
  var duration = raw.duration === undefined ? base.duration : raw.duration;
  var gain = raw.gain === undefined ? base.gain : raw.gain;
  if (typeof pitch !== 'number' || !Number.isFinite(pitch) || pitch <= 0 || pitch > 8) {
    throw new RangeError('MT_SYNTH_SFX_PITCH_INVALID:' + String(raw.pitch));
  }
  if (typeof duration !== 'number' || !Number.isFinite(duration) || duration <= 0 || duration > MAX_SFX_DURATION) {
    throw new RangeError('MT_SYNTH_SFX_DURATION_INVALID:' + String(raw.duration));
  }
  if (typeof gain !== 'number' || !Number.isFinite(gain) || gain < 0 || gain > 4) {
    throw new RangeError('MT_SYNTH_SFX_GAIN_INVALID:' + String(raw.gain));
  }
  var seedText = raw.seed !== undefined
    ? String(raw.seed)
    : canonicalize({ preset: presetName, pitch: pitch, duration: duration, gain: gain });
  return {
    preset: presetName,
    base: base,
    pitch: pitch,
    duration: duration,
    gain: gain,
    seed: hashSeed(seedText)
  };
}

function renderSfx(nameOrSpec, sampleRate) {
  var sr = validateSampleRate(sampleRate);
  var spec = normalizeSfxSpec(nameOrSpec);
  var base = spec.base;
  var totalSamples = Math.max(1, Math.round(spec.duration * sr));
  var out = new Float32Array(totalSamples);
  var rng = createRng(spec.seed);
  var attack = Math.min(0.003, spec.duration * 0.2);
  var releaseWindow = Math.min(0.015, spec.duration * 0.25);

  if (base.kind === 'sweep') {
    var phase = 0;
    var f0 = base.f0 * spec.pitch;
    var f1 = base.f1 * spec.pitch;
    for (var i = 0; i < totalSamples; i++) {
      var t = i / sr;
      var progress = totalSamples > 1 ? i / (totalSamples - 1) : 0;
      var freq = f0 + (f1 - f0) * progress;
      phase += (TAU * freq) / sr;
      var env = Math.min(1, attack > 0 ? t / attack : 1) * Math.exp(-t * base.decay);
      var tailFade = releaseWindow > 0 ? Math.min(1, (spec.duration - t) / releaseWindow) : 1;
      var wave = Math.sin(phase) + base.harmonic * Math.sin(phase * 2);
      out[i] = wave * env * Math.max(0, tailFade) * spec.gain;
    }
  } else if (base.kind === 'notes') {
    var scale = spec.duration / base.duration;
    var step = base.step * scale;
    var noteAttackSamples = 0.003 * sr;
    var relSamples = releaseWindow * sr;
    var durSamples = spec.duration * sr;
    var noteDecayRate = base.decay / Math.max(0.5, scale);
    for (var n = 0; n < base.notes.length; n++) {
      var startSample = Math.floor(n * step * sr);
      var noteInc = (TAU * midiToHz(base.notes[n]) * spec.pitch) / sr;
      var nCosStep = Math.cos(noteInc);
      var nSinStep = Math.sin(noteInc);
      var nc = nCosStep;
      var ns = nSinStep;
      var nDec = 1;
      var nDecStep = Math.exp(-noteDecayRate / sr);
      var harm2 = base.harmonic * 2;
      for (var j = startSample; j < totalSamples; j++) {
        var k = j - startSample;
        var nAttack = k < noteAttackSamples ? k / noteAttackSamples : 1;
        var nTail = relSamples > 0 ? Math.min(1, (durSamples - j) / relSamples) : 1;
        out[j] += (ns + harm2 * ns * nc) * nAttack * nDec * Math.max(0, nTail) * spec.gain * 0.85;
        var nextC = nc * nCosStep - ns * nSinStep;
        ns = ns * nCosStep + nc * nSinStep;
        nc = nextC;
        nDec *= nDecStep;
      }
    }
  } else if (base.kind === 'bell') {
    var bellFreq = midiToHz(base.midi) * spec.pitch;
    var inc1 = (TAU * bellFreq) / sr;
    var inc3 = (TAU * bellFreq * 3.01) / sr;
    var c1Step = Math.cos(inc1);
    var s1Step = Math.sin(inc1);
    var c3Step = Math.cos(inc3);
    var s3Step = Math.sin(inc3);
    var c1 = c1Step;
    var s1 = s1Step;
    var c3 = c3Step;
    var s3 = s3Step;
    var bDec = 1;
    var bDecStep = Math.exp(-base.decay / sr);
    var d2 = 1;
    var d2Step = Math.exp(-4 / sr);
    var d3 = 1;
    var d3Step = Math.exp(-9 / sr);
    var bAttackSamples = 0.003 * sr;
    var bRelSamples = releaseWindow * sr;
    var bDurSamples = spec.duration * sr;
    for (var b = 0; b < totalSamples; b++) {
      var bAttack = b < bAttackSamples ? b / bAttackSamples : 1;
      var bTail = bRelSamples > 0 ? Math.min(1, (bDurSamples - b) / bRelSamples) : 1;
      var bWave = s1 + 0.7 * s1 * c1 * d2 + 0.15 * s3 * d3;
      out[b] = bWave * bAttack * bDec * Math.max(0, bTail) * spec.gain;
      var nextC1 = c1 * c1Step - s1 * s1Step;
      s1 = s1 * c1Step + c1 * s1Step;
      c1 = nextC1;
      var nextC3 = c3 * c3Step - s3 * s3Step;
      s3 = s3 * c3Step + c3 * s3Step;
      c3 = nextC3;
      bDec *= bDecStep;
      d2 *= d2Step;
      d3 *= d3Step;
    }
  } else if (base.kind === 'tick') {
    var tickInc = (TAU * base.f0 * spec.pitch) / sr;
    var tcStep = Math.cos(tickInc);
    var tsStep = Math.sin(tickInc);
    var tc = tcStep;
    var ts = tsStep;
    var tDec = 1;
    var tDecStep = Math.exp(-base.decay / sr);
    var noiseDec = 1;
    var noiseDecStep = Math.exp(-160 / sr);
    var tAttackSamples = 0.0015 * sr;
    for (var c = 0; c < totalSamples; c++) {
      var cEnv = (c < tAttackSamples ? c / tAttackSamples : 1) * tDec;
      var clickNoise = (rng() * 2 - 1) * noiseDec * 0.25;
      out[c] = (ts + clickNoise) * cEnv * spec.gain;
      var nextTc = tc * tcStep - ts * tsStep;
      ts = ts * tcStep + tc * tsStep;
      tc = nextTc;
      tDec *= tDecStep;
      noiseDec *= noiseDecStep;
    }
  } else if (base.kind === 'whoosh') {
    var lp = 0;
    var baseAlpha = Math.min(0.65, (TAU * base.cutoff * spec.pitch) / sr);
    for (var w = 0; w < totalSamples; w++) {
      var wt = w / sr;
      var u = Math.min(1, wt / spec.duration);
      var dynAlpha = Math.min(0.85, baseAlpha * (0.4 + 1.4 * Math.sin(Math.PI * u)));
      var white = rng() * 2 - 1;
      lp += dynAlpha * (white - lp);
      var wEnv = Math.pow(Math.sin(Math.PI * u), 1.6) * Math.min(1, wt / 0.004);
      out[w] = lp * wEnv * spec.gain * 2.1;
    }
  }

  return softLimitBuffer(out, 1.05);
}

function validateChords(chords, fallbackChords) {
  if (chords === undefined) return fallbackChords;
  if (!Array.isArray(chords) || chords.length === 0) {
    throw new RangeError('MT_SYNTH_CHORDS_INVALID');
  }
  var normalized = [];
  for (var i = 0; i < chords.length; i++) {
    var chord = chords[i];
    if (!Array.isArray(chord) || chord.length === 0) {
      throw new RangeError('MT_SYNTH_CHORD_ENTRY_INVALID:' + i);
    }
    var notes = [];
    for (var j = 0; j < chord.length; j++) {
      var midi = chord[j];
      if (typeof midi !== 'number' || !Number.isFinite(midi) || midi < 12 || midi > 108) {
        throw new RangeError('MT_SYNTH_MIDI_NOTE_INVALID:' + String(midi));
      }
      notes.push(midi);
    }
    normalized.push(notes);
  }
  return normalized;
}

function normalizeBgmSpec(score, allowExplicitDuration) {
  var raw = score === undefined ? {} : score;
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new RangeError('MT_SYNTH_BGM_SCORE_INVALID');
  }
  var styleName = raw.style === undefined ? 'calm' : raw.style;
  if (typeof styleName !== 'string' || !hasOwn(STYLE_PRESETS, styleName)) {
    throw new RangeError('MT_SYNTH_STYLE_UNKNOWN:' + String(styleName));
  }
  var preset = STYLE_PRESETS[styleName];
  var bpm = raw.bpm === undefined ? preset.bpm : raw.bpm;
  if (typeof bpm !== 'number' || !Number.isFinite(bpm) || bpm < MIN_BPM || bpm > MAX_BPM) {
    throw new RangeError('MT_SYNTH_BPM_INVALID:' + String(raw.bpm));
  }
  var bars = raw.bars === undefined ? 4 : raw.bars;
  if (typeof bars !== 'number' || !Number.isFinite(bars) || bars <= 0 || Math.floor(bars) !== bars) {
    throw new RangeError('MT_SYNTH_BARS_INVALID:' + String(raw.bars));
  }
  var computedDuration = (60 / bpm) * 4 * bars;
  var duration = allowExplicitDuration && raw.duration !== undefined ? raw.duration : computedDuration;
  if (typeof duration !== 'number' || !Number.isFinite(duration) || duration <= 0 || duration > MAX_BGM_DURATION) {
    throw new RangeError('MT_SYNTH_BGM_DURATION_EXCEEDED:' + String(duration));
  }
  var gain = raw.gain === undefined ? 0.85 : raw.gain;
  if (typeof gain !== 'number' || !Number.isFinite(gain) || gain < 0 || gain > 4) {
    throw new RangeError('MT_SYNTH_BGM_GAIN_INVALID:' + String(raw.gain));
  }
  var chords = validateChords(raw.chords, preset.chords);
  var seedText = raw.seed !== undefined
    ? String(raw.seed)
    : canonicalize({ style: styleName, bpm: bpm, bars: bars, duration: duration, gain: gain, chords: chords });
  return {
    style: styleName,
    preset: preset,
    bpm: bpm,
    bars: bars,
    duration: duration,
    gain: gain,
    chords: chords,
    bgmEnabled: raw.bgm !== false,
    seed: hashSeed(seedText)
  };
}

function addKick(buffer, startTime, gain, sr) {
  var dur = 0.34;
  var i0 = Math.floor(startTime * sr);
  var count = Math.floor(dur * sr);
  var phase = 0;
  var sweep = 92;
  var sweepStep = Math.exp(-32 / sr);
  var ampDec = 1;
  var ampStep = Math.exp(-10.5 / sr);
  var attackSamples = 0.0025 * sr;
  var phaseScale = TAU / sr;
  for (var i = 0; i < count && i0 + i < buffer.length; i++) {
    var freq = 46 + sweep;
    phase += phaseScale * freq;
    if (i0 + i >= 0) {
      var env = (i < attackSamples ? i / attackSamples : 1) * ampDec;
      buffer[i0 + i] += Math.sin(phase) * env * gain;
    }
    sweep *= sweepStep;
    ampDec *= ampStep;
  }
}

function addHat(buffer, startTime, gain, sr, rng) {
  var dur = 0.065;
  var i0 = Math.floor(startTime * sr);
  var count = Math.floor(dur * sr);
  var prev = 0;
  var ampDec = 1;
  var ampStep = Math.exp(-68 / sr);
  var attackSamples = 0.002 * sr;
  for (var i = 0; i < count && i0 + i < buffer.length; i++) {
    if (i0 + i >= 0) {
      var white = rng() * 2 - 1;
      var hp = white - prev * 0.82;
      prev = white;
      var env = (i < attackSamples ? i / attackSamples : 1) * ampDec;
      buffer[i0 + i] += hp * env * gain;
    }
    ampDec *= ampStep;
  }
}

function addPluckNote(buffer, startTime, dur, midi, gain, harmonic, sr) {
  var i0 = Math.floor(startTime * sr);
  var count = Math.floor(dur * sr);
  var inc = (TAU * midiToHz(midi)) / sr;
  var cosStep = Math.cos(inc);
  var sinStep = Math.sin(inc);
  var c = cosStep;
  var s = sinStep;
  var dec = 1;
  var decStep = Math.exp(-4.6 / sr);
  var attackSamples = 0.006 * sr;
  var durSamples = dur * sr;
  var relSamples = 0.02 * sr;
  var harm2 = harmonic * 2;
  for (var i = 0; i < count && i0 + i < buffer.length; i++) {
    if (i0 + i >= 0) {
      var attack = i < attackSamples ? i / attackSamples : 1;
      var rel = Math.min(1, (durSamples - i) / relSamples);
      var wave = s + harm2 * s * c;
      buffer[i0 + i] += wave * attack * dec * (rel > 0 ? rel : 0) * gain;
    }
    var nc = c * cosStep - s * sinStep;
    s = s * cosStep + c * sinStep;
    c = nc;
    dec *= decStep;
  }
}

function addPadChord(buffer, startTime, barDur, chord, gain, sr) {
  var totalDur = barDur + 0.14;
  var i0 = Math.floor(startTime * sr);
  var limit = Math.min(buffer.length - i0, Math.floor(totalDur * sr));
  if (limit <= 0) return;
  var perVoiceGain = gain / Math.max(1, chord.length);
  var attackSamples = 0.06 * sr;
  var barSamples = barDur * sr;
  var releaseSpan = 0.14 * sr;
  for (var n = 0; n < chord.length; n++) {
    var inc = (TAU * midiToHz(chord[n])) / sr;
    var cosStep = Math.cos(inc);
    var sinStep = Math.sin(inc);
    var c = cosStep;
    var s = sinStep;
    for (var i = 0; i < limit; i++) {
      if (i0 + i >= 0) {
        var attack = i < attackSamples ? i / attackSamples : 1;
        var release = i <= barSamples ? 1 : Math.max(0, 1 - (i - barSamples) / releaseSpan);
        var gentleWave = s + 0.24 * s * c;
        buffer[i0 + i] += gentleWave * attack * release * perVoiceGain;
      }
      var nc = c * cosStep - s * sinStep;
      s = s * cosStep + c * sinStep;
      c = nc;
    }
  }
}

function synthesizeArrangement(spec, sr, extraTailSamples) {
  var totalSamples = Math.max(1, Math.round(spec.duration * sr));
  var raw = new Float32Array(totalSamples + extraTailSamples);
  if (!spec.bgmEnabled) return { raw: raw, totalSamples: totalSamples };

  var rng = createRng(spec.seed);
  var preset = spec.preset;
  var beat = 60 / spec.bpm;
  var barDur = beat * 4;
  var barCount = Math.ceil(spec.duration / barDur);

  for (var bar = 0; bar < barCount; bar++) {
    var barStart = bar * barDur;
    if (barStart >= spec.duration) break;
    var chord = spec.chords[bar % spec.chords.length];
    if (preset.padGain > 0) {
      addPadChord(raw, barStart, Math.min(barDur, spec.duration - barStart), chord, preset.padGain, sr);
    }
    for (var b = 0; b < 4; b++) {
      var beatTime = barStart + b * beat;
      if (beatTime >= spec.duration) break;
      if (preset.kickGain > 0 && (!preset.kickHalfOnly || b === 0 || b === 2)) {
        addKick(raw, beatTime, preset.kickGain, sr);
      }
      if (preset.hatGain > 0) {
        var hatTime = beatTime + beat * (0.5 + preset.swing);
        if (hatTime < spec.duration) {
          addHat(raw, hatTime, preset.hatGain, sr, rng);
        }
      }
      if (preset.bassGain > 0 && (b === 0 || b === 2)) {
        var bassMidi = Math.max(28, chord[0] - (chord[0] >= 55 ? 12 : 0));
        addPluckNote(raw, beatTime, beat * 1.85, bassMidi, preset.bassGain, 0.22, sr);
      }
      if (preset.arpGain > 0) {
        for (var step = 0; step < 4; step++) {
          var stepTime = beatTime + step * (beat / 4) + (step % 2 === 1 ? beat * preset.swing * 0.5 : 0);
          if (stepTime >= spec.duration) break;
          var noteMidi = chord[(b + step) % chord.length] + 12;
          var stepGain = preset.arpGain * (step === 0 ? 1 : 0.72);
          addPluckNote(raw, stepTime, beat * 0.45, noteMidi, stepGain, preset.harmonic, sr);
        }
      }
    }
  }

  return { raw: raw, totalSamples: totalSamples };
}

function renderBgm(score, sampleRate) {
  var sr = validateSampleRate(sampleRate);
  var spec = normalizeBgmSpec(score, false);
  var targetSamples = Math.max(1, Math.round((60 / spec.bpm) * 4 * spec.bars * sr));
  var xfadeSamples = Math.min(Math.floor(0.08 * sr), Math.floor(targetSamples / 4));
  var tailSamples = Math.min(Math.floor(0.22 * sr), Math.floor(targetSamples / 2));
  var extraSamples = Math.max(xfadeSamples, tailSamples);
  var rendered = synthesizeArrangement(spec, sr, extraSamples);
  var raw = rendered.raw;
  var out = new Float32Array(targetSamples);

  for (var i = 0; i < targetSamples; i++) {
    out[i] = raw[i];
  }
  // Wrap overhanging note/pad tails across the loop boundary with an equal-power cosine taper
  // so loop=true seamlessly continues without fading the loop tail to silence.
  for (var k = 0; k < extraSamples; k++) {
    var weight = extraSamples > 1 ? Math.cos((0.5 * Math.PI * k) / extraSamples) : 1;
    out[k] += raw[targetSamples + k] * weight;
  }
  for (var m = 0; m < targetSamples; m++) {
    out[m] *= spec.gain;
  }
  return softLimitBuffer(out, 1.05);
}

function renderTimeline(spec, sampleRate) {
  var sr = validateSampleRate(sampleRate);
  var normalized = normalizeBgmSpec(spec, true);
  var rendered = synthesizeArrangement(normalized, sr, 0);
  var out = rendered.raw;
  var totalSamples = rendered.totalSamples;

  if (spec && Array.isArray(spec.cues)) {
    for (var c = 0; c < spec.cues.length; c++) {
      var cue = spec.cues[c];
      if (!cue || typeof cue !== 'object' || typeof cue.t !== 'number' || !Number.isFinite(cue.t)
        || cue.t < 0 || cue.t >= normalized.duration) {
        throw new RangeError('MT_SYNTH_CUE_TIME_INVALID:' + String(cue && cue.t));
      }
      var cueSpec = {
        preset: typeof cue.preset === 'string' ? cue.preset : cue.type,
        pitch: cue.pitch,
        duration: cue.duration,
        gain: cue.gain,
        seed: hashSeed(String(normalized.seed) + ':cue:' + c + ':' + String(cue.preset || cue.type || ''))
      };
      var sfxSamples = renderSfx(cueSpec, sr);
      var offset = Math.min(totalSamples - 1, Math.floor(cue.t * sr));
      for (var s = 0; s < sfxSamples.length && offset + s < totalSamples; s++) {
        out[offset + s] += sfxSamples[s];
      }
    }
  }

  var fadeSamples = Math.min(Math.floor(0.25 * sr), Math.floor(totalSamples * 0.2));
  for (var i = 0; i < totalSamples; i++) {
    var fade = fadeSamples > 0 && i >= totalSamples - fadeSamples
      ? (totalSamples - 1 - i) / fadeSamples
      : 1;
    out[i] *= normalized.gain * Math.max(0, fade);
  }
  return softLimitBuffer(out, 1.05);
}

function createSynthEngine(options) {
  var opts = options && typeof options === 'object' ? options : {};
  var masterVolume = typeof opts.volume === 'number' && Number.isFinite(opts.volume)
    ? Math.max(0, Math.min(1, opts.volume))
    : 1;
  var muted = Boolean(opts.muted);
  var disposed = false;
  var ctx = null;
  var masterGain = null;
  var isUnlocked = false;
  var unlockPromise = null;
  var pendingTasks = [];
  var bufferCache = new Map();
  var cachedSamples = 0;
  var activeSources = new Set();
  var bgmSource = null;
  var bgmToken = 0;
  var activeTimelines = new Set();

  function getContext() {
    if (disposed) return null;
    if (ctx) return ctx;
    if (typeof wx === 'undefined' || typeof wx.createWebAudioContext !== 'function') {
      return null;
    }
    try {
      var created = wx.createWebAudioContext();
      if (!created || typeof created.createBuffer !== 'function' || typeof created.createBufferSource !== 'function') {
        return null;
      }
      var gainNode = typeof created.createGain === 'function' ? created.createGain() : null;
      if (!gainNode || !gainNode.gain || typeof gainNode.connect !== 'function') {
        if (typeof created.close === 'function') {
          try { created.close(); } catch (_err) {}
        }
        return null;
      }
      gainNode.gain.value = muted ? 0 : masterVolume;
      gainNode.connect(created.destination);
      isUnlocked = created.state === 'running';
      try {
        created.onstatechange = function () {
          isUnlocked = created.state === 'running';
        };
      } catch (_ignore) {}
      ctx = created;
      masterGain = gainNode;
      return ctx;
    } catch (_error) {
      ctx = null;
      masterGain = null;
      return null;
    }
  }

  function isContextRunning(audioCtx) {
    if (!audioCtx) return false;
    if (typeof audioCtx.state === 'string') {
      return audioCtx.state === 'running';
    }
    return isUnlocked;
  }

  function contextSampleRate(audioCtx) {
    var sr = audioCtx && typeof audioCtx.sampleRate === 'number' && Number.isFinite(audioCtx.sampleRate)
      && audioCtx.sampleRate >= MIN_SAMPLE_RATE && audioCtx.sampleRate <= MAX_SAMPLE_RATE
      ? Math.round(audioCtx.sampleRate)
      : DEFAULT_SAMPLE_RATE;
    return sr;
  }

  function getCachedAudioBuffer(audioCtx, kind, spec, renderFn) {
    var sr = contextSampleRate(audioCtx);
    var key = kind + ':' + sr + ':' + canonicalize(spec);
    if (bufferCache.has(key)) {
      return bufferCache.get(key).buffer;
    }
    var pcm = renderFn(spec, sr);
    var audioBuffer = audioCtx.createBuffer(1, pcm.length, sr);
    var channel = audioBuffer.getChannelData(0);
    channel.set(pcm);
    if (pcm.length <= MAX_CACHE_SAMPLES) {
      while (bufferCache.size > 0
        && (bufferCache.size >= MAX_CACHE_ENTRIES || cachedSamples + pcm.length > MAX_CACHE_SAMPLES)) {
        var oldestKey = bufferCache.keys().next().value;
        if (oldestKey === undefined) break;
        var evicted = bufferCache.get(oldestKey);
        bufferCache.delete(oldestKey);
        if (evicted) cachedSamples = Math.max(0, cachedSamples - evicted.length);
      }
      bufferCache.set(key, { buffer: audioBuffer, length: pcm.length });
      cachedSamples += pcm.length;
    }
    return audioBuffer;
  }

  function stopSourceSafely(source) {
    if (!source) return;
    activeSources.delete(source);
    try { source.stop(); } catch (_err) {}
    try { if (typeof source.disconnect === 'function') source.disconnect(); } catch (_err2) {}
  }

  function trackSource(source, onEndedExtra) {
    activeSources.add(source);
    source.onended = function () {
      activeSources.delete(source);
      if (bgmSource === source) bgmSource = null;
      if (typeof onEndedExtra === 'function') onEndedExtra();
      try { if (typeof source.disconnect === 'function') source.disconnect(); } catch (_err) {}
    };
  }

  function flushPending(ok, errorText) {
    var tasks = pendingTasks.splice(0, pendingTasks.length);
    for (var i = 0; i < tasks.length; i++) {
      tasks[i](ok, errorText);
    }
  }

  function unlock() {
    var audioCtx = getContext();
    if (!audioCtx) {
      return Promise.resolve({ ok: false, status: 'unavailable' });
    }
    if (audioCtx.state === 'closed') {
      isUnlocked = false;
      return Promise.resolve({ ok: false, status: 'unavailable' });
    }
    if (isContextRunning(audioCtx) && !unlockPromise) {
      isUnlocked = true;
      return Promise.resolve({ ok: true, status: 'running' });
    }
    if (unlockPromise) {
      return unlockPromise;
    }
    if (typeof audioCtx.resume !== 'function') {
      if (typeof audioCtx.state === 'string' && audioCtx.state !== 'running') {
        isUnlocked = false;
        flushPending(false, 'suspended');
        return Promise.resolve({ ok: false, status: 'suspended', error: 'context state is ' + audioCtx.state });
      }
      isUnlocked = true;
      flushPending(true, null);
      return Promise.resolve({ ok: true, status: 'running' });
    }
    var resumeCall;
    try {
      // Invoke resume() synchronously inside the tap gesture frame for iOS/WeChat WebAudio policy.
      resumeCall = audioCtx.resume();
    } catch (syncErr) {
      var syncMsg = syncErr && syncErr.message ? syncErr.message : 'resume failed';
      isUnlocked = false;
      flushPending(false, syncMsg);
      return Promise.resolve({ ok: false, status: 'failed', error: syncMsg });
    }
    var p;
    p = Promise.resolve(resumeCall)
      .then(function () {
        if (unlockPromise === p) unlockPromise = null;
        if (disposed || !ctx || audioCtx.state === 'closed') {
          isUnlocked = false;
          flushPending(false, 'disposed');
          return { ok: false, status: 'unavailable' };
        }
        if (typeof audioCtx.state === 'string' && audioCtx.state !== 'running') {
          isUnlocked = false;
          var stateErr = 'context remained ' + audioCtx.state;
          flushPending(false, stateErr);
          return { ok: false, status: 'suspended', error: stateErr };
        }
        isUnlocked = true;
        flushPending(true, null);
        return { ok: true, status: 'running' };
      })
      .catch(function (err) {
        if (unlockPromise === p) unlockPromise = null;
        isUnlocked = false;
        var msg = err && err.message ? err.message : 'resume failed';
        flushPending(false, msg);
        return { ok: false, status: 'failed', error: msg };
      });
    unlockPromise = p;
    return p;
  }

  function runAfterUnlock(task) {
    var audioCtx = getContext();
    if (!audioCtx || audioCtx.state === 'closed') {
      return Promise.resolve({ ok: false, status: 'unavailable' });
    }
    if (isContextRunning(audioCtx) && !unlockPromise) {
      try {
        return Promise.resolve(task(audioCtx));
      } catch (err) {
        return Promise.resolve({
          ok: false,
          status: 'failed',
          error: err && err.message ? err.message : String(err)
        });
      }
    }
    return new Promise(function (resolve) {
      pendingTasks.push(function (ok, errorText) {
        if (!ok || disposed || !ctx) {
          var status = disposed || !ctx || ctx.state === 'closed'
            ? 'unavailable'
            : (ctx && typeof ctx.state === 'string' && ctx.state !== 'running' ? 'suspended' : 'failed');
          resolve({ ok: false, status: status, error: errorText || undefined });
          return;
        }
        try {
          resolve(task(ctx));
        } catch (err) {
          resolve({ ok: false, status: 'failed', error: err && err.message ? err.message : String(err) });
        }
      });
      unlock();
    });
  }

  function playSfx(nameOrSpec) {
    var normalized = normalizeSfxSpec(nameOrSpec);
    var specKey = { preset: normalized.preset, pitch: normalized.pitch, duration: normalized.duration, gain: normalized.gain, seed: normalized.seed };
    return runAfterUnlock(function (audioCtx) {
      try {
        var buffer = getCachedAudioBuffer(audioCtx, 'sfx', specKey, function (_s, sr) {
          return renderSfx(nameOrSpec, sr);
        });
        var source = audioCtx.createBufferSource();
        source.buffer = buffer;
        source.loop = false;
        source.connect(masterGain);
        trackSource(source);
        var when = typeof audioCtx.currentTime === 'number' && Number.isFinite(audioCtx.currentTime)
          ? audioCtx.currentTime
          : 0;
        source.start(when);
        return { ok: true, status: 'playing' };
      } catch (err) {
        return { ok: false, status: 'failed', error: err && err.message ? err.message : String(err) };
      }
    });
  }

  function stopBgm() {
    bgmToken += 1;
    if (bgmSource) {
      var current = bgmSource;
      bgmSource = null;
      stopSourceSafely(current);
    }
  }

  function startBgm(score) {
    var normalized = normalizeBgmSpec(score, false);
    var specKey = {
      style: normalized.style,
      bpm: normalized.bpm,
      bars: normalized.bars,
      gain: normalized.gain,
      chords: normalized.chords,
      bgm: normalized.bgmEnabled,
      seed: normalized.seed
    };
    stopBgm();
    var myToken = bgmToken;
    return runAfterUnlock(function (audioCtx) {
      if (myToken !== bgmToken || disposed) {
        return { ok: false, status: 'cancelled' };
      }
      try {
        var buffer = getCachedAudioBuffer(audioCtx, 'bgm', specKey, function (_s, sr) {
          return renderBgm(score, sr);
        });
        var source = audioCtx.createBufferSource();
        source.buffer = buffer;
        source.loop = true;
        source.connect(masterGain);
        trackSource(source);
        bgmSource = source;
        var when = typeof audioCtx.currentTime === 'number' && Number.isFinite(audioCtx.currentTime)
          ? audioCtx.currentTime
          : 0;
        source.start(when);
        return { ok: true, status: 'playing', duration: normalized.duration };
      } catch (err) {
        return { ok: false, status: 'failed', error: err && err.message ? err.message : String(err) };
      }
    });
  }

  function startTimeline(spec) {
    var normalized = normalizeBgmSpec(spec, true);
    var cuesList = spec && Array.isArray(spec.cues) ? spec.cues : [];
    for (var i = 0; i < cuesList.length; i++) {
      var cue = cuesList[i];
      if (!cue || typeof cue !== 'object' || typeof cue.t !== 'number' || !Number.isFinite(cue.t)
        || cue.t < 0 || cue.t >= normalized.duration) {
        throw new RangeError('MT_SYNTH_CUE_TIME_INVALID:' + String(cue && cue.t));
      }
      normalizeSfxSpec({
        preset: typeof cue.preset === 'string' ? cue.preset : cue.type,
        pitch: cue.pitch,
        duration: cue.duration,
        gain: cue.gain
      });
    }

    stopTimeline();

    var specKey = {
      style: normalized.style,
      bpm: normalized.bpm,
      bars: normalized.bars,
      duration: normalized.duration,
      gain: normalized.gain,
      chords: normalized.chords,
      bgm: normalized.bgmEnabled,
      seed: normalized.seed,
      cues: cuesList
    };

    var state = {
      started: false,
      stopped: false,
      startTime: 0,
      stoppedAt: 0,
      source: null,
      stop: null
    };

    function now() {
      if (!state.started) return 0;
      if (state.stopped) return state.stoppedAt;
      if (!ctx || typeof ctx.currentTime !== 'number' || !Number.isFinite(ctx.currentTime)) return 0;
      return Math.max(0, ctx.currentTime - state.startTime);
    }

    function stop() {
      if (state.stopped) return;
      if (state.started && ctx && typeof ctx.currentTime === 'number' && Number.isFinite(ctx.currentTime)) {
        state.stoppedAt = Math.max(0, ctx.currentTime - state.startTime);
      }
      state.stopped = true;
      activeTimelines.delete(state);
      if (state.source) {
        var src = state.source;
        state.source = null;
        stopSourceSafely(src);
      }
    }

    state.stop = stop;
    activeTimelines.add(state);

    var promise = runAfterUnlock(function (audioCtx) {
      if (state.stopped || disposed) {
        activeTimelines.delete(state);
        return { ok: false, status: state.stopped ? 'cancelled' : 'unavailable', duration: normalized.duration, now: now, stop: stop };
      }
      try {
        var buffer = getCachedAudioBuffer(audioCtx, 'timeline', specKey, function (_s, sr) {
          return renderTimeline(spec, sr);
        });
        var source = audioCtx.createBufferSource();
        source.buffer = buffer;
        source.loop = false;
        source.connect(masterGain);
        trackSource(source, function () {
          if (state.source === source) state.source = null;
        });
        var baseNow = typeof audioCtx.currentTime === 'number' && Number.isFinite(audioCtx.currentTime)
          ? audioCtx.currentTime
          : 0;
        var scheduledStart = baseNow + TIMELINE_LEAD_SECONDS;
        state.startTime = scheduledStart;
        state.started = true;
        state.source = source;
        source.start(scheduledStart);
        return {
          ok: true,
          status: 'playing',
          duration: normalized.duration,
          startTime: scheduledStart,
          now: now,
          stop: stop
        };
      } catch (err) {
        activeTimelines.delete(state);
        return {
          ok: false,
          status: 'failed',
          error: err && err.message ? err.message : String(err),
          duration: normalized.duration,
          now: now,
          stop: stop
        };
      }
    }).then(function (result) {
      if (!result || typeof result.now !== 'function') {
        return {
          ok: false,
          status: result && result.status ? result.status : 'unavailable',
          error: result && result.error ? result.error : undefined,
          duration: normalized.duration,
          now: now,
          stop: stop
        };
      }
      return result;
    });

    promise.duration = normalized.duration;
    promise.now = now;
    promise.stop = stop;
    return promise;
  }

  function stopTimeline() {
    var list = Array.from(activeTimelines);
    for (var i = 0; i < list.length; i++) {
      var item = list[i];
      if (item && typeof item.stop === 'function') {
        item.stop();
      }
    }
    activeTimelines.clear();
  }

  function setMuted(flag) {
    muted = Boolean(flag);
    if (masterGain && masterGain.gain) {
      masterGain.gain.value = muted ? 0 : masterVolume;
    }
    return muted;
  }

  function isMuted() {
    return muted;
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    stopBgm();
    stopTimeline();
    var remaining = Array.from(activeSources);
    for (var i = 0; i < remaining.length; i++) {
      stopSourceSafely(remaining[i]);
    }
    activeSources.clear();
    flushPending(false, 'disposed');
    bufferCache.clear();
    cachedSamples = 0;
    if (masterGain) {
      try { if (typeof masterGain.disconnect === 'function') masterGain.disconnect(); } catch (_err) {}
      masterGain = null;
    }
    if (ctx) {
      var currentCtx = ctx;
      ctx = null;
      if (typeof currentCtx.close === 'function') {
        try { currentCtx.close(); } catch (_err2) {}
      }
    }
    if (sharedEngine === engine) {
      sharedEngine = null;
    }
  }

  var engine = {
    unlock: unlock,
    playSfx: playSfx,
    startBgm: startBgm,
    stopBgm: stopBgm,
    startTimeline: startTimeline,
    stopTimeline: stopTimeline,
    setMuted: setMuted,
    isMuted: isMuted,
    dispose: dispose
  };
  return engine;
}

var sharedEngine = null;

function getSharedEngine(options) {
  if (!sharedEngine) {
    sharedEngine = createSynthEngine(options);
  }
  return sharedEngine;
}

module.exports = {
  SFX_PRESETS: SFX_PRESETS,
  STYLE_PRESETS: STYLE_PRESETS,
  createRng: createRng,
  renderSfx: renderSfx,
  renderBgm: renderBgm,
  renderTimeline: renderTimeline,
  createSynthEngine: createSynthEngine,
  getSharedEngine: getSharedEngine
};

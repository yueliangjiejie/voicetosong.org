// 端内合成器播放助手（mt-synth bell 音色）
var notes = require('./notes');
var synth = require('../lib/mt-synth/index');

var audio = synth.getSharedEngine();
var BELL_BASE_HZ = 880;

function playNote(midi, duration, gain) {
  audio.unlock().then(function () {
    audio.playSfx({
      preset: 'bell',
      pitch: notes.midiToHz(midi) / BELL_BASE_HZ,
      duration: duration || 1.2,
      gain: gain || 0.5
    });
  }).catch(function () {});
}

function playChord(midis, duration) {
  (midis || []).forEach(function (m) {
    playNote(m, duration || 1.5, 0.4);
  });
}

// 顺序播放和弦序列；onStep(index) 为高亮回调（-1 表示停止），返回 { stop }
function playSequence(chordMidis, stepMs, onStep, onDone) {
  var i = 0;
  var timer = null;
  var stopped = false;
  function next() {
    if (stopped) return;
    if (i >= chordMidis.length) {
      if (onDone) onDone();
      return;
    }
    if (onStep) onStep(i);
    playChord(chordMidis[i], stepMs / 1000 + 0.5);
    i += 1;
    timer = setTimeout(next, stepMs);
  }
  next();
  return {
    stop: function () {
      stopped = true;
      if (timer) clearTimeout(timer);
      if (onStep) onStep(-1);
    }
  };
}

module.exports = {
  playNote: playNote,
  playChord: playChord,
  playSequence: playSequence
};

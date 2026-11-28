// 音名与音高换算（十二平均律，A4 = 440Hz）
var NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];

var MIN_MIDI = 36; // C2
var MAX_MIDI = 84; // C6

function clampMidi(midi) {
  var m = Math.round(Number(midi) || 0);
  if (m < MIN_MIDI) return MIN_MIDI;
  if (m > MAX_MIDI) return MAX_MIDI;
  return m;
}

function midiToName(midi) {
  var m = clampMidi(midi);
  return NOTE_NAMES[m % 12] + (Math.floor(m / 12) - 1);
}

function midiToHz(midi) {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

function formatHz(midi) {
  return Math.round(midiToHz(midi)) + ' Hz';
}

function spanDescription(semitones) {
  if (semitones <= 0) return '同一个音';
  var octaves = semitones / 12;
  if (semitones % 12 === 0) return octaves + ' 个八度';
  var text = octaves.toFixed(1);
  if (text.slice(-2) === '.0') text = text.slice(0, -2);
  return text + ' 个八度';
}

// 上海时区的 YYYY-MM-DD
function todayText() {
  var d = new Date(Date.now() + 8 * 3600 * 1000);
  return d.toISOString().slice(0, 10);
}

module.exports = {
  MIN_MIDI: MIN_MIDI,
  MAX_MIDI: MAX_MIDI,
  clampMidi: clampMidi,
  midiToName: midiToName,
  midiToHz: midiToHz,
  formatHz: formatHz,
  spanDescription: spanDescription,
  todayText: todayText
};

// 乐理基础数据与换算（十二平均律）
var NOTE_SHARP = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
var NOTE_FLAT = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];

var MAJOR_INTERVALS = [0, 2, 4, 5, 7, 9, 11];

var CHORD_TYPES = [
  { key: 'maj', name: '大三', suffix: '', intervals: [0, 4, 7] },
  { key: 'm', name: '小三', suffix: 'm', intervals: [0, 3, 7] },
  { key: '7', name: '属七', suffix: '7', intervals: [0, 4, 7, 10] },
  { key: 'maj7', name: '大七', suffix: 'maj7', intervals: [0, 4, 7, 11] },
  { key: 'm7', name: '小七', suffix: 'm7', intervals: [0, 3, 7, 10] },
  { key: 'dim', name: '减三', suffix: 'dim', intervals: [0, 3, 6] },
  { key: 'aug', name: '增三', suffix: 'aug', intervals: [0, 4, 8] },
  { key: 'sus4', name: '挂四', suffix: 'sus4', intervals: [0, 5, 7] }
];

// 和弦后缀 → 音程（用于变调工具解析输入）
var SUFFIX_INTERVALS = {
  '': null,
  m: [0, 3, 7],
  '7': [0, 4, 7, 10],
  maj7: [0, 4, 7, 11],
  M7: [0, 4, 7, 11],
  m7: [0, 3, 7, 10],
  dim: [0, 3, 6],
  dim7: [0, 3, 6, 9],
  m7b5: [0, 3, 6, 10],
  aug: [0, 4, 8],
  sus4: [0, 5, 7],
  sus2: [0, 2, 7]
};

// 五度圈 12 调（按纯五度顺时针排列，C 在顶部）
var CIRCLE_KEYS = [
  { pc: 0, letter: 'C', name: 'C', sigText: '无升降', minor: 'Am', useFlat: false },
  { pc: 7, letter: 'G', name: 'G', sigText: '1♯', minor: 'Em', useFlat: false },
  { pc: 2, letter: 'D', name: 'D', sigText: '2♯', minor: 'Bm', useFlat: false },
  { pc: 9, letter: 'A', name: 'A', sigText: '3♯', minor: 'F#m', useFlat: false },
  { pc: 4, letter: 'E', name: 'E', sigText: '4♯', minor: 'C#m', useFlat: false },
  { pc: 11, letter: 'B', name: 'B', sigText: '5♯', minor: 'G#m', useFlat: false },
  { pc: 6, letter: 'F', name: 'F♯', sigText: '6♯', minor: 'D#m', useFlat: false, alias: 'G♭' },
  { pc: 1, letter: 'D', name: 'D♭', sigText: '5♭', minor: 'Bbm', useFlat: true },
  { pc: 8, letter: 'A', name: 'A♭', sigText: '4♭', minor: 'Fm', useFlat: true },
  { pc: 3, letter: 'E', name: 'E♭', sigText: '3♭', minor: 'Cm', useFlat: true },
  { pc: 10, letter: 'B', name: 'B♭', sigText: '2♭', minor: 'Gm', useFlat: true },
  { pc: 5, letter: 'F', name: 'F', sigText: '1♭', minor: 'Dm', useFlat: true }
];

var LETTERS = ['C', 'D', 'E', 'F', 'G', 'A', 'B'];
var LETTER_PC = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

function accSymbol(acc) {
  return acc > 0 ? '♯' : acc < 0 ? '♭' : '';
}

function noteName(pc, useFlat) {
  var p = ((pc % 12) + 12) % 12;
  return (useFlat ? NOTE_FLAT : NOTE_SHARP)[p];
}

// 大调音阶音名（按调性正确拼写，如 F 大调含 B♭、F♯ 大调含 E♯）
function majorScaleNames(key) {
  var lIdx = LETTERS.indexOf(key.letter);
  return MAJOR_INTERVALS.map(function (iv, d) {
    var letter = LETTERS[(lIdx + d) % 7];
    var targetPc = (key.pc + iv) % 12;
    var diff = targetPc - LETTER_PC[letter];
    if (diff > 6) diff -= 12;
    if (diff < -6) diff += 12;
    return letter + accSymbol(diff);
  });
}

function chordIntervals(qual) {
  for (var i = 0; i < CHORD_TYPES.length; i++) {
    if (CHORD_TYPES[i].key === qual) return CHORD_TYPES[i].intervals;
  }
  return [0, 4, 7];
}

function chordName(rootPc, qual, useFlat) {
  var suffix = '';
  for (var i = 0; i < CHORD_TYPES.length; i++) {
    if (CHORD_TYPES[i].key === qual) suffix = CHORD_TYPES[i].suffix;
  }
  return noteName(rootPc, useFlat) + suffix;
}

module.exports = {
  NOTE_SHARP: NOTE_SHARP,
  NOTE_FLAT: NOTE_FLAT,
  MAJOR_INTERVALS: MAJOR_INTERVALS,
  CHORD_TYPES: CHORD_TYPES,
  SUFFIX_INTERVALS: SUFFIX_INTERVALS,
  CIRCLE_KEYS: CIRCLE_KEYS,
  LETTERS: LETTERS,
  LETTER_PC: LETTER_PC,
  noteName: noteName,
  majorScaleNames: majorScaleNames,
  chordIntervals: chordIntervals,
  chordName: chordName
};

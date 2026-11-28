const nav = require('../../utils/nav');
const theory = require('../../utils/theory');
const play = require('../../utils/play');

const ROOTS = theory.NOTE_SHARP.map(function (name, pc) {
  return { pc: pc, name: name.replace('#', '♯') };
});

const WHITE_MIDIS = [60, 62, 64, 65, 67, 69, 71, 72, 74, 76, 77, 79, 81, 83];
const WHITE_NAMES = ['C4', 'D4', 'E4', 'F4', 'G4', 'A4', 'B4', 'C5', 'D5', 'E5', 'F5', 'G5', 'A5', 'B5'];
const BLACK_DEFS = [
  { midi: 61, name: 'C♯', after: 0 },
  { midi: 63, name: 'D♯', after: 1 },
  { midi: 66, name: 'F♯', after: 3 },
  { midi: 68, name: 'G♯', after: 4 },
  { midi: 70, name: 'A♯', after: 5 },
  { midi: 73, name: 'C♯', after: 7 },
  { midi: 75, name: 'D♯', after: 8 },
  { midi: 78, name: 'F♯', after: 10 },
  { midi: 80, name: 'G♯', after: 11 },
  { midi: 82, name: 'A♯', after: 12 }
];

function buildChord(rootPc, typeKey) {
  const type = theory.CHORD_TYPES.find(function (t) { return t.key === typeKey; }) || theory.CHORD_TYPES[0];
  return {
    name: theory.noteName(rootPc) + type.suffix,
    notesText: type.intervals.map(function (iv) { return theory.noteName(rootPc + iv); }).join(' '),
    midis: type.intervals.map(function (iv) { return 60 + rootPc + iv; }),
    rootMidi: 60 + rootPc
  };
}

function buildKeyboard(chord) {
  const whiteW = 100 / WHITE_MIDIS.length;
  const blackW = whiteW * 0.62;
  return {
    whites: WHITE_MIDIS.map(function (midi, i) {
      return {
        midi: midi,
        name: WHITE_NAMES[i],
        tone: chord.midis.indexOf(midi) >= 0,
        root: midi === chord.rootMidi
      };
    }),
    blacks: BLACK_DEFS.map(function (d) {
      return {
        midi: d.midi,
        name: d.name,
        leftPct: ((d.after + 1) * whiteW - blackW / 2).toFixed(2),
        tone: chord.midis.indexOf(d.midi) >= 0,
        root: d.midi === chord.rootMidi
      };
    })
  };
}

Page({
  data: {
    navTop: 0,
    navRowHeight: 44,
    navRight: 104,
    bodyGap: 32,
    roots: [],
    types: [],
    chord: null,
    whites: [],
    blacks: []
  },

  onLoad() {
    const m = nav.getNavMetrics(44, 32);
    const chord = buildChord(0, 'maj');
    this.setData({
      navTop: m.navTop,
      navRowHeight: m.navRowHeight,
      navRight: m.navRight,
      bodyGap: m.bodyGap,
      roots: ROOTS.map(function (r, i) { return { pc: r.pc, name: r.name, selected: i === 0 }; }),
      types: theory.CHORD_TYPES.map(function (t, i) { return { key: t.key, name: t.name, selected: i === 0 }; }),
      chord: chord,
      whites: buildKeyboard(chord).whites,
      blacks: buildKeyboard(chord).blacks
    });
  },

  onShow() {
    wx.hideShareMenu({ menus: ['shareTimeline'] });
  },

  onBack() {
    wx.navigateBack({ fail: () => wx.reLaunch({ url: '/pages/index/index' }) });
  },

  applyChord(rootPc, typeKey) {
    const chord = buildChord(rootPc, typeKey);
    const kb = buildKeyboard(chord);
    this.setData({
      roots: this.data.roots.map(function (r) { return { pc: r.pc, name: r.name, selected: r.pc === rootPc }; }),
      types: this.data.types.map(function (t) { return { key: t.key, name: t.name, selected: t.key === typeKey }; }),
      chord: chord,
      whites: kb.whites,
      blacks: kb.blacks
    });
  },

  onRootTap(e) {
    this.applyChord(Number(e.currentTarget.dataset.pc), this.data.types.find(function (t) { return t.selected; }).key);
  },

  onTypeTap(e) {
    this.applyChord(this.data.roots.find(function (r) { return r.selected; }).pc, e.currentTarget.dataset.key);
  },

  onKeyTap(e) {
    play.playNote(Number(e.currentTarget.dataset.midi), 1.2, 0.5);
  },

  onPlayChord() {
    play.playChord(this.data.chord.midis);
  }
});

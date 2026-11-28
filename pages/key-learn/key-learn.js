const nav = require('../../utils/nav');
const notes = require('../../utils/notes');
const { getSharedEngine } = require('../../lib/mt-synth/index');

const audio = getSharedEngine();
const BELL_BASE_HZ = 880;

// 主键盘：C4–C6，15 白键 + 10 黑键
const WHITE_MIDIS = [60, 62, 64, 65, 67, 69, 71, 72, 74, 76, 77, 79, 81, 83, 84];
const WHITE_NAMES = ['C4', 'D4', 'E4', 'F4', 'G4', 'A4', 'B4', 'C5', 'D5', 'E5', 'F5', 'G5', 'A5', 'B5', 'C6'];
const BLACK_DEFS = [
  { midi: 61, name: 'C#', after: 0 },
  { midi: 63, name: 'D#', after: 1 },
  { midi: 66, name: 'F#', after: 3 },
  { midi: 68, name: 'G#', after: 4 },
  { midi: 70, name: 'A#', after: 5 },
  { midi: 73, name: 'C#', after: 7 },
  { midi: 75, name: 'D#', after: 8 },
  { midi: 78, name: 'F#', after: 10 },
  { midi: 80, name: 'G#', after: 11 },
  { midi: 82, name: 'A#', after: 12 }
];

// 一个八度的教学示意图（C4–B4）
const OCT_WHITE_NAMES = ['C', 'D', 'E', 'F', 'G', 'A', 'B'];
const OCT_WHITE_MIDIS = [60, 62, 64, 65, 67, 69, 71];
const OCT_BLACK_DEFS = [
  { midi: 61, name: 'C#', after: 0 },
  { midi: 63, name: 'D#', after: 1 },
  { midi: 66, name: 'F#', after: 3 },
  { midi: 68, name: 'G#', after: 4 },
  { midi: 70, name: 'A#', after: 5 }
];

const SOLFEGE = { 0: 'do', 2: 're', 4: 'mi', 5: 'fa', 7: 'sol', 9: 'la', 11: 'si' };
// 半音 → 本音级（黑键按下方白键定位）：C C# D D# E F F# G G# A A# B
const PC_TO_DIA = [0, 0, 1, 1, 2, 3, 3, 4, 4, 5, 5, 6];

// 五线谱几何（px）：E4（下加一线以下第一间…即第一线）为基准 step 0
const HALF_STEP = 5;
const STEP0_Y = 84;

function staffStep(midi) {
  const octave = Math.floor(midi / 12) - 1;
  const dia = PC_TO_DIA[midi % 12];
  return (octave - 4) * 7 + (dia - 2);
}

function noteInfo(midi) {
  const pc = midi % 12;
  const isBlack = SOLFEGE[pc] == null;
  const naturalPc = isBlack ? pc - 1 : pc;
  const step = staffStep(midi);
  const ledgers = [];
  if (step <= -2) ledgers.push(STEP0_Y - (-2) * HALF_STEP);
  for (let s = 10; s <= step; s += 2) ledgers.push(STEP0_Y - s * HALF_STEP);
  return {
    name: notes.midiToName(midi),
    solfege: SOLFEGE[naturalPc] + (isBlack ? '#' : ''),
    hz: notes.formatHz(midi),
    noteY: STEP0_Y - step * HALF_STEP,
    ledgers: ledgers
  };
}

const STAFF_LINES = [0, 2, 4, 6, 8].map((s) => STEP0_Y - s * HALF_STEP);

function buildMainKeys() {
  const whiteW = 100 / WHITE_MIDIS.length;
  const blackW = whiteW * 0.62;
  return {
    whites: WHITE_MIDIS.map((midi, i) => ({ midi: midi, name: WHITE_NAMES[i] })),
    blacks: BLACK_DEFS.map((d) => ({
      midi: d.midi,
      name: d.name,
      leftPct: ((d.after + 1) * whiteW - blackW / 2).toFixed(2)
    }))
  };
}

function buildOctaveDiagram() {
  const whiteW = 100 / OCT_WHITE_MIDIS.length;
  const blackW = whiteW * 0.6;
  return {
    whites: OCT_WHITE_MIDIS.map((midi, i) => ({ midi: midi, name: OCT_WHITE_NAMES[i] })),
    blacks: OCT_BLACK_DEFS.map((d) => ({
      midi: d.midi,
      name: d.name,
      leftPct: ((d.after + 1) * whiteW - blackW / 2).toFixed(2)
    }))
  };
}

Page({
  data: {
    navTop: 0,
    navRowHeight: 44,
    navRight: 104,
    bodyGap: 32,
    whites: [],
    blacks: [],
    octDiagram: { whites: [], blacks: [] },
    staffLines: STAFF_LINES,
    current: noteInfo(60),
    activeMidi: 60
  },

  _octaveTimer: null,

  onLoad() {
    const m = nav.getNavMetrics(44, 32);
    const keys = buildMainKeys();
    this.setData({
      navTop: m.navTop,
      navRowHeight: m.navRowHeight,
      navRight: m.navRight,
      bodyGap: m.bodyGap,
      whites: keys.whites,
      blacks: keys.blacks,
      octDiagram: buildOctaveDiagram()
    });
  },

  onShow() {
    wx.hideShareMenu({ menus: ['shareTimeline'] });
  },

  onUnload() {
    if (this._octaveTimer) clearTimeout(this._octaveTimer);
  },

  playNote(midi) {
    audio.unlock().then(() => {
      audio.playSfx({
        preset: 'bell',
        pitch: notes.midiToHz(midi) / BELL_BASE_HZ,
        duration: 1.4,
        gain: 0.5
      });
    });
  },

  onKeyTap(e) {
    const midi = e.currentTarget.dataset.midi;
    this.playNote(midi);
    this.setData({ activeMidi: midi, current: noteInfo(midi) });
  },

  onPlayOctave() {
    if (this._octaveTimer) clearTimeout(this._octaveTimer);
    this.playNote(60);
    this.setData({ activeMidi: 60, current: noteInfo(60) });
    this._octaveTimer = setTimeout(() => {
      this.playNote(72);
      this.setData({ activeMidi: 72, current: noteInfo(72) });
    }, 700);
  },

  onBack() {
    wx.navigateBack({
      fail: () => wx.reLaunch({ url: '/pages/index/index' })
    });
  }
});

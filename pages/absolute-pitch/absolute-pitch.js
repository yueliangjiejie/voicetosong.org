const nav = require('../../utils/nav');
const notes = require('../../utils/notes');
const service = require('../../services/training-service');
const { getSharedEngine } = require('../../lib/mt-synth/index');

const audio = getSharedEngine();
const BELL_BASE_HZ = 880;
const TOTAL_Q = 10;

// 一个八度内的 12 个半音
const NOTE_POOL = [60, 61, 62, 63, 64, 65, 66, 67, 68, 69, 70, 71];
const WHITE_MIDIS = [60, 62, 64, 65, 67, 69, 71];
const WHITE_NAMES = ['C', 'D', 'E', 'F', 'G', 'A', 'B'];
const BLACK_DEFS = [
  { midi: 61, name: 'C#', after: 0 },
  { midi: 63, name: 'D#', after: 1 },
  { midi: 66, name: 'F#', after: 3 },
  { midi: 68, name: 'G#', after: 4 },
  { midi: 70, name: 'A#', after: 5 }
];

function ratingFor(score) {
  if (score === 10) return '惊人的绝对音感！';
  if (score >= 8) return '音感相当出色';
  if (score >= 6) return '耳朵很灵，继续打磨';
  if (score >= 4) return '已有基础，多听多练';
  return '慢慢来，从熟悉的音阶开始';
}

function buildKeys() {
  const whiteW = 100 / WHITE_MIDIS.length;
  const blackW = whiteW * 0.62;
  const whites = WHITE_MIDIS.map((midi, i) => ({ midi: midi, name: WHITE_NAMES[i] }));
  const blacks = BLACK_DEFS.map((d) => ({
    midi: d.midi,
    name: d.name,
    leftPct: ((d.after + 1) * whiteW - blackW / 2).toFixed(2)
  }));
  return { whites: whites, blacks: blacks };
}

Page({
  data: {
    navTop: 0,
    navRowHeight: 44,
    navRight: 104,
    bodyTop: 80,
    bodyGap: 32,
    phase: 'setup', // setup | quiz | result
    qIndex: 0,
    totalQ: TOTAL_Q,
    score: 0,
    questionName: '',
    stateMap: {},
    feedback: null,
    playing: false,
    result: null,
    saving: false,
    saved: false
  },

  _questionMidi: 0,
  _prevMidi: -1,
  _answerTimer: null,

  onLoad() {
    const m = nav.getNavMetrics(44, 32);
    const keys = buildKeys();
    this.setData({
      navTop: m.navTop,
      navRowHeight: m.navRowHeight,
      navRight: m.navRight,
      bodyTop: m.bodyTop,
      bodyGap: m.bodyGap,
      whites: keys.whites,
      blacks: keys.blacks
    });
  },

  onShow() {
    wx.hideShareMenu({ menus: ['shareTimeline'] });
  },

  onUnload() {
    if (this._answerTimer) clearTimeout(this._answerTimer);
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

  onReplay() {
    if (this.data.phase !== 'quiz' || this.data.feedback) return;
    this.playNote(this._questionMidi);
  },

  // ---------- 出题 ----------

  nextQuestion() {
    const qIndex = this.data.qIndex;
    if (qIndex >= TOTAL_Q) {
      this.finish();
      return;
    }
    let midi = NOTE_POOL[Math.floor(Math.random() * NOTE_POOL.length)];
    if (midi === this._prevMidi) {
      midi = NOTE_POOL[(NOTE_POOL.indexOf(midi) + 1) % NOTE_POOL.length];
    }
    this._prevMidi = midi;
    this._questionMidi = midi;
    this.setData({
      qIndex: qIndex + 1,
      questionName: notes.midiToName(midi),
      stateMap: {},
      feedback: null
    });
    this.playNote(midi);
  },

  onStart() {
    this.setData({ phase: 'quiz', qIndex: 0, score: 0, result: null, saved: false, saving: false });
    this._prevMidi = -1;
    this.nextQuestion();
  },

  // ---------- 作答 ----------

  onKeyTap(e) {
    if (this.data.phase !== 'quiz' || this.data.feedback) return;
    const midi = e.currentTarget.dataset.midi;
    const correct = midi === this._questionMidi;
    const score = this.data.score + (correct ? 1 : 0);
    const stateMap = {};
    stateMap[midi] = correct ? 'good' : 'bad';
    if (!correct) stateMap[this._questionMidi] = 'hint';
    this.setData({
      score: score,
      stateMap: stateMap,
      feedback: { answerMidi: midi, correctMidi: this._questionMidi, correct: correct },
      feedbackText: correct ? '答对了！' : '不对，正确答案已高亮'
    });
    audio.playSfx({ preset: correct ? 'success' : 'error' });
    if (this._answerTimer) clearTimeout(this._answerTimer);
    this._answerTimer = setTimeout(() => {
      this.nextQuestion();
    }, 1000);
  },

  // ---------- 结果 ----------

  finish() {
    const score = this.data.score;
    this.setData({
      phase: 'result',
      result: {
        score: score,
        total: TOTAL_Q,
        rating: ratingFor(score),
        dateText: notes.todayText()
      },
      saving: false,
      saved: false
    });
    this.saveResult(score);
  },

  saveResult(score) {
    this.setData({ saving: true });
    service.addRecord({
      type: 'absolute',
      score: score,
      scoreText: '答对 ' + score + '/' + TOTAL_Q,
      testDate: notes.todayText()
    }).then(() => {
      this.setData({ saving: false, saved: true });
    }).catch(() => {
      this.setData({ saving: false });
      wx.showToast({ title: '成绩保存失败', icon: 'none' });
    });
  },

  onRestart() {
    this.setData({ phase: 'setup' });
  },

  onBack() {
    wx.navigateBack({
      fail: () => wx.reLaunch({ url: '/pages/index/index' })
    });
  }
});

const nav = require('../../utils/nav');
const notes = require('../../utils/notes');
const service = require('../../services/training-service');
const { getSharedEngine } = require('../../lib/mt-synth/index');

const audio = getSharedEngine();
const BELL_BASE_HZ = 880;
const TOTAL_Q = 12;
const GAP_MS = 750;

const INTERVAL_NAMES = {
  1: '小二度', 2: '大二度', 3: '小三度', 4: '大三度', 5: '纯四度',
  6: '增四度', 7: '纯五度', 8: '小六度', 9: '大六度', 10: '小七度',
  11: '大七度', 12: '纯八度'
};

// 逐级加难：每 3 题升一关，音程种类逐步增多
const LEVEL_POOLS = [
  [12, 7, 4, 3],
  [12, 7, 4, 3, 5, 2],
  [12, 7, 4, 3, 5, 2, 9, 8],
  [12, 7, 4, 3, 5, 2, 9, 8, 1, 6]
];

function shuffle(arr) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const t = a[i]; a[i] = a[j]; a[j] = t;
  }
  return a;
}

function buildQuestion(qIndex) {
  const level = Math.min(LEVEL_POOLS.length, Math.floor(qIndex / 3) + 1);
  const pool = LEVEL_POOLS[level - 1];
  const interval = pool[Math.floor(Math.random() * pool.length)];
  const root = 60 + Math.floor(Math.random() * 8); // C4 – G4
  const answer = INTERVAL_NAMES[interval];
  const distractors = shuffle(pool.filter((s) => s !== interval).map((s) => INTERVAL_NAMES[s])).slice(0, 3);
  return {
    level: level,
    root: root,
    interval: interval,
    answer: answer,
    options: shuffle([answer].concat(distractors))
  };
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
    level: 1,
    score: 0,
    options: [],
    optionStates: [],
    feedback: null,
    feedbackText: '',
    playing: false,
    result: null,
    saving: false,
    saved: false
  },

  _question: null,
  _answerTimer: null,
  _gapTimer: null,

  onLoad() {
    const m = nav.getNavMetrics(44, 32);
    this.setData({
      navTop: m.navTop,
      navRowHeight: m.navRowHeight,
      navRight: m.navRight,
      bodyTop: m.bodyTop,
      bodyGap: m.bodyGap
    });
  },

  onShow() {
    wx.hideShareMenu({ menus: ['shareTimeline'] });
  },

  onUnload() {
    if (this._answerTimer) clearTimeout(this._answerTimer);
    if (this._gapTimer) clearTimeout(this._gapTimer);
  },

  playNote(midi) {
    audio.unlock().then(() => {
      audio.playSfx({
        preset: 'bell',
        pitch: notes.midiToHz(midi) / BELL_BASE_HZ,
        duration: 1.1,
        gain: 0.5
      });
    });
  },

  playInterval() {
    const q = this._question;
    if (!q) return;
    this.playNote(q.root);
    if (this._gapTimer) clearTimeout(this._gapTimer);
    this._gapTimer = setTimeout(() => {
      this.playNote(q.root + q.interval);
    }, GAP_MS);
  },

  onReplay() {
    if (this.data.phase !== 'quiz' || this.data.feedback) return;
    this.playInterval();
  },

  // ---------- 出题 ----------

  nextQuestion() {
    const qIndex = this.data.qIndex;
    if (qIndex >= TOTAL_Q) {
      this.finish();
      return;
    }
    const q = buildQuestion(qIndex);
    this._question = q;
    this.setData({
      qIndex: qIndex + 1,
      level: q.level,
      options: q.options,
      optionStates: q.options.map(() => ''),
      feedback: null,
      feedbackText: ''
    });
    this.playInterval();
  },

  onStart() {
    this.setData({ phase: 'quiz', qIndex: 0, score: 0, result: null, saved: false, saving: false });
    this.nextQuestion();
  },

  // ---------- 作答 ----------

  onOptionTap(e) {
    if (this.data.phase !== 'quiz' || this.data.feedback) return;
    const picked = e.currentTarget.dataset.option;
    const q = this._question;
    const correct = picked === q.answer;
    const score = this.data.score + (correct ? 1 : 0);
    const optionStates = this.data.options.map((opt) => {
      if (opt === picked) return correct ? 'good' : 'bad';
      if (!correct && opt === q.answer) return 'hint';
      return '';
    });
    this.setData({
      score: score,
      optionStates: optionStates,
      feedback: { picked: picked, answer: q.answer, correct: correct },
      feedbackText: correct ? '答对了！' : '正确答案是 ' + q.answer
    });
    audio.playSfx({ preset: correct ? 'success' : 'error' });
    if (this._answerTimer) clearTimeout(this._answerTimer);
    this._answerTimer = setTimeout(() => {
      this.nextQuestion();
    }, 1100);
  },

  // ---------- 结果 ----------

  finish() {
    const score = this.data.score;
    this.setData({
      phase: 'result',
      result: {
        score: score,
        total: TOTAL_Q,
        scoreText: '答对 ' + score + '/' + TOTAL_Q,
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
      type: 'interval',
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

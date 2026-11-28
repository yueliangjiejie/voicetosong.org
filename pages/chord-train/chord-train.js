const nav = require('../../utils/nav');
const notes = require('../../utils/notes');
const service = require('../../services/training-service');
const { getSharedEngine } = require('../../lib/mt-synth/index');

const audio = getSharedEngine();
const BELL_BASE_HZ = 880;
const TOTAL_Q = 10;

function buildQuestion() {
  const isMajor = Math.random() < 0.5;
  const root = 60 + Math.floor(Math.random() * 8); // C4 – G4
  const third = isMajor ? 4 : 3;
  const midis = [root, root + third, root + 7];
  return {
    isMajor: isMajor,
    root: root,
    midis: midis,
    names: midis.map(notes.midiToName)
  };
}

function ratingFor(score) {
  if (score >= 9) {
    return { title: '音感出色', desc: '明暗辨别非常敏锐，可以尝试听更复杂的和弦色彩了。' };
  }
  if (score >= 7) {
    return { title: '表现良好', desc: '大多数和弦都能听出色彩，再练几轮会更稳。' };
  }
  if (score >= 5) {
    return { title: '基本掌握', desc: '能分辨一部分和弦，多听多对比大三和小三的色彩差异。' };
  }
  return { title: '继续练习', desc: '放慢速度多听几个和弦，感受根音到三音的大三度与小三度。' };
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
    optionStates: ['', ''],
    feedback: null,
    feedbackText: '',
    playing: false,
    result: null,
    saving: false,
    saved: false
  },

  _question: null,
  _answerTimer: null,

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
  },

  playChord(midis) {
    audio.unlock().then(() => {
      midis.forEach((midi) => {
        audio.playSfx({
          preset: 'bell',
          pitch: notes.midiToHz(midi) / BELL_BASE_HZ,
          duration: 1.1,
          gain: 0.35
        });
      });
    });
  },

  onReplay() {
    if (this.data.phase !== 'quiz' || this.data.feedback) return;
    if (this._question) this.playChord(this._question.midis);
  },

  // ---------- 出题 ----------

  nextQuestion() {
    const qIndex = this.data.qIndex;
    if (qIndex >= TOTAL_Q) {
      this.finish();
      return;
    }
    const q = buildQuestion();
    this._question = q;
    this.setData({
      qIndex: qIndex + 1,
      optionStates: ['', ''],
      feedback: null,
      feedbackText: ''
    });
    this.playChord(q.midis);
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
    const correct = (picked === 'major') === q.isMajor;
    const score = this.data.score + (correct ? 1 : 0);
    const pickedIdx = picked === 'major' ? 0 : 1;
    const answerIdx = q.isMajor ? 0 : 1;
    const optionStates = ['', ''];
    optionStates[pickedIdx] = correct ? 'good' : 'bad';
    if (!correct) optionStates[answerIdx] = 'hint';
    const qualityText = q.isMajor ? '大三和弦' : '小三和弦';
    const colorText = q.isMajor ? '色彩明亮' : '色彩暗淡';
    const namesText = q.names.join('–');
    if (!this._reviewLines) this._reviewLines = [];
    this._reviewLines.push({ text: '第' + this.data.qIndex + '题 · ' + qualityText + ' ' + namesText, correct: correct });
    this.setData({
      score: score,
      optionStates: optionStates,
      feedback: { correct: correct },
      feedbackText: (correct ? '答对了！' : '答错了，') + '这是' + qualityText + '（' + namesText + '），' + colorText
    });
    audio.playSfx({ preset: correct ? 'success' : 'error' });
    if (this._answerTimer) clearTimeout(this._answerTimer);
    this._answerTimer = setTimeout(() => {
      this.nextQuestion();
    }, 1400);
  },

  // ---------- 结果 ----------

  finish() {
    const score = this.data.score;
    const rating = ratingFor(score);
    const review = (this._reviewLines || []).slice();
    this.setData({
      phase: 'result',
      result: {
        score: score,
        total: TOTAL_Q,
        scoreText: '答对 ' + score + '/' + TOTAL_Q,
        rating: rating,
        review: review,
        dateText: notes.todayText()
      },
      saving: false,
      saved: false
    });
    this.saveResult(score, rating, review);
  },

  saveResult(score, rating, review) {
    this.setData({ saving: true });
    service.addRecord({
      type: 'chord',
      score: score,
      scoreText: '答对 ' + score + '/' + TOTAL_Q,
      testDate: notes.todayText(),
      detail: ['评级：' + rating.title].concat(review.map((r) => r.text + (r.correct ? ' 答对' : ' 答错')).slice(0, 5))
    }).then(() => {
      this.setData({ saving: false, saved: true });
    }).catch(() => {
      this.setData({ saving: false });
      wx.showToast({ title: '成绩保存失败', icon: 'none' });
    });
  },

  onRestart() {
    this._reviewLines = [];
    this.setData({ phase: 'setup' });
  },

  onBack() {
    wx.navigateBack({
      fail: () => wx.reLaunch({ url: '/pages/index/index' })
    });
  }
});

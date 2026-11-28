const nav = require('../../utils/nav');
const notes = require('../../utils/notes');
const service = require('../../services/training-service');
const { getSharedEngine } = require('../../lib/mt-synth/index');

const audio = getSharedEngine();
const BPM = 80;
const BEAT_MS = 60000 / BPM; // 750ms
const HIT_MS = 160;          // 判定命中的偏差窗口
const WINDOW_MS = 300;       // 超出此窗口视为多打

// 由易到难的节奏型（4/4 拍，单位为拍）
const PATTERNS = [
  { name: '四分音符', beats: [0, 1, 2, 3] },
  { name: '长音组合', beats: [0, 2, 3] },
  { name: '八分音符', beats: [0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5] },
  { name: '附点节奏', beats: [0, 1.5, 2, 3.5] },
  { name: '切分节奏', beats: [0.5, 1, 2, 3.5] },
  { name: '综合节奏', beats: [0, 0.5, 1, 2, 2.5, 3.5] }
];

function buildGrid(beats) {
  const cells = [];
  for (let i = 0; i < 8; i++) {
    cells.push({ on: beats.indexOf(i * 0.5) >= 0 });
  }
  return cells;
}

Page({
  data: {
    navTop: 0,
    navRowHeight: 44,
    navRight: 104,
    bodyTop: 80,
    bodyGap: 32,
    phase: 'setup', // setup | tapping | review | done
    patternIndex: 0,
    patternName: PATTERNS[0].name,
    totalPatterns: PATTERNS.length,
    gridCells: buildGrid(PATTERNS[0].beats),
    activeCell: -1,
    busy: false,
    tapCount: 0,
    lastFeedback: null,
    review: null,
    passedCount: 0,
    saving: false,
    saved: false,
    dateText: ''
  },

  _playToken: 0,
  _startAt: 0,
  _onsetMs: [],
  _durMs: 4 * BEAT_MS,
  _taps: [],
  _patternResults: [],
  _saved: false,

  onLoad() {
    const m = nav.getNavMetrics(44, 32);
    this.setData({
      navTop: m.navTop,
      navRowHeight: m.navRowHeight,
      navRight: m.navRight,
      bodyTop: m.bodyTop,
      bodyGap: m.bodyGap,
      dateText: notes.todayText()
    });
  },

  onShow() {
    wx.hideShareMenu({ menus: ['shareTimeline'] });
  },

  onUnload() {
    this._playToken += 1;
    // 中途退出时，已通过的段落成绩仍存入历史
    if (!this._saved && this.data.passedCount > 0) {
      this.saveSession();
    }
  },

  tick() {
    audio.unlock().then(() => {
      audio.playSfx({ preset: 'tick', gain: 0.55 });
    });
  },

  currentPattern() {
    return PATTERNS[this.data.patternIndex];
  },

  applyPattern(index) {
    const p = PATTERNS[index];
    this.setData({
      patternIndex: index,
      patternName: p.name,
      gridCells: buildGrid(p.beats),
      activeCell: -1,
      phase: 'setup',
      busy: false,
      tapCount: 0,
      lastFeedback: null,
      review: null
    });
  },

  // ---------- 听一遍 ----------

  onListen() {
    if (this.data.busy) return;
    const p = this.currentPattern();
    const token = ++this._playToken;
    this.setData({ busy: true });
    p.beats.forEach((beat, i) => {
      setTimeout(() => {
        if (token !== this._playToken) return;
        this.tick();
        this.setData({ activeCell: beat * 2 });
      }, beat * BEAT_MS + 300);
    });
    setTimeout(() => {
      if (token !== this._playToken) return;
      this.setData({ busy: false, activeCell: -1 });
    }, this._durMs + 700);
  },

  // ---------- 跟打 ----------

  onStartTap() {
    if (this.data.busy) return;
    const p = this.currentPattern();
    const token = ++this._playToken;
    this._onsetMs = p.beats.map((b) => b * BEAT_MS);
    this._taps = [];
    this.setData({ phase: 'tapping', tapCount: 0, lastFeedback: null, activeCell: -1 });
    const lead = 500;
    this._startAt = Date.now() + lead;
    p.beats.forEach((beat) => {
      setTimeout(() => {
        if (token !== this._playToken) return;
        this.tick();
        this.setData({ activeCell: beat * 2 });
      }, lead + beat * BEAT_MS);
    });
    setTimeout(() => {
      if (token !== this._playToken) return;
      this.setData({ activeCell: -1 });
      this.evaluate();
    }, lead + this._durMs + 800);
  },

  onTapPad() {
    if (this.data.phase !== 'tapping' || !this._startAt) return;
    const t = Date.now() - this._startAt;
    if (t < -WINDOW_MS || t > this._durMs + WINDOW_MS) return;
    this._taps.push(t);
    let best = null;
    this._onsetMs.forEach((ms) => {
      const d = Math.abs(t - ms);
      if (!best || d < best.d) best = { ms: ms, d: d };
    });
    let text = '';
    let cls = '';
    if (best.d <= HIT_MS) {
      text = '准';
      cls = 'fb-good';
    } else if (best.d <= WINDOW_MS) {
      text = t < best.ms ? '偏早' : '偏晚';
      cls = 'fb-warn';
    } else {
      text = '多打';
      cls = 'fb-bad';
    }
    this.setData({ tapCount: this._taps.length, lastFeedback: { text: text, cls: cls } });
  },

  // ---------- 判定 ----------

  evaluate() {
    const taps = this._taps.slice().sort((a, b) => a - b);
    const used = taps.map(() => false);
    let hits = 0;
    this._onsetMs.forEach((ms) => {
      let bestIdx = -1;
      let bestD = Infinity;
      taps.forEach((t, i) => {
        if (used[i]) return;
        const d = Math.abs(t - ms);
        if (d < bestD) {
          bestD = d;
          bestIdx = i;
        }
      });
      if (bestIdx >= 0 && bestD <= HIT_MS) {
        used[bestIdx] = true;
        hits++;
      }
    });
    let extras = 0;
    taps.forEach((t, i) => {
      if (used[i]) return;
      const near = this._onsetMs.some((ms) => Math.abs(t - ms) <= WINDOW_MS);
      if (!near) extras++;
    });
    const total = this._onsetMs.length;
    const accuracy = Math.round((hits / total) * 100);
    const pass = hits === total && extras === 0;
    const p = this.currentPattern();
    this._patternResults.push({ name: p.name, accuracy: accuracy });
    this.setData({
      phase: 'review',
      busy: false,
      review: { accuracy: accuracy, hits: hits, total: total, extras: extras, pass: pass },
      passedCount: this.data.passedCount + (pass ? 1 : 0)
    });
  },

  onNextPattern() {
    if (this.data.patternIndex + 1 >= PATTERNS.length) {
      this.setData({ phase: 'done' });
      this.saveSession();
      return;
    }
    this.applyPattern(this.data.patternIndex + 1);
  },

  onRetryPattern() {
    this.applyPattern(this.data.patternIndex);
  },

  onRestart() {
    this._playToken += 1;
    this._patternResults = [];
    this._saved = false;
    this.setData({ passedCount: 0, saved: false, saving: false });
    this.applyPattern(0);
  },

  // ---------- 保存成绩 ----------

  saveSession() {
    if (this._saved || this.data.passedCount <= 0) return;
    this._saved = true;
    this.setData({ saving: true });
    service.addRecord({
      type: 'rhythm',
      score: this.data.passedCount,
      scoreText: '通过 ' + this.data.passedCount + '/' + PATTERNS.length + ' 段',
      testDate: notes.todayText(),
      detail: this._patternResults.map((r) => r.name + ' ' + r.accuracy + '%')
    }).then(() => {
      this.setData({ saving: false, saved: true });
    }).catch(() => {
      this.setData({ saving: false });
      wx.showToast({ title: '成绩保存失败', icon: 'none' });
    });
  },

  onBack() {
    wx.navigateBack({
      fail: () => wx.reLaunch({ url: '/pages/index/index' })
    });
  }
});

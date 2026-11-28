const nav = require('../../utils/nav');
const notes = require('../../utils/notes');
const pitch = require('../../utils/pitch');
const service = require('../../services/training-service');
const { getSharedEngine } = require('../../lib/mt-synth/index');

const audio = getSharedEngine();
const BELL_BASE_HZ = 880;
const SAMPLE_RATE = 16000;
const DEMO_MS = 1500;

// 由易到难：示范音逐步变化，容差收紧、保持时长缩短
const LEVELS = [
  { midi: 69, tol: 60, holdMs: 1500 },
  { midi: 72, tol: 55, holdMs: 1500 },
  { midi: 64, tol: 50, holdMs: 1400 },
  { midi: 67, tol: 50, holdMs: 1400 },
  { midi: 74, tol: 45, holdMs: 1300 },
  { midi: 65, tol: 45, holdMs: 1300 },
  { midi: 71, tol: 40, holdMs: 1200 },
  { midi: 81, tol: 40, holdMs: 1200 }
];

function formatCents(cents) {
  const v = Math.round(cents);
  return (v > 0 ? '+' : '') + v;
}

Page({
  data: {
    navTop: 0,
    navRowHeight: 44,
    navRight: 104,
    bodyTop: 80,
    bodyGap: 32,
    phase: 'setup', // setup | singing | finished
    levelNo: 1,
    levelTotal: LEVELS.length,
    targetName: notes.midiToName(LEVELS[0].midi),
    tol: LEVELS[0].tol,
    devText: '—',
    devState: 'none', // none | good | off
    devStateText: '等待你的声音',
    holdPct: 0,
    singHint: '',
    passFlash: false,
    bestText: '',
    result: null,
    saving: false,
    saved: false
  },

  _recorder: null,
  _running: false,
  _levelIndex: 0,
  _passedCount: 0,
  _holdMs: 0,
  _targetHz: 0,
  _demoTimer: null,
  _passTimer: null,
  _elapsedTimer: null,

  onLoad() {
    const m = nav.getNavMetrics(44, 32);
    this.setData({
      navTop: m.navTop,
      navRowHeight: m.navRowHeight,
      navRight: m.navRight,
      bodyTop: m.bodyTop,
      bodyGap: m.bodyGap
    });
    this._recorder = wx.getRecorderManager();
    this._recorder.onFrameRecorded(this.onFrame.bind(this));
    this._recorder.onError(() => {
      if (this._running) {
        this._running = false;
        this.setData({ phase: 'setup' });
        wx.showToast({ title: '录音启动失败，请重试', icon: 'none' });
      }
    });
    this.fetchBest();
  },

  onShow() {
    wx.hideShareMenu({ menus: ['shareTimeline'] });
  },

  onUnload() {
    this._running = false;
    if (this._demoTimer) clearTimeout(this._demoTimer);
    if (this._passTimer) clearTimeout(this._passTimer);
    try { this._recorder.stop(); } catch (_) {}
  },

  fetchBest() {
    service.listRecords(0, 50, 'pitch').then((data) => {
      let best = 0;
      (data.list || []).forEach((r) => {
        if (typeof r.score === 'number' && r.score > best) best = r.score;
      });
      this.setData({ bestText: best > 0 ? '第 ' + best + ' 关' : '' });
    }).catch(() => {});
  },

  // ---------- 起始页 ----------

  onPlayDemo() {
    this.playDemo(LEVELS[this._levelIndex].midi);
  },

  playDemo(midi) {
    audio.unlock().then(() => {
      audio.playSfx({
        preset: 'bell',
        pitch: notes.midiToHz(midi) / BELL_BASE_HZ,
        duration: 1.2,
        gain: 0.5
      });
    });
  },

  onStartLevel() {
    wx.authorize({
      scope: 'scope.record',
      success: () => this.beginLevel(),
      fail: () => {
        wx.showModal({
          title: '需要麦克风权限',
          content: '跟唱训练需要使用麦克风，请在设置中允许后重试',
          confirmText: '去设置',
          success: (r) => {
            if (r.confirm) wx.openSetting();
          }
        });
      }
    });
  },

  beginLevel() {
    const level = LEVELS[this._levelIndex];
    this._holdMs = 0;
    this._targetHz = notes.midiToHz(level.midi);
    this.setData({
      phase: 'singing',
      levelNo: this._levelIndex + 1,
      targetName: notes.midiToName(level.midi),
      tol: level.tol,
      devText: '—',
      devState: 'none',
      devStateText: '正在播放示范音',
      holdPct: 0,
      passFlash: false,
      singHint: '听示范音，然后跟着唱，把音保持住'
    });
    this.playDemo(level.midi);
    if (this._demoTimer) clearTimeout(this._demoTimer);
    this._demoTimer = setTimeout(() => this.beginRecording(), DEMO_MS);
  },

  beginRecording() {
    this._running = true;
    this._recorder.start({
      format: 'pcm',
      sampleRate: SAMPLE_RATE,
      numberOfChannels: 1,
      frameSize: 1024
    });
    this.setData({ devStateText: '跟着唱，尽量唱准并保持' });
  },

  // ---------- 实时判断 ----------

  onFrame(e) {
    if (!this._running) return;
    const buf = e && e.frameBuffer;
    if (!buf || !buf.byteLength) return;
    const samples = new Int16Array(buf);
    const frameMs = (samples.length / SAMPLE_RATE) * 1000;
    const level = LEVELS[this._levelIndex];
    const freq = pitch.detectPitch(samples, SAMPLE_RATE);

    let devText = '—';
    let devState = 'none';
    let devStateText = '没有听到声音';
    if (freq) {
      const cents = 1200 * Math.log2(freq / this._targetHz);
      const good = Math.abs(cents) <= level.tol;
      devText = formatCents(cents);
      devState = good ? 'good' : 'off';
      devStateText = good ? '准了，保持住！' : (cents > 0 ? '偏高了，稍微降一点' : '偏低了，稍微升一点');
      if (good) {
        this._holdMs += frameMs;
      } else {
        this._holdMs = Math.max(0, this._holdMs - frameMs * 2);
      }
    } else {
      this._holdMs = Math.max(0, this._holdMs - frameMs * 2);
    }

    const holdPct = Math.min(100, Math.round((this._holdMs / level.holdMs) * 100));
    this.setData({ devText, devState, devStateText, holdPct });

    if (this._holdMs >= level.holdMs) {
      this.passLevel();
    }
  },

  passLevel() {
    if (!this._running) return;
    this._running = false;
    try { this._recorder.stop(); } catch (_) {}
    audio.playSfx({ preset: 'success' });
    this._passedCount = this._levelIndex + 1;
    if (this._levelIndex + 1 >= LEVELS.length) {
      this.finish();
      return;
    }
    this.setData({ passFlash: true, devStateText: '过关！' });
    if (this._passTimer) clearTimeout(this._passTimer);
    this._passTimer = setTimeout(() => {
      this._levelIndex += 1;
      this.beginLevel();
    }, 1200);
  },

  onEndEarly() {
    if (this._running) {
      this._running = false;
      try { this._recorder.stop(); } catch (_) {}
    }
    if (this._demoTimer) clearTimeout(this._demoTimer);
    this.finish();
  },

  // ---------- 结束与保存 ----------

  finish() {
    const passed = this._passedCount;
    this.setData({
      phase: 'finished',
      saving: false,
      saved: false,
      result: {
        passed: passed,
        total: LEVELS.length,
        scoreText: passed > 0 ? '通过第 ' + passed + ' 关' : '还没有过关',
        dateText: notes.todayText()
      }
    });
    if (passed > 0) {
      this.saveResult(passed);
    }
    this.fetchBest();
  },

  saveResult(passed) {
    this.setData({ saving: true });
    service.addRecord({
      type: 'pitch',
      score: passed,
      scoreText: '通过第 ' + passed + ' 关',
      level: passed,
      testDate: notes.todayText()
    }).then(() => {
      this.setData({ saving: false, saved: true });
    }).catch(() => {
      this.setData({ saving: false });
      wx.showToast({ title: '成绩保存失败', icon: 'none' });
    });
  },

  onRestart() {
    this._levelIndex = 0;
    this._passedCount = 0;
    this._holdMs = 0;
    this.setData({
      phase: 'setup',
      levelNo: 1,
      targetName: notes.midiToName(LEVELS[0].midi),
      tol: LEVELS[0].tol,
      result: null,
      saved: false,
      saving: false
    });
  },

  onBack() {
    wx.navigateBack({
      fail: () => wx.reLaunch({ url: '/pages/index/index' })
    });
  }
});

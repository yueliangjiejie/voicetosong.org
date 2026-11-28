const nav = require('../../utils/nav');
const notes = require('../../utils/notes');
const pitch = require('../../utils/pitch');
const service = require('../../services/training-service');
const icons = require('../../utils/mt-icons');

const SAMPLE_RATE = 16000;
const MAX_MS = 30000;

function median(arr) {
  if (!arr.length) return 0;
  const sorted = arr.slice().sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)];
}

function percentile(arr, p) {
  if (!arr.length) return 0;
  const sorted = arr.slice().sort((a, b) => a - b);
  const idx = Math.min(sorted.length - 1, Math.floor(sorted.length * p));
  return sorted[idx];
}

function clamp01(v) {
  return Math.max(0, Math.min(1, v));
}

// 基于录音帧的实测分析：音准稳定性 / 气息连贯 / 动态爆发
function analyze(frames) {
  const voiced = frames.filter((f) => f.freq);
  if (voiced.length < 5) return null;

  const midis = voiced.map((f) => pitch.freqToMidiFloat(f.freq));
  const medMidi = median(midis);
  let within = 0;
  midis.forEach((m) => {
    if (Math.abs(m - medMidi) <= 0.5) within += 1;
  });
  const stability = within / midis.length;

  const rmss = voiced.map((f) => f.rms);
  const medRms = median(rmss);
  const p90Rms = percentile(rmss, 0.9);
  const dynDb = medRms > 0 ? 20 * Math.log10(Math.max(p90Rms, medRms) / medRms) : 0;
  const power = clamp01(dynDb / 9);

  const breath = clamp01((voiced.length / frames.length) / 0.7);

  const score = Math.max(1, Math.min(10, Math.round(1 + 9 * (0.4 * stability + 0.3 * breath + 0.3 * power))));

  const comments = [];
  if (stability >= 0.75) {
    comments.push('音准很稳，长音控制到位');
  } else if (stability >= 0.45) {
    comments.push('音准基本稳定，个别长音略有晃动');
  } else {
    comments.push('音准起伏偏大，建议多练长音和音阶');
  }
  if (breath >= 0.7) {
    comments.push('气息连贯，乐句保持得不错');
  } else if (breath >= 0.4) {
    comments.push('气息基本够用，乐句间偶有断点');
  } else {
    comments.push('气息支撑不足，试着放慢速度、加深呼吸');
  }
  if (power >= 0.6) {
    comments.push('强弱有变化，声音有爆发力');
  } else if (power >= 0.3) {
    comments.push('动态偏平，可以尝试在强拍加重力度');
  } else {
    comments.push('力度变化较少，试试加入渐强渐弱');
  }

  return {
    score: score,
    stability: Math.round(stability * 100),
    breath: Math.round(breath * 100),
    power: Math.round(power * 100),
    comments: comments
  };
}

function formatDuration(ms) {
  const totalSec = Math.floor(ms / 1000);
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return m + ':' + (s < 10 ? '0' + s : s);
}

Page({
  data: {
    navTop: 0,
    navRowHeight: 44,
    navRight: 104,
    bodyTop: 80,
    bodyGap: 32,
    icons: { mic: icons['brand.mic'] },
    phase: 'setup', // setup | recording | result
    elapsedText: '0:00',
    levelPct: 0,
    result: null,
    saving: false,
    saved: false
  },

  _recorder: null,
  _running: false,
  _frames: [],
  _startTime: 0,
  _elapsedTimer: null,
  _stopTimer: null,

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
    this._recorder.onStop(() => {
      if (this._analyzed) return;
      this._analyzed = true;
      this.evaluate();
    });
    this._recorder.onError(() => {
      if (this._running) {
        this._running = false;
        if (this._elapsedTimer) clearInterval(this._elapsedTimer);
        if (this._stopTimer) clearTimeout(this._stopTimer);
        this.setData({ phase: 'setup', elapsedText: '0:00', levelPct: 0 });
        wx.showToast({ title: '录音启动失败，请重试', icon: 'none' });
      }
    });
  },

  onShow() {
    wx.hideShareMenu({ menus: ['shareTimeline'] });
  },

  onUnload() {
    this._running = false;
    if (this._elapsedTimer) clearInterval(this._elapsedTimer);
    if (this._stopTimer) clearTimeout(this._stopTimer);
    try { this._recorder.stop(); } catch (_) {}
  },

  // ---------- 录音 ----------

  onStart() {
    wx.authorize({
      scope: 'scope.record',
      success: () => this.beginRecording(),
      fail: () => {
        wx.showModal({
          title: '需要麦克风权限',
          content: '嗓音评分需要录一段清唱，请在设置中允许后重试',
          confirmText: '去设置',
          success: (r) => {
            if (r.confirm) wx.openSetting();
          }
        });
      }
    });
  },

  beginRecording() {
    this._running = true;
    this._analyzed = false;
    this._frames = [];
    this._startTime = Date.now();
    this.setData({ phase: 'recording', elapsedText: '0:00', levelPct: 0, result: null, saved: false, saving: false });
    this._recorder.start({
      format: 'pcm',
      sampleRate: SAMPLE_RATE,
      numberOfChannels: 1,
      frameSize: 1024,
      duration: MAX_MS
    });
    this._elapsedTimer = setInterval(() => {
      const elapsed = Date.now() - this._startTime;
      this.setData({ elapsedText: formatDuration(elapsed) });
    }, 250);
    this._stopTimer = setTimeout(() => this.stopRecording(), MAX_MS + 500);
  },

  onFrame(e) {
    if (!this._running) return;
    const buf = e && e.frameBuffer;
    if (!buf || !buf.byteLength) return;
    const samples = new Int16Array(buf);
    let energy = 0;
    for (let i = 0; i < samples.length; i++) {
      energy += samples[i] * samples[i];
    }
    const rms = Math.sqrt(energy / samples.length);
    const freq = pitch.detectPitch(samples, SAMPLE_RATE);
    this._frames.push({ freq: freq, rms: rms });
    this.setData({ levelPct: Math.min(100, Math.round((rms / 8000) * 100)) });
  },

  onStopTap() {
    this.stopRecording();
  },

  stopRecording() {
    if (!this._running) return;
    this._running = false;
    if (this._elapsedTimer) clearInterval(this._elapsedTimer);
    if (this._stopTimer) clearTimeout(this._stopTimer);
    try { this._recorder.stop(); } catch (_) {}
  },

  // ---------- 评分 ----------

  evaluate() {
    const analysis = analyze(this._frames);
    if (!analysis) {
      this.setData({ phase: 'setup', elapsedText: '0:00', levelPct: 0 });
      wx.showToast({ title: '没有听到你的声音，再试一次吧', icon: 'none' });
      return;
    }
    this.setData({
      phase: 'result',
      result: {
        score: analysis.score,
        stability: analysis.stability,
        breath: analysis.breath,
        power: analysis.power,
        comments: analysis.comments,
        dateText: notes.todayText()
      },
      saving: false,
      saved: false
    });
    this.saveResult(analysis.score, analysis.comments);
  },

  saveResult(score, comments) {
    this.setData({ saving: true });
    service.addRecord({
      type: 'voice',
      score: score,
      scoreText: '评分 ' + score + ' 分',
      detail: comments,
      testDate: notes.todayText()
    }).then(() => {
      this.setData({ saving: false, saved: true });
    }).catch(() => {
      this.setData({ saving: false });
      wx.showToast({ title: '成绩保存失败', icon: 'none' });
    });
  },

  onRestart() {
    this.setData({ phase: 'setup', result: null, saved: false, saving: false });
  },

  onBack() {
    wx.navigateBack({
      fail: () => wx.reLaunch({ url: '/pages/index/index' })
    });
  }
});

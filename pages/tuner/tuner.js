const nav = require('../../utils/nav');
const notes = require('../../utils/notes');
const pitchUtil = require('../../utils/pitch');

const SAMPLE_RATE = 16000;
const WAVE_LEN = 96;
const HOLD_MS = 400;
const IDLE_TEXT = '选择目标音后点击开始调音';
const LISTEN_TEXT = '聆听中，请弹奏或哼唱…';

const PRESETS = [
  { key: 'guitar', name: '吉他', notes: [40, 45, 50, 55, 59, 64] },
  { key: 'ukulele', name: '尤克里里', notes: [67, 60, 64, 69] },
  { key: 'piano', name: '钢琴', notes: [60, 61, 62, 63, 64, 65, 66, 67, 68, 69, 70, 71] },
  { key: 'violin', name: '小提琴', notes: [55, 62, 69, 76] },
  { key: 'kalimba', name: '卡林巴', notes: [60, 62, 64, 65, 67, 69, 71, 72] }
];

Page({
  data: {
    navTop: 0,
    navRowHeight: 44,
    navRight: 104,
    bodyGap: 32,
    presets: PRESETS.map(function (p) { return { key: p.key, name: p.name }; }),
    activePreset: 'guitar',
    noteChips: [],
    targetMidi: 40,
    targetName: 'E2',
    targetHz: '82 Hz',
    listening: false,
    hasReading: false,
    detectedName: '—',
    detectedHz: '',
    centsText: '—',
    statusText: IDLE_TEXT,
    needlePct: 50,
    level: 'idle',
    inTune: false
  },

  _recorder: null,
  _listening: false,
  _wave: [],
  _smooth: null,
  _lastFreqAt: 0,
  _ctx: null,
  _cw: 0,
  _ch: 0,

  onLoad() {
    const m = nav.getNavMetrics(44, 32);
    this.setData({
      navTop: m.navTop,
      navRowHeight: m.navRowHeight,
      navRight: m.navRight,
      bodyGap: m.bodyGap
    });
    this.applyPreset('guitar', null);
    this._recorder = wx.getRecorderManager();
    this._recorder.onFrameRecorded(this.onFrame.bind(this));
    this._recorder.onError(() => {
      if (this._listening) this.stopListening('录音启动失败，请重试');
    });
  },

  onReady() {
    this.initCanvas();
  },

  onShow() {
    wx.hideShareMenu({ menus: ['shareTimeline'] });
  },

  onHide() {
    if (this._listening) this.stopListening();
  },

  onUnload() {
    if (this._listening) this.stopListening();
  },

  onBack() {
    wx.navigateBack({ fail: () => wx.reLaunch({ url: '/pages/index/index' }) });
  },

  // ---------- 预设与目标音 ----------

  applyPreset(key, targetMidi) {
    const preset = PRESETS.find((p) => p.key === key) || PRESETS[0];
    const target = targetMidi != null && preset.notes.indexOf(targetMidi) >= 0
      ? targetMidi
      : preset.notes[0];
    this.setData({
      activePreset: preset.key,
      targetMidi: target,
      targetName: notes.midiToName(target),
      targetHz: notes.formatHz(target),
      noteChips: preset.notes.map((m) => ({
        midi: m,
        name: notes.midiToName(m),
        selected: m === target
      }))
    });
    this.resetReading(this.data.listening ? LISTEN_TEXT : IDLE_TEXT);
  },

  onPresetTap(e) {
    const key = e.currentTarget.dataset.key;
    if (key === this.data.activePreset) return;
    this.applyPreset(key, null);
  },

  onNoteTap(e) {
    const midi = Number(e.currentTarget.dataset.midi);
    const preset = PRESETS.find((p) => p.key === this.data.activePreset);
    if (!preset || preset.notes.indexOf(midi) < 0) return;
    this.setData({
      targetMidi: midi,
      targetName: notes.midiToName(midi),
      targetHz: notes.formatHz(midi),
      noteChips: preset.notes.map((m) => ({
        midi: m,
        name: notes.midiToName(m),
        selected: m === midi
      }))
    });
    this.resetReading(this.data.listening ? LISTEN_TEXT : IDLE_TEXT);
  },

  // ---------- 录音与检测 ----------

  onToggle() {
    if (this.data.listening) {
      this.stopListening();
      return;
    }
    wx.authorize({
      scope: 'scope.record',
      success: () => this.beginListening(),
      fail: () => {
        wx.showModal({
          title: '需要麦克风权限',
          content: '调音需要使用麦克风，请在设置中允许后重试',
          confirmText: '去设置',
          success: (r) => {
            if (r.confirm) wx.openSetting();
          }
        });
      }
    });
  },

  beginListening() {
    this._wave = [];
    this._smooth = null;
    this._lastFreqAt = 0;
    this._listening = true;
    this.setData({ listening: true, statusText: LISTEN_TEXT });
    this._recorder.start({
      format: 'pcm',
      sampleRate: SAMPLE_RATE,
      numberOfChannels: 1,
      frameSize: 1024
    });
  },

  stopListening(toast) {
    this._listening = false;
    if (this._recorder) this._recorder.stop();
    this._wave = [];
    this.setData({ listening: false });
    this.resetReading(IDLE_TEXT);
    if (toast) wx.showToast({ title: toast, icon: 'none' });
  },

  onFrame(e) {
    if (!this._listening) return;
    const samples = new Int16Array(e.frameBuffer);
    let peak = 0;
    for (let i = 0; i < samples.length; i++) {
      const a = samples[i] < 0 ? -samples[i] : samples[i];
      if (a > peak) peak = a;
    }
    this._wave.push(Math.min(1, peak / 14000));
    if (this._wave.length > WAVE_LEN) this._wave.shift();

    const freq = pitchUtil.detectPitch(samples, SAMPLE_RATE);
    if (freq != null) {
      this._lastFreqAt = Date.now();
      const midiFloat = pitchUtil.freqToMidiFloat(freq);
      this._smooth = this._smooth == null
        ? midiFloat
        : this._smooth + 0.35 * (midiFloat - this._smooth);
      this.renderReading(this._smooth, freq);
    } else if (this._lastFreqAt > 0 && Date.now() - this._lastFreqAt > HOLD_MS) {
      this.resetReading(LISTEN_TEXT);
    }
    this.drawWave();
  },

  renderReading(midiFloat, freq) {
    const target = this.data.targetMidi;
    const cents = (midiFloat - target) * 100;
    const nearest = Math.round(midiFloat);
    const abs = Math.abs(cents);
    const level = abs <= 5 ? 'fine' : abs <= 15 ? 'close' : 'off';
    let statusText;
    if (nearest !== target) {
      statusText = '听到的是 ' + notes.midiToName(nearest) + '，请弹目标音 ' + this.data.targetName;
    } else if (level === 'fine') {
      statusText = '准了，保持住';
    } else if (cents > 0) {
      statusText = '偏高一点，往下调';
    } else {
      statusText = '偏低一点，往上调';
    }
    this.setData({
      hasReading: true,
      detectedName: notes.midiToName(nearest),
      detectedHz: Math.round(freq) + ' Hz',
      centsText: (cents >= 0 ? '+' : '−') + Math.round(abs),
      needlePct: Math.max(0, Math.min(100, cents + 50)),
      level: level,
      inTune: nearest === target && level === 'fine',
      statusText: statusText
    });
  },

  resetReading(text) {
    this._smooth = null;
    this._lastFreqAt = 0;
    this.setData({
      hasReading: false,
      detectedName: '—',
      detectedHz: '',
      centsText: '—',
      statusText: text,
      needlePct: 50,
      level: 'idle',
      inTune: false
    });
    this.drawWave();
  },

  // ---------- 波形 ----------

  initCanvas() {
    this.createSelectorQuery()
      .select('#waveCanvas')
      .fields({ node: true, size: true })
      .exec((res) => {
        const info = res && res[0];
        if (!info || !info.node) return;
        const win = wx.getWindowInfo ? wx.getWindowInfo() : wx.getSystemInfoSync();
        const dpr = win.pixelRatio || 2;
        const canvas = info.node;
        canvas.width = info.width * dpr;
        canvas.height = info.height * dpr;
        const ctx = canvas.getContext('2d');
        ctx.scale(dpr, dpr);
        this._ctx = ctx;
        this._cw = info.width;
        this._ch = info.height;
        this.drawWave();
      });
  },

  drawWave() {
    const ctx = this._ctx;
    if (!ctx) return;
    const w = this._cw;
    const h = this._ch;
    ctx.clearRect(0, 0, w, h);
    ctx.strokeStyle = 'rgba(138, 165, 196, 0.25)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, h / 2);
    ctx.lineTo(w, h / 2);
    ctx.stroke();
    const n = this._wave.length;
    if (!n) return;
    const barW = w / WAVE_LEN;
    const level = this.data.level;
    ctx.fillStyle = level === 'fine'
      ? '#5FD4A4'
      : level === 'close'
        ? '#F5C36B'
        : level === 'off'
          ? '#8AA5C4'
          : '#3DA9FC';
    for (let i = 0; i < n; i++) {
      const bh = Math.max(2, this._wave[i] * (h - 6));
      const x = w - (n - i) * barW;
      ctx.fillRect(x, (h - bh) / 2, Math.max(1, barW - 1), bh);
    }
  }
});

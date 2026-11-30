const nav = require('../../utils/nav');
const notes = require('../../utils/notes');
const pitchUtil = require('../../utils/pitch');
const play = require('../../utils/play');

const SAMPLE_RATE = 16000;
// frameSize 单位为 KB：4KB ≈ 2048 样本 ≈ 128ms/帧，指针响应及时，模拟器与真机均可正常启动
const FRAME_SIZE_KB = 4;
const START_WATCHDOG_MS = 3000;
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

// 表窗刻度：-50 ～ +50 音分，每 5 音分一格，-50/-25/0/25/50 为主刻度
function buildTicks() {
  const ticks = [];
  for (let c = -50; c <= 50; c += 5) {
    ticks.push({ pos: c + 50, major: c % 25 === 0 });
  }
  return ticks;
}

Page({
  data: {
    navTop: 0,
    navRowHeight: 44,
    navRight: 104,
    bodyGap: 32,
    presets: PRESETS.map(function (p) { return { key: p.key, name: p.name }; }),
    activePreset: 'guitar',
    noteChips: [],
    ticks: buildTicks(),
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
  _smooth: null,
  _lastFreqAt: 0,
  _gotFrame: false,
  _startWatchdog: null,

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
    this._recorder.onError((err) => {
      if (!this._listening) return;
      const msg = (err && err.errMsg) || '未知错误';
      this.stopListening('录音失败：' + msg);
    });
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

  // ---------- 参考音 ----------

  onPlayRef() {
    play.playNote(this.data.targetMidi, 1.6, 0.55);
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
    this._smooth = null;
    this._lastFreqAt = 0;
    this._gotFrame = false;
    this._listening = true;
    this.setData({ listening: true, statusText: LISTEN_TEXT });
    try {
      this._recorder.start({
        format: 'pcm',
        sampleRate: SAMPLE_RATE,
        numberOfChannels: 1,
        frameSize: FRAME_SIZE_KB
      });
    } catch (e) {
      this._listening = false;
      this.setData({ listening: false });
      this.resetReading(IDLE_TEXT);
      wx.showToast({
        title: '录音启动失败：' + ((e && (e.errMsg || e.message)) || '未知错误'),
        icon: 'none',
        duration: 2500
      });
      return;
    }
    // 部分环境 start 不抛错也不回调错误，但始终收不到音频帧，超时给出明确反馈
    this._startWatchdog = setTimeout(() => {
      if (this._listening && !this._gotFrame) {
        this.stopListening('录音启动失败：未收到音频帧，请检查麦克风权限或是否被其他应用占用');
      }
    }, START_WATCHDOG_MS);
  },

  stopListening(toast) {
    this._listening = false;
    if (this._startWatchdog) {
      clearTimeout(this._startWatchdog);
      this._startWatchdog = null;
    }
    if (this._recorder) this._recorder.stop();
    this.setData({ listening: false });
    this.resetReading(IDLE_TEXT);
    if (toast) wx.showToast({ title: toast, icon: 'none', duration: 2500 });
  },

  onFrame(e) {
    if (!this._listening) return;
    this._gotFrame = true;
    if (this._startWatchdog) {
      clearTimeout(this._startWatchdog);
      this._startWatchdog = null;
    }
    const samples = new Int16Array(e.frameBuffer);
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
  },

  renderReading(midiFloat, freq) {
    const target = this.data.targetMidi;
    const cents = (midiFloat - target) * 100;
    const nearest = Math.round(midiFloat);
    const abs = Math.abs(cents);
    const level = abs <= 10 ? 'fine' : abs <= 20 ? 'close' : 'off';
    let statusText;
    if (nearest !== target) {
      statusText = '听到的是 ' + notes.midiToName(nearest) + '，请弹目标音 ' + this.data.targetName;
    } else if (level === 'fine') {
      statusText = '进入绿色区域，准了，保持住';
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
  }
});

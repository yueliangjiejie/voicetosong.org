const nav = require('../../utils/nav');
const notes = require('../../utils/notes');
const pitchUtil = require('../../utils/pitch');

const SAMPLE_RATE = 16000;
const HOLD_MS = 500;
const IDLE_TEXT = '点击开始，对麦克风哼唱或弹奏';
const LISTEN_TEXT = '聆听中…';

Page({
  data: {
    navTop: 0,
    navRowHeight: 44,
    navRight: 104,
    bodyGap: 32,
    listening: false,
    hasReading: false,
    noteName: '—',
    hzText: '—',
    statusText: IDLE_TEXT
  },

  _recorder: null,
  _listening: false,
  _smooth: null,
  _lastFreqAt: 0,

  onLoad() {
    const m = nav.getNavMetrics(44, 32);
    this.setData({
      navTop: m.navTop,
      navRowHeight: m.navRowHeight,
      navRight: m.navRight,
      bodyGap: m.bodyGap
    });
    this._recorder = wx.getRecorderManager();
    this._recorder.onFrameRecorded(this.onFrame.bind(this));
    this._recorder.onError(() => {
      if (this._listening) this.stopListening('录音启动失败，请重试');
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
          content: '音高检测需要使用麦克风，请在设置中允许后重试',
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
    this._smooth = null;
    this._lastFreqAt = 0;
    this.setData({
      listening: false,
      hasReading: false,
      noteName: '—',
      hzText: '—',
      statusText: IDLE_TEXT
    });
    if (toast) wx.showToast({ title: toast, icon: 'none' });
  },

  onFrame(e) {
    if (!this._listening) return;
    const samples = new Int16Array(e.frameBuffer);
    const freq = pitchUtil.detectPitch(samples, SAMPLE_RATE);
    if (freq != null) {
      this._lastFreqAt = Date.now();
      const midiFloat = pitchUtil.freqToMidiFloat(freq);
      this._smooth = this._smooth == null
        ? midiFloat
        : this._smooth + 0.3 * (midiFloat - this._smooth);
      const m = notes.clampMidi(Math.round(this._smooth));
      this.setData({
        hasReading: true,
        noteName: notes.midiToName(m),
        hzText: Math.round(freq) + ' Hz'
      });
    } else if (this._lastFreqAt > 0 && Date.now() - this._lastFreqAt > HOLD_MS) {
      this.setData({
        hasReading: false,
        noteName: '—',
        hzText: '—'
      });
    }
  }
});

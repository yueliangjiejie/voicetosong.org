const nav = require('../../utils/nav');
const { getSharedEngine } = require('../../lib/mt-synth/index');
const tempoService = require('../../services/metronome-service');

const audio = getSharedEngine();

const SIGNATURES = [
  { sig: '2/4', beats: 2 },
  { sig: '3/4', beats: 3 },
  { sig: '4/4', beats: 4 },
  { sig: '6/8', beats: 6 }
];

const MIN_BPM = 30;
const MAX_BPM = 240;

Page({
  data: {
    navTop: 0,
    navRowHeight: 44,
    navRight: 104,
    bodyGap: 32,
    bpm: 100,
    signatures: SIGNATURES.map((s) => s.sig),
    signature: '4/4',
    beatsPerBar: 4,
    accentOn: true,
    playing: false,
    beatIndex: -1,
    dots: [],
    savedTempos: [],
    tempoError: false
  },

  _playing: false,
  _timer: null,
  _beatIndex: 0,
  _anchor: 0,
  _saving: false,

  onLoad() {
    const m = nav.getNavMetrics(44, 32);
    this.setData({
      navTop: m.navTop,
      navRowHeight: m.navRowHeight,
      navRight: m.navRight,
      bodyGap: m.bodyGap
    });
    this.updateDots();
    this.fetchTempos();
  },

  onShow() {
    wx.hideShareMenu({ menus: ['shareTimeline'] });
  },

  onHide() {
    this.stopPlaying();
  },

  onUnload() {
    this.stopPlaying();
  },

  onBack() {
    wx.navigateBack({ fail: () => wx.reLaunch({ url: '/pages/index/index' }) });
  },

  // ---------- 速度 ----------

  setBpm(value) {
    const v = Math.max(MIN_BPM, Math.min(MAX_BPM, Math.round(Number(value) || MIN_BPM)));
    this.setData({ bpm: v });
  },

  onBpmSlide(e) {
    this.setBpm(e.detail.value);
  },

  onBpmMinus() {
    this.setBpm(this.data.bpm - 1);
  },

  onBpmPlus() {
    this.setBpm(this.data.bpm + 1);
  },

  // ---------- 拍号与重拍 ----------

  onSigTap(e) {
    const sig = e.currentTarget.dataset.sig;
    const found = SIGNATURES.find((s) => s.sig === sig);
    if (!found || sig === this.data.signature) return;
    this.setData({ signature: sig, beatsPerBar: found.beats, beatIndex: -1 });
    this.updateDots();
  },

  updateDots() {
    const dots = [];
    for (let i = 0; i < this.data.beatsPerBar; i++) {
      dots.push({ i: i, accent: i === 0 });
    }
    this.setData({ dots: dots });
  },

  onAccentToggle() {
    this.setData({ accentOn: !this.data.accentOn });
  },

  // ---------- 播放 ----------

  onTogglePlay() {
    if (this.data.playing) {
      this.stopPlaying();
    } else {
      this.startPlaying();
    }
  },

  startPlaying() {
    audio.unlock();
    this._playing = true;
    this._beatIndex = 0;
    this._anchor = Date.now() + 350;
    this.setData({ playing: true });
    this.scheduleBeat(350);
  },

  scheduleBeat(delay) {
    this._timer = setTimeout(() => this.onBeat(), delay);
  },

  onBeat() {
    if (!this._playing) return;
    const beatInBar = this._beatIndex % this.data.beatsPerBar;
    const isAccent = this.data.accentOn && beatInBar === 0;
    audio.playSfx({
      preset: 'tick',
      pitch: isAccent ? 1.6 : 1,
      gain: isAccent ? 0.6 : 0.36
    });
    this.setData({ beatIndex: beatInBar });
    this._beatIndex += 1;
    this._anchor += 60000 / this.data.bpm;
    this.scheduleBeat(Math.max(0, this._anchor - Date.now()));
  },

  stopPlaying() {
    this._playing = false;
    if (this._timer) clearTimeout(this._timer);
    this._timer = null;
    if (this.data.playing) {
      this.setData({ playing: false, beatIndex: -1 });
    }
  },

  // ---------- 常用速度 ----------

  fetchTempos() {
    return tempoService.list().then((data) => {
      this.setData({ savedTempos: data.list || [], tempoError: false });
    }).catch(() => {
      this.setData({ tempoError: true });
    });
  },

  onSaveTempo() {
    if (this._saving) return;
    this._saving = true;
    tempoService.add(this.data.bpm).then(() => {
      wx.showToast({ title: '已保存', icon: 'success' });
      return this.fetchTempos();
    }).catch((err) => {
      wx.showToast({ title: (err && err.message) || '保存失败', icon: 'none' });
    }).then(() => {
      this._saving = false;
    });
  },

  onTempoTap(e) {
    this.setBpm(Number(e.currentTarget.dataset.bpm));
  },

  onTempoDelete(e) {
    const id = e.currentTarget.dataset.id;
    if (!id) return;
    tempoService.remove(id).then(() => this.fetchTempos()).catch(() => {
      wx.showToast({ title: '删除失败', icon: 'none' });
    });
  },

  onTempoRetry() {
    this.fetchTempos();
  }
});

const nav = require('../../utils/nav');
const notes = require('../../utils/notes');
const service = require('../../services/training-service');
const { getSharedEngine } = require('../../lib/mt-synth/index');

const audio = getSharedEngine();
const BELL_BASE_HZ = 880;

// 内置音阶：根音 + 音程（含八度重复音）
const SCALES = [
  { key: 'C', name: 'C 大调', root: 60, intervals: [0, 2, 4, 5, 7, 9, 11, 12] },
  { key: 'G', name: 'G 大调', root: 67, intervals: [0, 2, 4, 5, 7, 9, 11, 12] },
  { key: 'D', name: 'D 大调', root: 62, intervals: [0, 2, 4, 6, 7, 9, 11, 12] },
  { key: 'F', name: 'F 大调', root: 65, intervals: [0, 2, 4, 5, 7, 8, 10, 12] },
  { key: 'Am', name: 'A 小调', root: 69, intervals: [0, 2, 3, 5, 7, 8, 10, 12] }
];

// 键盘范围 C4–C6：15 个白键 + 10 个黑键
const WHITE_MIDIS = [60, 62, 64, 65, 67, 69, 71, 72, 74, 76, 77, 79, 81, 83, 84];
const BLACK_MIDIS = [61, 63, 66, 68, 70, 73, 75, 78, 80, 82];

function buildKeyboard() {
  const whiteW = 100 / WHITE_MIDIS.length;
  const blackW = whiteW * 0.62;
  const whites = WHITE_MIDIS.map((midi) => ({
    midi: midi,
    name: notes.midiToName(midi)
  }));
  const blacks = BLACK_MIDIS.map((midi) => {
    let nextWhiteIdx = 0;
    for (let i = 0; i < WHITE_MIDIS.length; i++) {
      if (WHITE_MIDIS[i] > midi) {
        nextWhiteIdx = i;
        break;
      }
    }
    return {
      midi: midi,
      name: notes.midiToName(midi),
      leftPct: (nextWhiteIdx * whiteW - blackW / 2).toFixed(2)
    };
  });
  return { whites: whites, blacks: blacks, blackKeyW: blackW.toFixed(2) };
}

Page({
  data: {
    navTop: 0,
    navRowHeight: 44,
    navRight: 104,
    bodyTop: 80,
    bodyGap: 32,
    scales: SCALES.map((s) => ({ key: s.key, name: s.name })),
    scaleKey: 'C',
    scaleName: 'C 大调',
    noteChips: [],
    speed: 'normal', // normal | slow
    playing: false,
    playIndex: -1,
    practiced: false,
    saving: false,
    saved: false,
    whites: [],
    blacks: [],
    blackKeyW: '0',
    stateMap: {}
  },

  _playToken: 0,
  _flashTimer: null,

  onLoad() {
    const m = nav.getNavMetrics(44, 32);
    const kb = buildKeyboard();
    this.setData({
      navTop: m.navTop,
      navRowHeight: m.navRowHeight,
      navRight: m.navRight,
      bodyTop: m.bodyTop,
      bodyGap: m.bodyGap,
      whites: kb.whites,
      blacks: kb.blacks,
      blackKeyW: kb.blackKeyW
    });
    this.applyScale('C');
  },

  onShow() {
    wx.hideShareMenu({ menus: ['shareTimeline'] });
  },

  onUnload() {
    this._playToken += 1;
    if (this._flashTimer) clearTimeout(this._flashTimer);
  },

  currentScale() {
    return SCALES.find((s) => s.key === this.data.scaleKey) || SCALES[0];
  },

  scaleMidis(scale) {
    return scale.intervals.map((iv) => scale.root + iv);
  },

  buildStateMap(scale, activeMidi) {
    const map = {};
    this.scaleMidis(scale).forEach((m) => { map[m] = 'scale'; });
    if (activeMidi != null) map[activeMidi] = 'active';
    return map;
  },

  applyScale(key) {
    const scale = SCALES.find((s) => s.key === key) || SCALES[0];
    this._playToken += 1;
    this.setData({
      scaleKey: scale.key,
      scaleName: scale.name,
      noteChips: this.scaleMidis(scale).map((m) => notes.midiToName(m)),
      playIndex: -1,
      playing: false,
      stateMap: this.buildStateMap(scale, null)
    });
  },

  onSelectScale(e) {
    const key = e.currentTarget.dataset.key;
    if (key === this.data.scaleKey) return;
    this.applyScale(key);
  },

  onToggleSpeed() {
    this.setData({ speed: this.data.speed === 'slow' ? 'normal' : 'slow' });
  },

  playNote(midi) {
    audio.unlock().then(() => {
      audio.playSfx({
        preset: 'bell',
        pitch: notes.midiToHz(midi) / BELL_BASE_HZ,
        duration: 1.0,
        gain: 0.45
      });
    });
  },

  // ---------- 播放音阶（逐音高亮） ----------

  onPlayScale() {
    if (this.data.playing) return;
    const scale = this.currentScale();
    const midis = this.scaleMidis(scale);
    const stepMs = this.data.speed === 'slow' ? 750 : 380;
    const token = ++this._playToken;
    this.setData({ playing: true, playIndex: -1 });
    midis.forEach((midi, i) => {
      setTimeout(() => {
        if (token !== this._playToken) return;
        this.playNote(midi);
        this.setData({
          playIndex: i,
          stateMap: this.buildStateMap(scale, midi)
        });
        if (i === midis.length - 1) {
          setTimeout(() => {
            if (token !== this._playToken) return;
            this.setData({
              playing: false,
              playIndex: -1,
              practiced: true,
              stateMap: this.buildStateMap(scale, null)
            });
          }, stepMs);
        }
      }, i * stepMs + 250);
    });
  },

  // ---------- 自由试音 ----------

  onKeyTap(e) {
    const midi = e.currentTarget.dataset.midi;
    this.playNote(midi);
    if (this.data.playing) return;
    const scale = this.currentScale();
    this.setData({ stateMap: this.buildStateMap(scale, midi) });
    if (this._flashTimer) clearTimeout(this._flashTimer);
    this._flashTimer = setTimeout(() => {
      this.setData({ stateMap: this.buildStateMap(this.currentScale(), null) });
    }, 250);
  },

  // ---------- 保存练习 ----------

  onSavePractice() {
    if (this.data.saving || this.data.saved) return;
    const speedLabel = this.data.speed === 'slow' ? '慢速' : '原速';
    this.setData({ saving: true });
    service.addRecord({
      type: 'scale',
      score: 100,
      scoreText: '完成 ' + this.data.scaleName + ' 音阶练习',
      testDate: notes.todayText(),
      detail: [this.data.scaleName + ' · ' + speedLabel]
    }).then(() => {
      this.setData({ saving: false, saved: true });
    }).catch(() => {
      this.setData({ saving: false });
      wx.showToast({ title: '保存失败，请重试', icon: 'none' });
    });
  },

  onBack() {
    wx.navigateBack({
      fail: () => wx.reLaunch({ url: '/pages/index/index' })
    });
  }
});

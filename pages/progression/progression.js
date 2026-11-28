const nav = require('../../utils/nav');
const theory = require('../../utils/theory');
const play = require('../../utils/play');

const FLAT_PCS = [1, 3, 5, 8, 10];

const TEMPLATES = [
  { key: 'pop', name: '流行', nums: ['I', 'V', 'vi', 'IV'], steps: [[0, 'maj'], [7, 'maj'], [9, 'm'], [5, 'maj']] },
  { key: 'folk', name: '民谣', nums: ['I', 'IV', 'V', 'I'], steps: [[0, 'maj'], [5, 'maj'], [7, 'maj'], [0, 'maj']] },
  { key: 'rock', name: '摇滚', nums: ['I', 'V', 'bVII', 'IV'], steps: [[0, 'maj'], [7, 'maj'], [10, 'maj'], [5, 'maj']] },
  { key: 'ballad', name: '抒情', nums: ['I', 'vi', 'IV', 'V'], steps: [[0, 'maj'], [9, 'm'], [5, 'maj'], [7, 'maj']] },
  { key: 'blues', name: '布鲁斯', nums: ['I7', 'IV7', 'I7', 'V7'], steps: [[0, '7'], [5, '7'], [0, '7'], [7, '7']] }
];

function buildChords(keyPc, template) {
  const useFlat = FLAT_PCS.indexOf(keyPc) >= 0;
  return template.steps.map(function (s, i) {
    const rootPc = (keyPc + s[0]) % 12;
    const ivs = theory.chordIntervals(s[1]);
    return {
      roman: template.nums[i],
      name: theory.chordName(rootPc, s[1], useFlat),
      notesText: ivs.map(function (iv) { return theory.noteName(rootPc + iv, useFlat); }).join(' '),
      midis: ivs.map(function (iv) { return 60 + rootPc + iv; })
    };
  });
}

function keyDisplayName(keyPc) {
  return theory.noteName(keyPc, FLAT_PCS.indexOf(keyPc) >= 0).replace('#', '♯');
}

Page({
  data: {
    navTop: 0,
    navRowHeight: 44,
    navRight: 104,
    bodyGap: 32,
    keys: [],
    templates: [],
    headerText: '',
    chords: [],
    playing: false,
    playIndex: -1
  },

  _seq: null,

  onLoad() {
    const m = nav.getNavMetrics(44, 32);
    this.setData({
      navTop: m.navTop,
      navRowHeight: m.navRowHeight,
      navRight: m.navRight,
      bodyGap: m.bodyGap,
      keys: theory.NOTE_SHARP.map(function (name, pc) {
        return { pc: pc, name: name.replace('#', '♯'), selected: pc === 0 };
      }),
      templates: TEMPLATES.map(function (t) {
        return { key: t.key, name: t.name, selected: t.key === 'pop' };
      })
    });
    this.refresh(0, 'pop');
  },

  onShow() {
    wx.hideShareMenu({ menus: ['shareTimeline'] });
  },

  onUnload() {
    this.stopPlayback();
  },

  onHide() {
    this.stopPlayback();
  },

  onBack() {
    wx.navigateBack({ fail: () => wx.reLaunch({ url: '/pages/index/index' }) });
  },

  stopPlayback() {
    if (this._seq) {
      this._seq.stop();
      this._seq = null;
    }
    if (this.data.playing || this.data.playIndex >= 0) {
      this.setData({ playing: false, playIndex: -1 });
    }
  },

  refresh(keyPc, templateKey) {
    const template = TEMPLATES.find(function (t) { return t.key === templateKey; }) || TEMPLATES[0];
    this.stopPlayback();
    this.setData({
      keys: this.data.keys.map(function (k) {
        return { pc: k.pc, name: k.name, selected: k.pc === keyPc };
      }),
      templates: this.data.templates.map(function (t) {
        return { key: t.key, name: t.name, selected: t.key === templateKey };
      }),
      headerText: keyDisplayName(keyPc) + ' 大调 · ' + template.name + '进行',
      chords: buildChords(keyPc, template)
    });
  },

  onKeyTap(e) {
    const pc = Number(e.currentTarget.dataset.pc);
    this.refresh(pc, this.data.templates.find(function (t) { return t.selected; }).key);
  },

  onTemplateTap(e) {
    const key = e.currentTarget.dataset.key;
    const selectedKey = this.data.keys.find(function (k) { return k.selected; });
    this.refresh(selectedKey.pc, key);
  },

  onTogglePlay() {
    if (this.data.playing) {
      this.stopPlayback();
      return;
    }
    this.setData({ playing: true });
    this._seq = play.playSequence(
      this.data.chords.map(function (c) { return c.midis; }),
      650,
      (i) => this.setData({ playIndex: i }),
      () => {
        this._seq = null;
        this.setData({ playing: false, playIndex: -1 });
      }
    );
  },

  onPlayChord(e) {
    play.playChord(this.data.chords[Number(e.currentTarget.dataset.index)].midis);
  },

  onExport() {
    const seq = this.data.chords
      .map(function (c) { return c.name + '（' + c.notesText + '）'; })
      .join(' → ');
    const text = this.data.headerText + '\n' + seq;
    wx.setClipboardData({
      data: text,
      success: () => wx.showToast({ title: '已复制进行文本', icon: 'none' })
    });
  }
});

const nav = require('../../utils/nav');
const theory = require('../../utils/theory');
const play = require('../../utils/play');

const RADIUS = 40;

function buildCircleKeys(selectedIdx) {
  return theory.CIRCLE_KEYS.map(function (k, i) {
    const angle = (-90 + i * 30) * Math.PI / 180;
    return {
      index: i,
      name: k.name,
      sigText: k.sigText,
      left: (50 + RADIUS * Math.cos(angle)).toFixed(2),
      top: (50 + RADIUS * Math.sin(angle)).toFixed(2),
      selected: i === selectedIdx
    };
  });
}

function buildDetail(idx) {
  const k = theory.CIRCLE_KEYS[idx];
  const scale = theory.majorScaleNames(k);
  const degreeOf = { I: 0, IV: 3, V: 4 };
  const chords = ['I', 'IV', 'V'].map(function (num) {
    const d = degreeOf[num];
    const degrees = [d, (d + 2) % 7, (d + 4) % 7];
    return {
      num: num,
      name: scale[d],
      notesText: degrees.map(function (dd) { return scale[dd]; }).join(' '),
      midis: degrees.map(function (dd) {
        return 60 + ((k.pc + theory.MAJOR_INTERVALS[dd]) % 12);
      })
    };
  });
  return {
    name: k.name,
    sigText: k.sigText,
    minor: k.minor,
    aliasText: k.alias ? ' · 等音调 ' + k.alias : '',
    scaleNotes: scale.map(function (n, d) {
      return { name: n, midi: 60 + ((k.pc + theory.MAJOR_INTERVALS[d]) % 12) };
    }),
    chords: chords
  };
}

Page({
  data: {
    navTop: 0,
    navRowHeight: 44,
    navRight: 104,
    bodyGap: 32,
    circleKeys: [],
    detail: buildDetail(0)
  },

  onLoad() {
    const m = nav.getNavMetrics(44, 32);
    this.setData({
      navTop: m.navTop,
      navRowHeight: m.navRowHeight,
      navRight: m.navRight,
      bodyGap: m.bodyGap,
      circleKeys: buildCircleKeys(0)
    });
  },

  onShow() {
    wx.hideShareMenu({ menus: ['shareTimeline'] });
  },

  onBack() {
    wx.navigateBack({ fail: () => wx.reLaunch({ url: '/pages/index/index' }) });
  },

  onKeyTap(e) {
    const idx = Number(e.currentTarget.dataset.index);
    this.setData({
      circleKeys: buildCircleKeys(idx),
      detail: buildDetail(idx)
    });
  },

  onPlayScaleNote(e) {
    play.playNote(Number(e.currentTarget.dataset.midi), 1.2, 0.5);
  },

  onPlayChord(e) {
    play.playChord(this.data.detail.chords[Number(e.currentTarget.dataset.index)].midis);
  }
});

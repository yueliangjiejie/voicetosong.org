const nav = require('../../utils/nav');
const theory = require('../../utils/theory');
const play = require('../../utils/play');

const TOKEN_RE = /^([A-Ga-g])([#b♯♭]?)(.*)$/;

function transposeToken(raw, shift) {
  const m = TOKEN_RE.exec(raw);
  if (!m) return { text: raw, playable: false, midis: [] };
  const letter = m[1].toUpperCase();
  const acc = m[2];
  const suffix = m[3];
  const pc = theory.LETTER_PC[letter];
  const useFlat = acc === 'b' || acc === '♭';
  const tPc = ((pc + shift) % 12 + 12) % 12;
  const ivs = theory.SUFFIX_INTERVALS[suffix];
  const midis = ivs
    ? ivs.map(function (iv) { return 60 + tPc + iv; })
    : [60 + tPc];
  return { text: theory.noteName(tPc, useFlat) + suffix, playable: true, midis: midis };
}

function shiftLabel(shift) {
  if (shift === 0) return '保持原调';
  const abs = Math.abs(shift);
  const dir = shift > 0 ? '升高' : '降低';
  let text = dir + ' ' + abs + ' 个半音';
  if (abs % 2 === 0) text += '（' + abs / 2 + ' 个全音）';
  return text;
}

Page({
  data: {
    navTop: 0,
    navRowHeight: 44,
    navRight: 104,
    bodyGap: 32,
    inputText: '',
    shift: 0,
    shiftText: '保持原调',
    originals: [],
    results: [],
    hasInput: false,
    playing: false
  },

  _seq: null,

  onLoad() {
    const m = nav.getNavMetrics(44, 32);
    this.setData({
      navTop: m.navTop,
      navRowHeight: m.navRowHeight,
      navRight: m.navRight,
      bodyGap: m.bodyGap
    });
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
    if (this.data.playing) this.setData({ playing: false });
  },

  onInput(e) {
    this.applyInput(e.detail.value, this.data.shift);
  },

  onShift(e) {
    this.applyInput(this.data.inputText, Number(e.detail.value));
  },

  applyInput(text, shift) {
    const tokens = String(text || '').split(/[\s,，、;；]+/).filter(function (t) { return t.length > 0; });
    this.stopPlayback();
    this.setData({
      inputText: text,
      shift: shift,
      shiftText: shiftLabel(shift),
      originals: tokens,
      results: tokens.map(function (t) { return transposeToken(t, shift).text; }),
      hasInput: tokens.length > 0
    });
  },

  playTokens(tokens, shift) {
    this.stopPlayback();
    const midis = tokens.map(function (t) { return transposeToken(t, shift).midis; });
    this.setData({ playing: true });
    this._seq = play.playSequence(midis, 420, null, () => {
      this._seq = null;
      this.setData({ playing: false });
    });
  },

  onPlayOriginal() {
    this.playTokens(this.data.originals, 0);
  },

  onPlayTransposed() {
    this.playTokens(this.data.originals, this.data.shift);
  }
});

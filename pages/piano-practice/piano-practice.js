const nav = require('../../utils/nav');
const notes = require('../../utils/notes');
const songData = require('../../data/songs');
const trainingService = require('../../services/training-service');
const { getSharedEngine } = require('../../lib/mt-synth/index');

const audio = getSharedEngine();
const BELL_BASE_HZ = 880;
const BEAT_MS = 460;

// 键盘范围 C4–C6（midi 60–84）：15 个白键 + 10 个黑键
const WHITE_MIDIS = [60, 62, 64, 65, 67, 69, 71, 72, 74, 76, 77, 79, 81, 83, 84];
const BLACK_MIDIS = [61, 63, 66, 68, 70, 73, 75, 78, 80, 82];

const SONGS = songData.map((s) => ({
  key: s.key,
  title: s.title,
  difficulty: s.difficulty,
  intro: s.intro,
  legato: !!s.legato,
  notes: s.notes.map((pair) => ({
    midi: pair[0],
    beats: pair[1],
    name: notes.midiToName(pair[0])
  }))
}));

function buildKeyboard() {
  const whiteW = 100 / WHITE_MIDIS.length;
  const blackW = whiteW * 0.62;
  const whites = WHITE_MIDIS.map((midi) => ({
    midi: midi,
    name: notes.midiToName(midi),
    zone: midi <= 71 ? 'L' : 'R'
  }));
  const blacks = BLACK_MIDIS.map((midi) => {
    // 黑键悬挂在其右侧白键的左边缘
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
      zone: midi <= 71 ? 'L' : 'R',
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
    view: 'list', // list | practice
    songs: [],
    // 练习态
    song: null,
    mode: 'free', // free | follow
    targetIndex: 0,
    followDone: false,
    demoPlaying: false,
    demoIndex: -1,
    stateMap: {},
    chips: [],
    chipInto: '',
    progressText: '',
    followBtnText: '跟弹练习',
    hint: '',
    saving: false,
    // 键盘
    whites: [],
    blacks: [],
    blackKeyW: '0'
  },

  _demoToken: 0,
  _demoTimer: null,
  _errorTimer: null,
  _lastSavedIndex: 0,
  _savingSheet: false,
  _audioTipped: false,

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
      blackKeyW: kb.blackKeyW,
      songs: SONGS.map((s) => Object.assign({}, s, { bestText: '' }))
    });
    this.refreshSongBest();
  },

  onShow() {
    wx.hideShareMenu({ menus: ['shareTimeline'] });
    if (this.data.view === 'list') this.refreshSongBest();
  },

  onUnload() {
    this._demoToken += 1;
    if (this._demoTimer) clearTimeout(this._demoTimer);
    if (this._errorTimer) clearTimeout(this._errorTimer);
    this.savePartialIfNeeded();
  },

  // ---------- 声音 ----------

  playNote(midi, durSec) {
    audio.unlock().then((res) => {
      if (!res || !res.ok) {
        if (!this._audioTipped) {
          this._audioTipped = true;
          wx.showToast({ title: '当前环境无法播放声音', icon: 'none' });
        }
        return;
      }
      audio.playSfx({
        preset: 'bell',
        pitch: notes.midiToHz(midi) / BELL_BASE_HZ,
        duration: Math.min(1.6, Math.max(0.3, durSec)),
        gain: 0.5
      });
    });
  },

  // ---------- 曲目列表 ----------

  refreshSongBest() {
    trainingService.listRecords(0, 50, 'piano').then((data) => {
      const best = {};
      (data.list || []).forEach((r) => {
        if (r.songKey && typeof r.score === 'number'
          && (best[r.songKey] === undefined || r.score > best[r.songKey])) {
          best[r.songKey] = r.score;
        }
      });
      const songs = SONGS.map((s) => {
        const b = best[s.key];
        return Object.assign({}, s, {
          bestText: b === undefined ? '' : (b >= 100 ? '已完成' : '上次进度 ' + b + '%')
        });
      });
      this.setData({ songs: songs });
    }).catch(() => {});
  },

  onOpenSong(e) {
    const key = e.currentTarget.dataset.key;
    const found = SONGS.find((s) => s.key === key);
    if (!found) return;
    this._lastSavedIndex = 0;
    this.setData({
      view: 'practice',
      song: found,
      mode: 'free',
      targetIndex: 0,
      followDone: false,
      demoPlaying: false,
      demoIndex: -1,
      saving: false
    });
    this.syncPracticeUI();
  },

  onBackToList() {
    this.stopDemo();
    this.savePartialIfNeeded();
    this.setData({ view: 'list', song: null, chips: [], stateMap: {} });
    this.refreshSongBest();
  },

  onBack() {
    wx.navigateBack({ fail: () => wx.reLaunch({ url: '/pages/index/index' }) });
  },

  // ---------- 练习态同步 ----------

  syncPracticeUI() {
    const d = this.data;
    const song = d.song;
    if (!song) return;
    const total = song.notes.length;
    const map = {};
    if (d.demoIndex >= 0) {
      map[song.notes[d.demoIndex].midi] = 'demo';
    } else if (d.mode === 'follow' && !d.followDone) {
      map[song.notes[d.targetIndex].midi] = 'target';
    }
    const chips = song.notes.map((nt, i) => ({
      i: i,
      name: nt.name,
      state: i === d.demoIndex ? 'demo'
        : (d.followDone || i < d.targetIndex ? 'done' : (i === d.targetIndex ? 'target' : ''))
    }));
    let chipInto = '';
    if (d.mode === 'follow' && !d.followDone) chipInto = 'chip-' + d.targetIndex;
    else if (d.demoIndex >= 0) chipInto = 'chip-' + d.demoIndex;
    this.setData({
      stateMap: map,
      chips: chips,
      chipInto: chipInto,
      progressText: d.followDone ? '完整弹完' : (d.targetIndex + 1) + ' / ' + total,
      followBtnText: d.mode !== 'follow' ? '跟弹练习' : (d.followDone ? '再来一遍' : '重新开始'),
      hint: d.mode === 'follow'
        ? (d.followDone ? '全部音符弹对，进度已保存' : '弹高亮的琴键，弹对自动进入下一个音')
        : '点击琴键即可弹奏，C4–B4 为左手位'
    });
  },

  // ---------- 示范播放 ----------

  onToggleDemo() {
    if (this.data.demoPlaying) {
      this.stopDemo();
      return;
    }
    this._demoToken += 1;
    this.setData({ demoPlaying: true, demoIndex: 0 });
    this.demoStep(0);
  },

  demoStep(i) {
    const token = this._demoToken;
    if (token !== this._demoToken || !this.data.demoPlaying || !this.data.song) return;
    const song = this.data.song;
    if (i >= song.notes.length) {
      this.stopDemo();
      return;
    }
    const note = song.notes[i];
    this.setData({ demoIndex: i });
    this.syncPracticeUI();
    // 连奏曲目（如小步舞曲）音符时值拉长、前后衔接更紧，突出 legato 听感
    const legato = !!song.legato;
    const durSec = note.beats * (BEAT_MS / 1000) * (legato ? 0.92 : 0.42);
    this.playNote(note.midi, durSec);
    const gap = legato ? note.beats * BEAT_MS - 40 : note.beats * BEAT_MS + 30;
    this._demoTimer = setTimeout(() => this.demoStep(i + 1), Math.max(120, gap));
  },

  stopDemo() {
    this._demoToken += 1;
    if (this._demoTimer) {
      clearTimeout(this._demoTimer);
      this._demoTimer = null;
    }
    if (!this.data.demoPlaying) return;
    this.setData({ demoPlaying: false, demoIndex: -1 });
    this.syncPracticeUI();
  },

  // ---------- 跟弹模式 ----------

  onFollowAction() {
    if (this.data.mode === 'follow' && !this.data.followDone) {
      // 重新开始：先保存当前进度
      this.savePartialIfNeeded();
    }
    this.startFollow();
  },

  startFollow() {
    this.stopDemo();
    this._lastSavedIndex = 0;
    this.setData({ mode: 'follow', targetIndex: 0, followDone: false });
    this.syncPracticeUI();
  },

  finishFollow() {
    const total = this.data.song.notes.length;
    this._lastSavedIndex = total;
    this.setData({ followDone: true, targetIndex: total });
    this.syncPracticeUI();
    audio.playSfx({ preset: 'success' });
    this.saveProgress(100, true, false);
  },

  // ---------- 进度保存 ----------

  saveProgress(percent, done, silent) {
    const song = this.data.song;
    if (!song) return;
    if (!silent) this.setData({ saving: true });
    trainingService.addRecord({
      type: 'piano',
      songKey: song.key,
      score: percent,
      scoreText: song.title + (done ? ' · 完整弹完' : ' · 进度 ' + percent + '%'),
      testDate: notes.todayText()
    }).then(() => {
      if (!silent) this.setData({ saving: false });
    }).catch(() => {
      if (!silent) this.setData({ saving: false });
      wx.showToast({ title: '进度保存失败', icon: 'none' });
    });
  },

  savePartialIfNeeded() {
    if (this.data.mode !== 'follow' || this.data.followDone || !this.data.song) return;
    const idx = this.data.targetIndex;
    if (idx <= 0 || idx === this._lastSavedIndex) return;
    this._lastSavedIndex = idx;
    const percent = Math.round((idx / this.data.song.notes.length) * 100);
    this.saveProgress(percent, false, true);
  },

  // ---------- 琴键交互 ----------

  onKeyTap(e) {
    const midi = Number(e.currentTarget.dataset.midi);
    if (!midi) return;
    this.playNote(midi, 0.5);
    if (this.data.mode !== 'follow' || this.data.followDone) return;
    const target = this.data.song.notes[this.data.targetIndex].midi;
    if (midi === target) {
      const next = this.data.targetIndex + 1;
      if (next >= this.data.song.notes.length) {
        this.finishFollow();
      } else {
        this.setData({ targetIndex: next });
        this.syncPracticeUI();
      }
    } else {
      audio.playSfx({ preset: 'error' });
      this.flashError(midi);
    }
  },

  flashError(midi) {
    const map = Object.assign({}, this.data.stateMap);
    map[midi] = 'bad';
    this.setData({ stateMap: map });
    if (this._errorTimer) clearTimeout(this._errorTimer);
    this._errorTimer = setTimeout(() => this.syncPracticeUI(), 450);
  },

  // ---------- 保存曲谱 ----------

  onSaveSheet() {
    if (this._savingSheet) return;
    const song = this.data.song;
    if (!song) return;
    this._savingSheet = true;
    const query = wx.createSelectorQuery().in(this);
    query.select('#scoreCanvas').fields({ node: true }).exec((res) => {
      const canvas = res && res[0] && res[0].node;
      if (!canvas) {
        this._savingSheet = false;
        wx.showToast({ title: '曲谱生成失败，请重试', icon: 'none' });
        return;
      }
      try {
        this.renderScoreImage(canvas, song);
      } catch (e) {
        this._savingSheet = false;
        wx.showToast({ title: '曲谱生成失败，请重试', icon: 'none' });
        return;
      }
      wx.canvasToTempFilePath({
        canvas: canvas,
        success: (r) => this.saveSheetToAlbum(r.tempFilePath),
        fail: () => {
          this._savingSheet = false;
          wx.showToast({ title: '曲谱生成失败，请重试', icon: 'none' });
        }
      });
    });
  },

  renderScoreImage(canvas, song) {
    const W = 750;
    const margin = 40;
    const chipH = 52;
    const chipGap = 12;
    const rowGap = 16;
    const headerH = 160;
    const footerH = 80;
    const usable = W - margin * 2;

    canvas.width = W;
    canvas.height = 200;
    const ctx = canvas.getContext('2d');
    ctx.font = '26px sans-serif';

    // 按可用宽度把音符芯片折行
    const names = song.notes.map((nt) => nt.name);
    const widths = names.map((nm) => Math.max(44, Math.ceil(ctx.measureText(nm).width) + 36));
    const rows = [];
    let row = [];
    let rowW = 0;
    for (let i = 0; i < names.length; i++) {
      const w = widths[i];
      if (row.length && rowW + chipGap + w > usable) {
        rows.push(row);
        row = [];
        rowW = 0;
      }
      row.push({ name: names[i], w: w });
      rowW += (row.length > 1 ? chipGap : 0) + w;
    }
    if (row.length) rows.push(row);

    const height = headerH + rows.length * (chipH + rowGap) + footerH;
    canvas.height = height;
    // 重设画布尺寸会重置上下文状态，重新设置字体
    ctx.font = '26px sans-serif';

    // 背景
    ctx.fillStyle = '#0A1729';
    ctx.fillRect(0, 0, W, height);

    // 标题与副标题
    ctx.fillStyle = '#F2F7FD';
    ctx.font = 'bold 44px sans-serif';
    ctx.fillText(song.title, margin, 78);
    ctx.fillStyle = '#8AA5C4';
    ctx.font = '24px sans-serif';
    ctx.fillText(song.difficulty + ' · 简化编配 · 音域测试钢琴练习区', margin, 120);

    // 音符芯片
    let y = headerH;
    for (let r = 0; r < rows.length; r++) {
      let x = margin;
      for (let c = 0; c < rows[r].length; c++) {
        const chip = rows[r][c];
        ctx.fillStyle = '#1B3352';
        this.roundRectPath(ctx, x, y, chip.w, chipH, 26);
        ctx.fill();
        ctx.strokeStyle = 'rgba(242,247,253,0.14)';
        ctx.lineWidth = 1;
        this.roundRectPath(ctx, x, y, chip.w, chipH, 26);
        ctx.stroke();
        ctx.fillStyle = '#F2F7FD';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(chip.name, x + chip.w / 2, y + chipH / 2 + 1);
        ctx.textAlign = 'left';
        ctx.textBaseline = 'alphabetic';
        x += chip.w + chipGap;
      }
      y += chipH + rowGap;
    }

    // 页脚
    ctx.fillStyle = 'rgba(138,165,196,0.8)';
    ctx.font = '22px sans-serif';
    ctx.fillText('跟弹练习 · 弹对自动进下一音', margin, height - 34);
  },

  roundRectPath(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  },

  saveSheetToAlbum(filePath) {
    wx.saveImageToPhotosAlbum({
      filePath: filePath,
      success: () => {
        this._savingSheet = false;
        wx.showToast({ title: '曲谱已保存到相册', icon: 'success' });
      },
      fail: () => {
        this._savingSheet = false;
        // 保存失败（如相册权限被拒）时打开图片预览，提示长按保存
        wx.previewImage({ urls: [filePath], showmenu: false });
        wx.showToast({ title: '保存失败，长按图片可保存', icon: 'none' });
      }
    });
  }
});

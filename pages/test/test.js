const nav = require('../../utils/nav');
const notes = require('../../utils/notes');
const pitch = require('../../utils/pitch');
const voiceProfile = require('../../utils/voice-profile');
const service = require('../../services/range-service');
const { getSharedEngine } = require('../../lib/mt-synth/index');
const icons = require('../../utils/mt-icons');

const audio = getSharedEngine();
const BELL_BASE_HZ = 880; // bell 预设基音 midi 81 = 880Hz
const SAMPLE_RATE = 16000;
const FRAME_SIZE_KB = 4; // frameSize 单位为 KB：4KB ≈ 2048 样本 ≈ 128ms/帧，识别帧在录音过程中持续送达
const MAX_RECORD_MS = 90000;
const STABLE_MS = 150; // 稳定音过滤：持续时长达到该值的音才计入稳定覆盖
const CURVE_WINDOW_MS = 8000; // 曲线横轴最小显示窗口
const PENDING_STABLE_MS = 200; // 显示防抖：候选音名需稳定持续该时长才更新到界面
const LOST_GRACE_MS = 150; // 短暂识别不到时保留上一个音的时长，超时才清空显示
const UI_THROTTLE_MS = 250; // 大字音名/Hz 界面刷新限频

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
    icons: {
      mic: icons['brand.mic']
    },
    phase: 'setup', // setup | recording | result
    gender: 'female', // female | male，记住上次选择
    warmPlaying: false,
    currentNote: '—',
    currentHz: '',
    elapsedText: '0:00',
    result: null,
    saved: false,
    saving: false
  },

  _recorder: null,
  _recording: false,
  _finalized: false,
  _startTime: 0,
  _points: [],
  _run: null,
  _detected: null,
  _stable: null,
  _frameMs: 64,
  _stopTimer: null,
  _lastElapsedUpdate: 0,
  _resultMidi: null,
  _playTimer: null,
  // ---------- 显示防抖缓冲区 ----------
  _pendingName: null, // 待确认的候选音名
  _pendingSince: 0, // 候选音起始时间
  _confirmedNote: null, // 已确认并展示的音名
  _confirmedHz: '', // 已确认音的最新频率文本
  _lostSince: 0, // 识别丢失起始时间
  _lastUiUpdate: 0, // 上次界面 setData 时间
  _canvas: null,
  _ctx: null,
  _canvasW: 0,
  _canvasH: 0,

  onLoad() {
    const m = nav.getNavMetrics(44, 32);
    this.setData({
      navTop: m.navTop,
      navRowHeight: m.navRowHeight,
      navRight: m.navRight,
      bodyTop: m.bodyTop,
      bodyGap: m.bodyGap
    });
    try {
      const g = wx.getStorageSync('voiceTestGender');
      if (g === 'female' || g === 'male') {
        this.setData({ gender: g });
      }
    } catch (_) {}
    this._recorder = wx.getRecorderManager();
    this._recorder.onFrameRecorded(this.onFrame.bind(this));
    this._recorder.onStop(this.onRecStop.bind(this));
    this._recorder.onError(() => {
      if (this._recording) {
        this._recording = false;
        this._finalized = true;
        if (this._stopTimer) clearTimeout(this._stopTimer);
        this.resetDisplayBuffer();
        this.setData({ phase: 'setup', currentNote: '—', currentHz: '', elapsedText: '0:00' });
        wx.showToast({ title: '录音启动失败，请重试', icon: 'none' });
      }
    });
  },

  onShow() {
    wx.hideShareMenu({ menus: ['shareTimeline'] });
  },

  onHide() {
    if (this._recording) this.stopRecording(false);
    audio.stopBgm();
    audio.stopTimeline();
  },

  onUnload() {
    this._finalized = true;
    if (this._recording) {
      this._recording = false;
      try { this._recorder.stop(); } catch (_) {}
    }
    if (this._stopTimer) clearTimeout(this._stopTimer);
    if (this._playTimer) clearTimeout(this._playTimer);
    audio.stopBgm();
    audio.stopTimeline();
  },

  // ---------- 起始页 ----------

  onGenderTap(e) {
    const g = e.currentTarget.dataset.gender;
    if (g !== 'female' && g !== 'male') return;
    if (g === this.data.gender) return;
    this.setData({ gender: g });
    try {
      wx.setStorageSync('voiceTestGender', g);
    } catch (_) {}
  },

  async onPlayNote() {
    await audio.unlock();
    const res = await audio.playSfx({
      preset: 'bell',
      pitch: notes.midiToHz(69) / BELL_BASE_HZ,
      duration: 1.2,
      gain: 0.5
    });
    if (!res || !res.ok) {
      wx.showToast({ title: '当前环境无法播放参考音', icon: 'none' });
      return;
    }
    this.setData({ warmPlaying: true });
    if (this._playTimer) clearTimeout(this._playTimer);
    this._playTimer = setTimeout(() => this.setData({ warmPlaying: false }), 900);
  },

  onStartRecording() {
    wx.authorize({
      scope: 'scope.record',
      success: () => this.beginRecording(),
      fail: () => {
        wx.showModal({
          title: '需要麦克风权限',
          content: '录音测试需要使用麦克风，请在设置中允许后重试',
          confirmText: '去设置',
          success: (r) => {
            if (r.confirm) wx.openSetting();
          }
        });
      }
    });
  },

  beginRecording() {
    this._recording = true;
    this._finalized = false;
    this._startTime = Date.now();
    this._points = [];
    this._run = null;
    this._detected = new Set();
    this._stable = new Set();
    this._frameMs = 64;
    this._lastElapsedUpdate = 0;
    this.resetDisplayBuffer();
    this.setData({
      phase: 'recording',
      currentNote: '—',
      currentHz: '',
      elapsedText: '0:00'
    });
    wx.nextTick(() => {
      this.initCanvas(() => {
        this._recorder.start({
          format: 'pcm',
          sampleRate: SAMPLE_RATE,
          numberOfChannels: 1,
          frameSize: FRAME_SIZE_KB,
          duration: MAX_RECORD_MS
        });
        this._stopTimer = setTimeout(() => this.stopRecording(true), MAX_RECORD_MS + 500);
      });
    });
  },

  initCanvas(done) {
    this.createSelectorQuery()
      .select('#pitchCanvas')
      .fields({ node: true, size: true })
      .exec((res) => {
        const info = res && res[0];
        if (!info || !info.node) {
          done();
          return;
        }
        const canvas = info.node;
        let dpr = 2;
        try {
          const win = wx.getWindowInfo ? wx.getWindowInfo() : wx.getSystemInfoSync();
          dpr = win.pixelRatio || 2;
        } catch (_) {}
        canvas.width = info.width * dpr;
        canvas.height = info.height * dpr;
        const ctx = canvas.getContext('2d');
        ctx.scale(dpr, dpr);
        this._canvas = canvas;
        this._ctx = ctx;
        this._canvasW = info.width;
        this._canvasH = info.height;
        done();
      });
  },

  onStopTap() {
    this.stopRecording(false);
  },

  stopRecording(auto) {
    if (!this._recording) return;
    this._recording = false;
    if (this._stopTimer) {
      clearTimeout(this._stopTimer);
      this._stopTimer = null;
    }
    // 结算收尾：用缓冲区里最新的已确认音名刷新界面，不把防抖中已确认的音丢掉
    if (this._confirmedNote) {
      this.syncDisplay(true);
    }
    try { this._recorder.stop(); } catch (_) {}
  },

  // ---------- 显示防抖 ----------

  // 把缓冲区里已确认的音名/频率刷到界面：距上次更新不足 250ms 时跳过 setData（缓冲区照常更新）
  syncDisplay(force) {
    const note = this._confirmedNote || '—';
    const hz = this._confirmedNote ? this._confirmedHz : '';
    if (note === this.data.currentNote && hz === this.data.currentHz) return;
    const now = Date.now();
    if (!force && now - this._lastUiUpdate < UI_THROTTLE_MS) return;
    this._lastUiUpdate = now;
    this.setData({ currentNote: note, currentHz: hz });
  },

  resetDisplayBuffer() {
    this._pendingName = null;
    this._pendingSince = 0;
    this._confirmedNote = null;
    this._confirmedHz = '';
    this._lostSince = 0;
    this._lastUiUpdate = 0;
  },

  // ---------- 帧处理与稳定音过滤 ----------

  onFrame(e) {
    if (!this._recording) return;
    const buf = e && e.frameBuffer;
    if (!buf || !buf.byteLength) return;
    const samples = new Int16Array(buf);
    this._frameMs = (samples.length / SAMPLE_RATE) * 1000;
    const freq = pitch.detectPitch(samples, SAMPLE_RATE);
    const elapsed = Date.now() - this._startTime;
    if (freq) {
      const midiFloat = pitch.freqToMidiFloat(freq);
      this.trackRun(midiFloat);
      this._points.push({ t: elapsed, y: midiFloat });
      const name = notes.midiToName(notes.clampMidi(Math.round(midiFloat)));
      const hz = Math.round(freq) + ' Hz';
      this._lostSince = 0;
      if (name === this._confirmedNote) {
        // 与已确认音一致：只更新缓冲区频率，界面刷新受限频
        this._confirmedHz = hz;
        this.syncDisplay(false);
      } else if (name === this._pendingName) {
        // 候选音稳定持续约 200ms 后才确认并更新到界面
        if (Date.now() - this._pendingSince >= PENDING_STABLE_MS) {
          this._confirmedNote = name;
          this._confirmedHz = hz;
          this._pendingName = null;
          this.syncDisplay(false);
        }
      } else {
        // 新的候选音：进入待显示缓冲区，暂不更新界面
        this._pendingName = name;
        this._pendingSince = Date.now();
      }
    } else {
      this.finalizeRun();
      // 短暂识别不到：保留上一个音约 150ms，超时才清空为占位符
      const now = Date.now();
      if (!this._lostSince) this._lostSince = now;
      if (now - this._lostSince >= LOST_GRACE_MS) {
        if (this._confirmedNote) {
          this._confirmedNote = null;
          this._confirmedHz = '';
          this._pendingName = null;
        }
        this.syncDisplay(false);
      }
    }
    if (elapsed - this._lastElapsedUpdate > 250) {
      this._lastElapsedUpdate = elapsed;
      this.setData({ elapsedText: formatDuration(elapsed) });
    }
    this.drawCurve(elapsed);
  },

  trackRun(midiFloat) {
    const run = this._run;
    if (run && Math.abs(midiFloat - run.center) <= 0.6) {
      run.frames += 1;
      run.center += (midiFloat - run.center) / run.frames;
    } else {
      this.finalizeRun();
      this._run = { center: midiFloat, frames: 1 };
    }
  },

  finalizeRun() {
    const run = this._run;
    if (!run) return;
    this._run = null;
    const midi = notes.clampMidi(Math.round(run.center));
    this._detected.add(midi);
    if (run.frames * this._frameMs >= STABLE_MS) {
      this._stable.add(midi);
    }
  },

  // ---------- 音高曲线绘制 ----------

  drawCurve(elapsedMs) {
    const ctx = this._ctx;
    if (!ctx) return;
    const w = this._canvasW;
    const h = this._canvasH;
    ctx.clearRect(0, 0, w, h);
    const padL = 34;
    const padR = 10;
    const padT = 12;
    const padB = 16;
    const plotW = w - padL - padR;
    const plotH = h - padT - padB;
    if (plotW <= 0 || plotH <= 0) return;
    const range = notes.MAX_MIDI - notes.MIN_MIDI;
    const yOf = (midi) => padT + ((notes.MAX_MIDI - midi) / range) * plotH;
    const windowMs = Math.max(CURVE_WINDOW_MS, elapsedMs);
    const xOf = (t) => padL + Math.min(1, t / windowMs) * plotW;

    // 八度网格线与音名标注
    ctx.lineWidth = 1;
    ctx.font = '10px sans-serif';
    ctx.textBaseline = 'middle';
    const gridNotes = [36, 48, 60, 72, 84];
    for (let i = 0; i < gridNotes.length; i++) {
      const m = gridNotes[i];
      const y = yOf(m);
      ctx.strokeStyle = 'rgba(242, 247, 253, 0.10)';
      ctx.beginPath();
      ctx.moveTo(padL, y);
      ctx.lineTo(w - padR, y);
      ctx.stroke();
      ctx.fillStyle = 'rgba(138, 165, 196, 0.9)';
      ctx.fillText(notes.midiToName(m), 2, y);
    }
    // A4 参考线
    const yA4 = yOf(69);
    ctx.strokeStyle = 'rgba(61, 169, 252, 0.4)';
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.moveTo(padL, yA4);
    ctx.lineTo(w - padR, yA4);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = 'rgba(61, 169, 252, 0.95)';
    ctx.fillText('A4', 2, yA4);

    // 音高曲线（断点超过 200ms 视为乐句断开）
    const pts = this._points;
    if (pts.length > 1) {
      ctx.strokeStyle = '#3DA9FC';
      ctx.lineWidth = 2;
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';
      ctx.beginPath();
      let drawing = false;
      let prevT = -1e9;
      for (let i = 0; i < pts.length; i++) {
        const p = pts[i];
        const x = xOf(p.t);
        const y = yOf(Math.max(notes.MIN_MIDI, Math.min(notes.MAX_MIDI, p.y)));
        if (!drawing || p.t - prevT > 200) {
          ctx.moveTo(x, y);
          drawing = true;
        } else {
          ctx.lineTo(x, y);
        }
        prevT = p.t;
      }
      ctx.stroke();
    }
  },

  // ---------- 结果 ----------

  onRecStop() {
    if (this._finalized) return;
    this._finalized = true;
    // 结算收尾：用缓冲区里最新的已确认音名刷新界面
    if (this._confirmedNote) {
      this.syncDisplay(true);
    }
    this.finalizeRun();
    if (Date.now() - this._startTime >= MAX_RECORD_MS - 200) {
      wx.showToast({ title: '已达最长录音时长', icon: 'none' });
    }
    const stable = Array.from(this._stable || []).sort((a, b) => a - b);
    if (stable.length === 0) {
      this.setData({
        phase: 'setup',
        currentNote: '—',
        currentHz: '',
        elapsedText: '0:00'
      });
      wx.showToast({ title: '没有听到稳定的音，再试一次吧', icon: 'none' });
      return;
    }
    const low = stable[0];
    const high = stable[stable.length - 1];
    const detail = [];
    for (let m = low; m <= high; m++) {
      if (this._detected.has(m)) {
        detail.push({ midi: m, name: notes.midiToName(m), stable: this._stable.has(m) });
      }
    }
    const voiceType = voiceProfile.classifyVoiceType(low, high, this.data.gender);
    const songs = voiceProfile.recommendSongs(low, high);
    const semitones = high - low;
    const span = notes.MAX_MIDI - notes.MIN_MIDI;
    this._resultMidi = { low: low, high: high };
    this.setData({
      phase: 'result',
      saved: false,
      saving: false,
      result: {
        lowName: notes.midiToName(low),
        highName: notes.midiToName(high),
        semitones: semitones,
        spanText: semitones + ' 个半音 · ' + notes.spanDescription(semitones),
        dateText: notes.todayText(),
        barLeft: (((low - notes.MIN_MIDI) / span) * 100).toFixed(1),
        barWidth: (((high - low) / span) * 100).toFixed(1),
        voiceName: voiceType.name,
        voiceDesc: voiceType.desc,
        songs: songs,
        detail: detail,
        coveredCount: detail.length,
        stableCount: stable.length
      }
    });
  },

  async onSave() {
    if (this.data.saving || this.data.saved || !this.data.result) return;
    const r = this.data.result;
    const midi = this._resultMidi;
    this.setData({ saving: true });
    try {
      await service.addRecord({
        lowMidi: midi.low,
        highMidi: midi.high,
        lowName: r.lowName,
        highName: r.highName,
        testDate: r.dateText,
        voiceType: r.voiceName,
        voiceDesc: r.voiceDesc,
        detailNotes: r.detail.map((d) => ({ midi: d.midi, name: d.name, stable: d.stable })),
        songItems: r.songs.map((s) => ({ title: s.title, artist: s.artist, lowName: s.lowName, highName: s.highName }))
      });
      this.setData({ saved: true, saving: false });
      wx.showToast({ title: '已保存到历史', icon: 'success' });
    } catch (e) {
      this.setData({ saving: false });
      wx.showToast({ title: (e && e.message) || '保存失败，请重试', icon: 'none' });
    }
  },

  onRestart() {
    this._resultMidi = null;
    this.resetDisplayBuffer();
    this.setData({
      phase: 'setup',
      currentNote: '—',
      currentHz: '',
      elapsedText: '0:00',
      result: null,
      saved: false,
      saving: false
    });
  },

  onBackHome() {
    wx.navigateBack({
      fail: () => wx.reLaunch({ url: '/pages/index/index' })
    });
  }
});

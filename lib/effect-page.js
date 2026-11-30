// 升调·高亢 / 降调·氛围 效果页共用逻辑：整段录制 WAV 文件 → 解析 WAV 头取真实采样率
// → 重采样到 16kHz → 应用变速（可选混响）→ 试听 / 保存 / 分享
var nav = require('../utils/nav');
var fx = require('./vocal-fx');

var SAMPLE_RATE = fx.SAMPLE_RATE;
var MAX_MS = 30000;
var MIN_SAMPLES = Math.round(SAMPLE_RATE * 0.4);
var SILENT_RMS = 80;

function formatDuration(ms) {
  var totalSec = Math.floor(ms / 1000);
  var m = Math.floor(totalSec / 60);
  var s = totalSec % 60;
  return m + ':' + (s < 10 ? '0' + s : s);
}

function createEffectPage(config) {
  return {
    data: {
      navTop: 0,
      navRowHeight: 44,
      navRight: 104,
      bodyGap: 32,
      heroTitle: config.heroTitle,
      heroTag: config.heroTag,
      heroDesc: config.heroDesc,
      applyLabel: config.applyLabel,
      presets: config.presets,
      presetIndex: config.defaultPreset != null ? config.defaultPreset : 1,
      phase: 'setup', // setup | recording | ready | result
      elapsedText: '0:00',
      recordDurationText: '',
      processed: null,
      playing: false,
      saving: false,
      saved: false
    },

    _config: config,
    _recorder: null,
    _audio: null,
    _recordActive: false,
    _running: false,
    _stopping: false,
    _finishTimer: null,
    _samples: null,
    _processedPath: '',
    _startTime: 0,
    _elapsedTimer: null,
    _stopTimer: null,
    _applying: false,

    onLoad: function () {
      var m = nav.getNavMetrics(44, 32);
      this.setData({
        navTop: m.navTop,
        navRowHeight: m.navRowHeight,
        navRight: m.navRight,
        bodyGap: m.bodyGap
      });
      this._recorder = wx.getRecorderManager();
      this._recorder.onError(this.onRecordError.bind(this));
      this._recorder.onStop(this.onRecordStop.bind(this));
      this._audio = wx.createInnerAudioContext();
      this._audio.obeyMuteSwitch = false;
      this._audio.onEnded(this.onAudioEnded.bind(this));
      this._audio.onError(this.onAudioError.bind(this));
    },

    onShow: function () {
      wx.hideShareMenu({ menus: ['shareTimeline'] });
    },

    onHide: function () {
      this.stopPlayback();
      if (this._recordActive) {
        this._recordActive = false;
        this._running = false;
        this._stopping = false;
        if (this._elapsedTimer) clearInterval(this._elapsedTimer);
        this._elapsedTimer = null;
        if (this._stopTimer) clearTimeout(this._stopTimer);
        this._stopTimer = null;
        if (this._finishTimer) clearTimeout(this._finishTimer);
        this._finishTimer = null;
        try { this._recorder.stop(); } catch (_) {}
        this.setData({ phase: 'setup', elapsedText: '0:00' });
      }
    },

    onUnload: function () {
      this.stopPlayback();
      this._recordActive = false;
      this._running = false;
      this._stopping = false;
      if (this._elapsedTimer) clearInterval(this._elapsedTimer);
      this._elapsedTimer = null;
      if (this._stopTimer) clearTimeout(this._stopTimer);
      this._stopTimer = null;
      if (this._finishTimer) clearTimeout(this._finishTimer);
      this._finishTimer = null;
      try { this._recorder.stop(); } catch (_) {}
    },

    // ---------- 录音（整段录制到 wav 文件） ----------

    onStart: function () {
      var that = this;
      wx.authorize({
        scope: 'scope.record',
        success: function () { that.beginRecording(); },
        fail: function () {
          wx.showModal({
            title: '需要麦克风权限',
            content: '录清唱需要麦克风权限，请在设置中允许后重试',
            confirmText: '去设置',
            success: function (r) {
              if (r.confirm) wx.openSetting();
            }
          });
        }
      });
    },

    beginRecording: function () {
      var that = this;
      this._running = true;
      this._stopping = false;
      this._recordActive = true;
      this._samples = null;
      this._processedPath = '';
      this._startTime = Date.now();
      this.setData({
        phase: 'recording',
        elapsedText: '0:00',
        processed: null,
        playing: false,
        saved: false,
        saving: false,
        recordDurationText: ''
      });
      // 整段录制到 wav 文件：不依赖流式帧回调，停止后从文件读取完整音频
      this._recorder.start({
        format: 'wav',
        sampleRate: SAMPLE_RATE,
        numberOfChannels: 1,
        duration: MAX_MS
      });
      this._elapsedTimer = setInterval(function () {
        that.setData({ elapsedText: formatDuration(Date.now() - that._startTime) });
      }, 250);
      this._stopTimer = setTimeout(function () { that.stopRecording(); }, MAX_MS + 800);
    },

    onStopTap: function () {
      this.stopRecording();
    },

    stopRecording: function () {
      if (!this._running || this._stopping) return;
      this._stopping = true;
      if (this._elapsedTimer) clearInterval(this._elapsedTimer);
      this._elapsedTimer = null;
      if (this._stopTimer) clearTimeout(this._stopTimer);
      this._stopTimer = null;
      this.setData({ elapsedText: formatDuration(Date.now() - this._startTime) });
      try { this._recorder.stop(); } catch (_) {}
      // 兜底：onStop 未触发时提示失败，不提前结算、不丢尾音
      var that = this;
      this._finishTimer = setTimeout(function () {
        if (that._recordActive) that.handleRecordFail('录音结束异常，请重试');
      }, 5000);
    },

    onRecordStop: function (e) {
      // 录音完整停止后才结算：文件已包含全部音频（含尾音）
      if (!this._recordActive) return;
      if (this._finishTimer) { clearTimeout(this._finishTimer); this._finishTimer = null; }
      if (this._elapsedTimer) { clearInterval(this._elapsedTimer); this._elapsedTimer = null; }
      if (this._stopTimer) { clearTimeout(this._stopTimer); this._stopTimer = null; }
      this._recordActive = false;
      this._running = false;
      this._stopping = false;
      var filePath = e && e.tempFilePath;
      if (!filePath) {
        this.handleRecordFail('录音文件生成失败，请重试');
        return;
      }
      this.processRecordedFile(filePath);
    },

    onRecordError: function (err) {
      if (!this._recordActive) return;
      this._recordActive = false;
      this._running = false;
      this._stopping = false;
      if (this._finishTimer) { clearTimeout(this._finishTimer); this._finishTimer = null; }
      if (this._elapsedTimer) { clearInterval(this._elapsedTimer); this._elapsedTimer = null; }
      if (this._stopTimer) { clearTimeout(this._stopTimer); this._stopTimer = null; }
      this.setData({ phase: 'setup', elapsedText: '0:00' });
      var msg = err && err.errMsg ? '录音失败：' + err.errMsg : '录音失败，请重试';
      wx.showToast({ title: msg, icon: 'none' });
    },

    // 读取录音文件 → 解析 WAV 头拿真实采样率 → 必要时重采样到 16kHz → 长短/静音判断
    processRecordedFile: function (filePath) {
      var that = this;
      wx.showLoading({ title: '处理中', mask: true });
      var fs = wx.getFileSystemManager();
      fs.readFile({
        filePath: filePath,
        success: function (res) {
          var samples;
          try {
            var parsed = fx.parseWav(res.data);
            samples = parsed.samples;
            if (parsed.sampleRate !== SAMPLE_RATE) {
              samples = fx.resampleToRate(samples, parsed.sampleRate, SAMPLE_RATE);
            }
          } catch (err) {
            wx.hideLoading();
            that.handleRecordFail('录音解析失败，请重试');
            return;
          }
          wx.hideLoading();
          that.finishRecording(samples);
        },
        fail: function () {
          wx.hideLoading();
          that.handleRecordFail('录音读取失败，请重试');
        }
      });
    },

    finishRecording: function (samples) {
      if (!samples || samples.length < MIN_SAMPLES) {
        this.resetToSetup('清唱太短了，再试一次吧');
        return;
      }
      var energy = 0;
      for (var k = 0; k < samples.length; k++) energy += samples[k] * samples[k];
      var rms = Math.sqrt(energy / samples.length);
      if (rms < SILENT_RMS) {
        this.resetToSetup('没有听到你的声音，再试一次吧');
        return;
      }
      this._samples = samples;
      this.setData({
        phase: 'ready',
        recordDurationText: (samples.length / SAMPLE_RATE).toFixed(1) + ' 秒',
        elapsedText: '0:00'
      });
    },

    handleRecordFail: function (msg) {
      this._recordActive = false;
      this._running = false;
      this._stopping = false;
      if (this._finishTimer) { clearTimeout(this._finishTimer); this._finishTimer = null; }
      this.resetToSetup(msg);
    },

    resetToSetup: function (msg) {
      this._samples = null;
      this._processedPath = '';
      this.setData({ phase: 'setup', elapsedText: '0:00', processed: null, playing: false });
      wx.showToast({ title: msg, icon: 'none' });
    },

    // ---------- 效果处理 ----------

    onPresetTap: function (e) {
      var index = Number(e.currentTarget.dataset.index);
      if (index === this.data.presetIndex) return;
      this.setData({ presetIndex: index });
      if (this.data.phase === 'result') this.applyEffect();
    },

    onApply: function () {
      this.applyEffect();
    },

    applyEffect: function () {
      var that = this;
      if (!this._samples || this._applying) return;
      this.stopPlayback();
      this._applying = true;
      var preset = this.data.presets[this.data.presetIndex];
      wx.showLoading({ title: '处理中', mask: true });
      setTimeout(function () {
        try {
          var out = fx.applyEffect(that._samples, preset.factor, that._config.withReverb);
          var wav = fx.encodeWav(out, SAMPLE_RATE);
          var path = wx.env.USER_DATA_PATH + '/vts_' + that._config.filePrefix + '_' + Date.now() + '.wav';
          var fs = wx.getFileSystemManager();
          fs.writeFile({
            filePath: path,
            data: wav,
            success: function () {
              wx.hideLoading();
              that._applying = false;
              that._processedPath = path;
              var durSec = (that._samples.length / SAMPLE_RATE) / preset.factor;
              that.setData({
                phase: 'result',
                processed: {
                  label: preset.label,
                  tag: preset.tag,
                  durationText: durSec.toFixed(1) + ' 秒'
                },
                playing: false,
                saving: false,
                saved: false
              });
            },
            fail: function () {
              wx.hideLoading();
              that._applying = false;
              wx.showToast({ title: '处理失败，请重试', icon: 'none' });
            }
          });
        } catch (err) {
          wx.hideLoading();
          that._applying = false;
          wx.showToast({ title: '处理失败，请重试', icon: 'none' });
        }
      }, 60);
    },

    // ---------- 试听 ----------

    onTogglePlay: function () {
      if (this.data.playing) {
        this.stopPlayback();
        return;
      }
      if (!this._processedPath) return;
      this._audio.stop();
      this._audio.src = this._processedPath;
      this._audio.play();
      this.setData({ playing: true });
    },

    stopPlayback: function () {
      if (this._audio) {
        try { this._audio.stop(); } catch (_) {}
      }
      if (this.data.playing) this.setData({ playing: false });
    },

    onAudioEnded: function () {
      this.setData({ playing: false });
    },

    onAudioError: function () {
      this.setData({ playing: false });
      wx.showToast({ title: '播放失败，请重试', icon: 'none' });
    },

    // ---------- 保存 / 分享 / 重录 ----------

    onSave: function () {
      var that = this;
      if (!this._processedPath || this.data.saved || this.data.saving) return;
      this.setData({ saving: true });
      var dest = wx.env.USER_DATA_PATH + '/voicetosong_' + this._config.filePrefix + '_' +
        (this.data.presetIndex + 1) + '_' + Date.now() + '.wav';
      var fs = wx.getFileSystemManager();
      fs.copyFile({
        srcPath: this._processedPath,
        destPath: dest,
        success: function () {
          that.setData({ saving: false, saved: true });
          wx.showToast({ title: '已保存到本地', icon: 'success' });
        },
        fail: function () {
          that.setData({ saving: false });
          wx.showToast({ title: '保存失败，请重试', icon: 'none' });
        }
      });
    },

    onRestart: function () {
      this.stopPlayback();
      this._samples = null;
      this._processedPath = '';
      this.setData({
        phase: 'setup',
        processed: null,
        playing: false,
        saved: false,
        saving: false,
        recordDurationText: ''
      });
    },

    onBack: function () {
      wx.navigateBack({
        fail: function () { wx.reLaunch({ url: '/pages/index/index' }); }
      });
    },

    onShareAppMessage: function () {
      return {
        title: this._config.shareTitle,
        path: this._config.pagePath
      };
    }
  };
}

module.exports = createEffectPage;

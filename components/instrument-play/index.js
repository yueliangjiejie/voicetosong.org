const instruments = require('../../data/instruments.js');
const notesUtil = require('../../utils/notes.js');
const synth = require('../../lib/instr-synth.js');
const nav = require('../../utils/nav.js');

// 手风琴右手键盘：C4–C6 共 15 白键 + 10 黑键（与虚拟钢琴同构）
const WHITE_MIDIS = [60, 62, 64, 65, 67, 69, 71, 72, 74, 76, 77, 79, 81, 83, 84];
const BLACK_MIDIS = [61, 63, 66, 68, 70, 73, 75, 78, 80, 82];

function buildKeyboard() {
  var whiteW = 100 / WHITE_MIDIS.length;
  var blackW = whiteW * 0.62;
  var whites = WHITE_MIDIS.map(function (midi) {
    return { midi: midi, name: notesUtil.midiToName(midi), id: 'k' + midi };
  });
  var blacks = BLACK_MIDIS.map(function (midi) {
    var nextWhiteIdx = 0;
    for (var i = 0; i < WHITE_MIDIS.length; i++) {
      if (WHITE_MIDIS[i] > midi) {
        nextWhiteIdx = i;
        break;
      }
    }
    return {
      midi: midi,
      name: notesUtil.midiToName(midi),
      id: 'k' + midi,
      leftPct: (nextWhiteIdx * whiteW - blackW / 2).toFixed(2)
    };
  });
  return { whites: whites, blacks: blacks, blackKeyW: blackW.toFixed(2) };
}

Component({
  options: { addGlobalClass: true },
  properties: {
    type: { type: String, value: 'marimba' }
  },
  data: {
    navTop: 0,
    navRowHeight: 44,
    navRight: 104,
    name: '',
    hint: '',
    layout: 'bars',
    keys: [],
    whites: [],
    blacks: [],
    blackKeyW: '0',
    strings: [],
    pads: [],
    activeKey: '',
    recording: false,
    playing: false,
    statusText: ''
  },
  lifetimes: {
    attached: function () {
      this._events = [];
      this._playTimers = [];
      this._playToken = 0;
      this._flashTimer = null;
      this._recTimer = null;
      this._recStart = 0;
      this._audioTipped = false;
      this.buildView();
    },
    detached: function () {
      this.teardown();
    }
  },
  pageLifetimes: {
    show: function () {
      wx.hideShareMenu({ menus: ['shareTimeline'] });
    },
    hide: function () {
      this.teardown();
    },
    unload: function () {
      this.teardown();
    }
  },
  methods: {
    teardown: function () {
      this.stopPlayback();
      this.stopRecording();
      if (this._flashTimer) {
        clearTimeout(this._flashTimer);
        this._flashTimer = null;
      }
    },

    buildView: function () {
      var cfg = instruments[this.data.type] || instruments.marimba;
      var m = nav.getNavMetrics(44, 8);
      var patch = {
        navTop: m.navTop,
        navRowHeight: m.navRowHeight,
        navRight: m.navRight,
        name: cfg.name,
        hint: cfg.hint,
        layout: cfg.layout
      };
      if (cfg.layout === 'bars') {
        patch.keys = cfg.notes.map(function (midi) {
          return { midi: midi, name: notesUtil.midiToName(midi), id: 'm' + midi };
        });
      } else if (cfg.layout === 'keys') {
        var kb = buildKeyboard();
        patch.whites = kb.whites;
        patch.blacks = kb.blacks;
        patch.blackKeyW = kb.blackKeyW;
      } else if (cfg.layout === 'strings') {
        var min = Math.min.apply(null, cfg.strings);
        var max = Math.max.apply(null, cfg.strings);
        var span = Math.max(1, max - min);
        patch.strings = cfg.strings.map(function (midi) {
          return {
            midi: midi,
            name: notesUtil.midiToName(midi),
            id: 's' + midi,
            gauge: Math.round(2 + ((max - midi) / span) * 3)
          };
        });
      } else if (cfg.layout === 'pads') {
        patch.pads = cfg.pads.map(function (p) {
          return { padId: p.padId, id: 'p' + p.padId, name: p.name };
        });
      }
      this.setData(patch);
      this.updateStatus();
    },

    // ---------- 发声与录音 ----------

    trigger: function (spec, key) {
      var that = this;
      synth.playSpec(spec).then(function (res) {
        if (!res || !res.ok) {
          if (!that._audioTipped) {
            that._audioTipped = true;
            wx.showToast({ title: '当前环境无法播放声音', icon: 'none' });
          }
        }
      });
      if (this.data.recording && !this.data.playing) {
        this._events.push({ spec: spec, key: key, t: Date.now() - this._recStart });
        this.updateStatus();
      }
      this.flash(key);
    },

    flash: function (key) {
      var that = this;
      this.setData({ activeKey: key });
      if (this._flashTimer) clearTimeout(this._flashTimer);
      this._flashTimer = setTimeout(function () {
        that.setData({ activeKey: '' });
      }, 160);
    },

    onTapBar: function (e) {
      var midi = Number(e.currentTarget.dataset.midi);
      this.trigger({ type: 'pitch', instrument: this.data.type, midi: midi }, 'm' + midi);
    },

    onTapKey: function (e) {
      var midi = Number(e.currentTarget.dataset.midi);
      this.trigger({ type: 'pitch', instrument: this.data.type, midi: midi }, 'k' + midi);
    },

    onTapString: function (e) {
      var midi = Number(e.currentTarget.dataset.midi);
      this.trigger({ type: 'pitch', instrument: this.data.type, midi: midi }, 's' + midi);
    },

    onTapPad: function (e) {
      var pad = e.currentTarget.dataset.pad;
      this.trigger({ type: 'drum', pad: pad }, 'p' + pad);
    },

    onToggleRecord: function () {
      if (this.data.recording) {
        this.stopRecording();
      } else {
        this.startRecording();
      }
    },

    startRecording: function () {
      this.stopPlayback();
      this._events = [];
      this._recStart = Date.now();
      this.setData({ recording: true });
      this.updateStatus();
      var that = this;
      this._recTimer = setTimeout(function () {
        if (that.data.recording) {
          that.stopRecording();
          wx.showToast({ title: '录音已达 60 秒上限', icon: 'none' });
        }
      }, 60000);
    },

    stopRecording: function () {
      if (this._recTimer) {
        clearTimeout(this._recTimer);
        this._recTimer = null;
      }
      if (!this.data.recording) return;
      this.setData({ recording: false });
      this.updateStatus();
    },

    onPlayback: function () {
      if (this.data.playing) {
        this.stopPlayback();
        return;
      }
      if (!this._events.length) {
        wx.showToast({ title: '还没有录音，先录一段吧', icon: 'none' });
        return;
      }
      this._playToken += 1;
      var token = this._playToken;
      var that = this;
      var base = this._events[0].t;
      var lastDelay = 0;
      this.setData({ playing: true });
      this.updateStatus();
      this._events.forEach(function (ev) {
        var delay = Math.max(0, ev.t - base);
        if (delay > lastDelay) lastDelay = delay;
        var timer = setTimeout(function () {
          if (token !== that._playToken) return;
          that.trigger(ev.spec, ev.key);
        }, delay);
        that._playTimers.push(timer);
      });
      var endTimer = setTimeout(function () {
        if (token !== that._playToken) return;
        that.setData({ playing: false });
        that.updateStatus();
      }, lastDelay + 400);
      this._playTimers.push(endTimer);
    },

    stopPlayback: function () {
      this._playToken += 1;
      this._playTimers.forEach(function (t) { clearTimeout(t); });
      this._playTimers = [];
      if (this.data.playing) {
        this.setData({ playing: false });
        this.updateStatus();
      }
    },

    onClear: function () {
      this.stopPlayback();
      this._events = [];
      this.updateStatus();
      wx.showToast({ title: '已清除录音', icon: 'none' });
    },

    updateStatus: function () {
      var text;
      if (this.data.recording) {
        text = '录音中 · 已录 ' + this._events.length + ' 音';
      } else if (this._events.length) {
        text = '已录 ' + this._events.length + ' 音';
      } else {
        text = this.data.hint;
      }
      this.setData({ statusText: text });
    },

    onBack: function () {
      wx.navigateBack({ fail: function () { wx.reLaunch({ url: '/pages/index/index' }); } });
    }
  }
});

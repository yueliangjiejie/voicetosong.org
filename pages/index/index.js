const nav = require('../../utils/nav');
const trainingService = require('../../services/training-service');
const icons = require('../../utils/mt-icons');

const ENTRIES = [
  { key: 'pitch', name: '音准训练', desc: '跟唱示范音，实时看音分偏差', icon: icons['tool.pitch'], url: '/pages/pitch-train/pitch-train' },
  { key: 'absolute', name: '绝对音感测试', desc: '听音点琴键，10 题定级', icon: icons['tool.absolute'], url: '/pages/absolute-pitch/absolute-pitch' },
  { key: 'interval', name: '练耳', desc: '听音程辨大小，逐级挑战', icon: icons['tool.ear'], url: '/pages/ear-training/ear-training' },
  { key: 'chord', name: '和弦听辨', desc: '听和弦辨明暗，10 题定级', icon: icons['tool.chord'], url: '/pages/chord-train/chord-train' },
  { key: 'scale', name: '音阶练习', desc: '音阶逐音高亮，看清键位分布', icon: icons['tool.scale'], url: '/pages/scale-practice/scale-practice' },
  { key: 'rhythm', name: '节奏训练', desc: '跟节拍点击跟打，按准确率进阶', icon: icons['tool.rhythm'], url: '/pages/rhythm-train/rhythm-train' },
  { key: 'voice', name: '嗓音评分', desc: '录一段清唱，生成评分与点评', icon: icons['tool.voice'], url: '/pages/voice-score/voice-score' },
  { key: 'piano', name: '钢琴练习区', desc: '虚拟钢琴实时发声，跟弹经典曲目', icon: icons['tool.piano'], url: '/pages/piano-practice/piano-practice' },
  { key: 'marimba', name: '木琴', desc: '排键式木琴，点击琴键敲击发声', badge: '木', url: '/pages/marimba-play/marimba-play', group: 'instrument' },
  { key: 'kalimba', name: '卡林巴', desc: '拇指琴 C 调音位，空灵音色点击即弹', badge: '卡', url: '/pages/kalimba-play/kalimba-play', group: 'instrument' },
  { key: 'guitar', name: '吉他', desc: '六根空弦拨弦发声，横屏可录音回放', badge: '吉', url: '/pages/guitar-play/guitar-play', group: 'instrument' },
  { key: 'ukulele', name: '尤克里里', desc: '四根空弦轻快拨弦，横屏可录音回放', badge: '尤', url: '/pages/ukulele-play/ukulele-play', group: 'instrument' },
  { key: 'violin', name: '小提琴', desc: '四根琴弦拉出长音，横屏可录音回放', badge: '弦', url: '/pages/violin-play/violin-play', group: 'instrument' },
  { key: 'accordion', name: '手风琴', desc: '右手键盘风箱长音，C4–C6 点击即响', badge: '风', url: '/pages/accordion-play/accordion-play', group: 'instrument' },
  { key: 'drums', name: '架子鼓', desc: '八块打击垫，底鼓军鼓踩镲自由组合', badge: '鼓', url: '/pages/drums-play/drums-play', group: 'instrument' },
  { key: 'keylearn', name: '认识琴键', desc: '点琴键听音认名，学键盘基础', icon: icons['tool.piano'], url: '/pages/key-learn/key-learn' },
  { key: 'tuner', name: '通用调音器', desc: '对麦克风听音，看指针与音分偏差', icon: icons['tool.pitch'], url: '/pages/tuner/tuner' },
  { key: 'metronome', name: '节拍器', desc: '稳定节拍与重拍提示，可存常用速度', icon: icons['tool.rhythm'], url: '/pages/metronome/metronome' },
  { key: 'history', name: '历史记录', desc: '回看音域测试与训练成绩', icon: icons['nav.history'], url: '/pages/history/history' },
  { key: 'fifths', name: '五度圈', desc: '12 个调的调号与和弦，点击即听', icon: icons['tool.circle'], url: '/pages/fifths/fifths', group: 'music' },
  { key: 'progression', name: '和弦进行', desc: '选调和风格，生成并试听常用进行', icon: icons['tool.progression'], url: '/pages/progression/progression', group: 'music' },
  { key: 'transpose', name: '变调工具', desc: '一串和弦整体升降，实时对比试听', icon: icons['tool.transpose'], url: '/pages/transpose/transpose', group: 'music' },
  { key: 'chorddict', name: '钢琴和弦表', desc: '选根音与类型，看键盘按法并试听', icon: icons['tool.chorddict'], url: '/pages/chord-dict/chord-dict', group: 'music' },
  { key: 'pitchdetector', name: '音高检测器', desc: '对麦克风哼唱，大字报出音高', icon: icons['tool.detector'], url: '/pages/pitch-detector/pitch-detector', group: 'music' }
];

const HERO_ENTRIES = [
  { key: 'pitchup', name: '升调·高亢', desc: 'sped up / nightcore，清唱加速变高亢', icon: icons['hero.pitchup'], url: '/pages/pitch-up/pitch-up' },
  { key: 'slowvibe', name: '降调·氛围', desc: 'slowed + reverb / vaporwave，放慢加混响', icon: icons['hero.slowvibe'], url: '/pages/slow-vibe/slow-vibe' },
  { key: 'test', name: '音域测试', desc: '录一段演唱，测出最低音与最高音', icon: icons['hero.voicetest'], url: '/pages/test/test' }
];

Page({
  data: {
    navTop: 0,
    navRowHeight: 44,
    navRight: 104,
    bodyGap: 32,
    icons: { mic: icons['hero.voicetest'] },
    heroEntries: HERO_ENTRIES,
    mainEntries: ENTRIES.filter((t) => !t.group).map((t) => Object.assign({ bestText: '' }, t)),
    musicEntries: ENTRIES.filter((t) => t.group === 'music'),
    instrumentEntries: ENTRIES.filter((t) => t.group === 'instrument')
  },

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
    this.fetchTrainingBest();
  },

  fetchTrainingBest() {
    trainingService.listRecords(0, 50).then((data) => {
      const best = {};
      (data.list || []).forEach((r) => {
        if (typeof r.score === 'number' && (best[r.type] == null || r.score > best[r.type])) {
          best[r.type] = r.score;
        }
      });
      const entries = this.data.mainEntries.map((t) => {
        const b = best[t.key];
        let bestText = '';
        if (b != null) {
          if (t.key === 'pitch') bestText = '最好 第' + b + '关';
          else if (t.key === 'absolute') bestText = '最好 ' + b + '/10';
          else if (t.key === 'interval') bestText = '最好 ' + b + '/12';
          else if (t.key === 'chord') bestText = '最好 ' + b + '/10';
          else if (t.key === 'rhythm') bestText = '最好 ' + b + '/6 段';
          else if (t.key === 'voice') bestText = '最好 ' + b + ' 分';
        }
        return Object.assign({}, t, { bestText: bestText });
      });
      this.setData({ mainEntries: entries });
    }).catch(() => {});
  },

  onOpenHero(e) {
    const url = e.currentTarget.dataset.url;
    if (url) wx.navigateTo({ url });
  },

  onOpenEntry(e) {
    const key = e.currentTarget.dataset.key;
    const all = this.data.mainEntries.concat(this.data.musicEntries, this.data.instrumentEntries);
    const entry = all.find((t) => t.key === key);
    if (entry) wx.navigateTo({ url: entry.url });
  }
});

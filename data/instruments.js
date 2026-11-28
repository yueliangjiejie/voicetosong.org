// 虚拟乐器配置：布局形态、音位与说明
module.exports = {
  marimba: {
    name: '木琴',
    layout: 'bars',
    hint: '排键式木琴 · 点击琴键敲击发声',
    notes: [60, 62, 64, 65, 67, 69, 71, 72, 74, 76, 77, 79, 81, 83, 84]
  },
  kalimba: {
    name: '卡林巴',
    layout: 'bars',
    hint: '拇指琴 C 调音位 · C4–C5',
    notes: [60, 62, 64, 65, 67, 69, 71, 72]
  },
  guitar: {
    name: '吉他',
    layout: 'strings',
    hint: '六根空弦 · 点击琴弦拨响',
    strings: [40, 45, 50, 55, 59, 64]
  },
  ukulele: {
    name: '尤克里里',
    layout: 'strings',
    hint: '四根空弦 · 点击琴弦拨响',
    strings: [67, 60, 64, 69]
  },
  violin: {
    name: '小提琴',
    layout: 'strings',
    hint: '四根琴弦 · 点击拉出长音',
    strings: [55, 62, 69, 76]
  },
  accordion: {
    name: '手风琴',
    layout: 'keys',
    hint: '右手键盘 · C4–C6 风箱长音'
  },
  drums: {
    name: '架子鼓',
    layout: 'pads',
    hint: '打击垫 · 底鼓军鼓踩镲嗵鼓',
    pads: [
      { padId: 'kick', name: '底鼓' },
      { padId: 'snare', name: '军鼓' },
      { padId: 'hihat', name: '踩镲' },
      { padId: 'crash', name: '吊镲' },
      { padId: 'tomHigh', name: '高音嗵' },
      { padId: 'tomMid', name: '中音嗵' },
      { padId: 'tomLow', name: '低音嗵' },
      { padId: 'ride', name: '叮叮镲' }
    ]
  }
};

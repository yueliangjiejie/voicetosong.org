var createEffectPage = require('../../lib/effect-page');

Page(createEffectPage({
  heroTitle: '升调·高亢',
  heroTag: 'sped up / nightcore',
  heroDesc: '录一段清唱，加速处理后节奏与音高一起上扬，人声更清亮高亢，秒变 nightcore 质感',
  applyLabel: '应用升调',
  presets: [
    { factor: 1.15, label: '轻快', tag: '1.15×' },
    { factor: 1.25, label: '经典 nightcore', tag: '1.25×' },
    { factor: 1.35, label: '高亢', tag: '1.35×' }
  ],
  withReverb: false,
  filePrefix: 'pitchup',
  shareTitle: 'voicetosong · 升调·高亢：把清唱变成 nightcore',
  pagePath: '/pages/pitch-up/pitch-up'
}));

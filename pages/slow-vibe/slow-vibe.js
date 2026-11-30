var createEffectPage = require('../../lib/effect-page');

Page(createEffectPage({
  heroTitle: '降调·氛围',
  heroTag: 'slowed + reverb / vaporwave',
  heroDesc: '录一段清唱，放慢节奏并叠上空间混响，声音沉进雾里，氛围感直接拉满',
  applyLabel: '应用放慢+混响',
  presets: [
    { factor: 0.85, label: '微慢', tag: '0.85×' },
    { factor: 0.75, label: '慢速', tag: '0.75×' },
    { factor: 0.65, label: '深慢', tag: '0.65×' }
  ],
  withReverb: true,
  filePrefix: 'slowvibe',
  shareTitle: 'voicetosong · 降调·氛围：把清唱变成 slowed + reverb',
  pagePath: '/pages/slow-vibe/slow-vibe'
}));

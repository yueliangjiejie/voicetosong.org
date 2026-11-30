// 嗓音类型判定与适合歌曲推荐（音域为常见教科书参考区间，十二平均律 MIDI 编号）
var notes = require('./notes');

var VOICE_TYPES = [
  { key: 'soprano', name: '女高音', low: 60, high: 84, desc: '音色明亮通透，高音区轻松自如，适合演唱明亮抒情的旋律。' },
  { key: 'mezzo', name: '女中音', low: 57, high: 81, desc: '中音区温暖饱满，高低衔接自然，能驾驭的曲目范围很广。' },
  { key: 'alto', name: '女低音', low: 53, high: 77, desc: '低音区浑厚有磁性，中低音表现力突出，是少见而珍贵的音色。' },
  { key: 'tenor', name: '男高音', low: 48, high: 72, desc: '高音区明亮有穿透力，能轻松驾驭高亢昂扬的旋律线。' },
  { key: 'baritone', name: '男中音', low: 45, high: 69, desc: '中音区厚实稳重，音域宽泛均衡，是最常见的男声声部。' },
  { key: 'bass', name: '男低音', low: 40, high: 64, desc: '低音区深沉浑厚，是男声中最低、最有分量的声部。' }
];

// 性别对应的声部组：女声只在三个女声声部内比较，男声只在三个男声声部内比较
var GENDER_GROUPS = {
  female: ['soprano', 'mezzo', 'alto'],
  male: ['tenor', 'baritone', 'bass']
};

var TYPE_MAP = {};
for (var i = 0; i < VOICE_TYPES.length; i++) {
  TYPE_MAP[VOICE_TYPES[i].key] = VOICE_TYPES[i];
}

// 按用户音域与声部窗口的重叠度评分：重叠半音数 / min(用户音域跨度, 声部窗口跨度)，
// 重叠度相同时取音区中心更接近者；只在所选性别的三个声部内打分，
// 避免女性中低音区被误判为男声声部
function classifyVoiceType(lowMidi, highMidi, gender) {
  var keys = GENDER_GROUPS[gender] || GENDER_GROUPS.female;
  var userMid = (lowMidi + highMidi) / 2;
  var userSpan = highMidi - lowMidi;
  var best = null;
  for (var i = 0; i < keys.length; i++) {
    var t = TYPE_MAP[keys[i]];
    var inter = Math.min(highMidi, t.high) - Math.max(lowMidi, t.low);
    if (inter < 0) inter = 0;
    var typeSpan = t.high - t.low;
    var denom = Math.min(userSpan, typeSpan);
    var score = denom > 0 ? inter / denom : 0;
    var midDiff = Math.abs(userMid - (t.low + t.high) / 2);
    if (!best || score > best.score + 1e-9 ||
      (Math.abs(score - best.score) <= 1e-9 && midDiff < best.midDiff - 1e-9)) {
      best = { type: t, score: score, midDiff: midDiff };
    }
  }
  return best.type;
}

// 经典歌曲参考音域（常见演唱版本的近似区间，实际因唱法而异）
var SONGS = [
  { title: '小星星', artist: '民间童谣', low: 60, high: 69 },
  { title: '送别', artist: '李叔同 填词', low: 60, high: 72 },
  { title: '茉莉花', artist: '江苏民歌', low: 60, high: 72 },
  { title: '月亮代表我的心', artist: '邓丽君', low: 55, high: 74 },
  { title: '橄榄树', artist: '齐豫', low: 53, high: 74 },
  { title: '平凡之路', artist: '朴树', low: 45, high: 72 },
  { title: '成都', artist: '赵雷', low: 45, high: 69 },
  { title: '夜空中最亮的星', artist: '逃跑计划', low: 57, high: 76 },
  { title: '北国之春', artist: '蒋大为', low: 41, high: 65 }
];

// 推荐 2-3 首落在用户音域内的歌曲；不足两首时放宽为重叠度最高的两首
function recommendSongs(lowMidi, highMidi) {
  var scored = [];
  for (var i = 0; i < SONGS.length; i++) {
    var s = SONGS[i];
    var inter = Math.min(highMidi, s.high) - Math.max(lowMidi, s.low);
    if (inter < 0) inter = 0;
    if (inter > 0) {
      scored.push({ song: s, fit: inter / (s.high - s.low) });
    }
  }
  scored.sort(function (a, b) { return b.fit - a.fit; });
  var picked = [];
  for (var j = 0; j < scored.length && picked.length < 3; j++) {
    if (scored[j].fit >= 0.6) picked.push(scored[j]);
  }
  if (picked.length < 2) picked = scored.slice(0, 2);
  return picked.map(function (c) {
    return {
      title: c.song.title,
      artist: c.song.artist,
      lowName: notes.midiToName(c.song.low),
      highName: notes.midiToName(c.song.high)
    };
  });
}

module.exports = {
  VOICE_TYPES: VOICE_TYPES,
  classifyVoiceType: classifyVoiceType,
  recommendSongs: recommendSongs
};

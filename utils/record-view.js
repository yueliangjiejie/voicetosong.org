const notes = require('./notes');

// 将云端记录格式化为列表渲染结构
function formatRecord(r) {
  const lowMidi = r.lowMidi;
  const highMidi = r.highMidi;
  const semitones = typeof r.semitones === 'number' ? r.semitones : highMidi - lowMidi;
  const span = notes.MAX_MIDI - notes.MIN_MIDI;
  const detail = Array.isArray(r.detailNotes)
    ? r.detailNotes.map((d) => ({ midi: d.midi, name: d.name, stable: !!d.stable }))
    : [];
  const songs = Array.isArray(r.songItems)
    ? r.songItems.map((s) => ({
        title: s.title,
        artist: s.artist,
        rangeText: s.lowName + ' – ' + s.highName
      }))
    : [];
  return {
    id: r._id,
    lowName: r.lowName,
    highName: r.highName,
    semitones: semitones,
    spanText: semitones + ' 个半音 · ' + notes.spanDescription(semitones),
    dateText: r.testDate,
    barLeft: (((lowMidi - notes.MIN_MIDI) / span) * 100).toFixed(1),
    barWidth: (((highMidi - lowMidi) / span) * 100).toFixed(1),
    voiceType: r.voiceType || '',
    voiceDesc: r.voiceDesc || '',
    detail: detail,
    songs: songs,
    expanded: false
  };
}

module.exports = { formatRecord: formatRecord };

// 训练记录的展示格式化
var TYPE_LABELS = {
  pitch: '音准训练',
  absolute: '绝对音感',
  interval: '练耳',
  chord: '和弦听辨',
  scale: '音阶练习',
  rhythm: '节奏训练',
  voice: '嗓音评分',
  piano: '钢琴练习'
};

function typeLabel(type) {
  return TYPE_LABELS[type] || '训练';
}

// 将云端训练记录格式化为列表渲染结构
function formatTrainingRecord(r) {
  return {
    id: r._id,
    type: r.type,
    typeLabel: typeLabel(r.type),
    score: r.score,
    scoreText: r.scoreText,
    level: typeof r.level === 'number' ? r.level : null,
    detail: Array.isArray(r.detail) ? r.detail : [],
    dateText: r.testDate
  };
}

module.exports = {
  typeLabel: typeLabel,
  formatTrainingRecord: formatTrainingRecord
};

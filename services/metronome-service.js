// 节拍器常用速度的云端读写（经云函数访问云数据库）
function callService(action, params) {
  return wx.cloud.callFunction({
    name: 'metronome-service',
    data: { action: action, params: params || {} }
  }).then(function (res) {
    var payload = res && res.result;
    if (!payload || !payload.ok) {
      var message = payload && payload.error && payload.error.message
        ? payload.error.message
        : '服务暂时不可用，请稍后再试';
      return Promise.reject(new Error(message));
    }
    return payload.data;
  });
}

function list() {
  return callService('list', {});
}

function add(bpm) {
  return callService('add', { bpm: bpm });
}

function remove(id) {
  return callService('remove', { id: id });
}

module.exports = {
  list: list,
  add: add,
  remove: remove
};

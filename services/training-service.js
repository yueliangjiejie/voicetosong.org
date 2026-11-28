// 嗓音训练成绩的云端读写（经云函数访问云数据库）
function callService(action, params) {
  return wx.cloud.callFunction({
    name: 'training-service',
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

function addRecord(record) {
  return callService('add', record);
}

function listRecords(offset, pageSize, type) {
  var params = { offset: offset || 0, pageSize: pageSize || 20 };
  if (type) params.type = type;
  return callService('list', params);
}

function removeRecord(id) {
  return callService('remove', { id: id });
}

module.exports = {
  addRecord: addRecord,
  listRecords: listRecords,
  removeRecord: removeRecord
};

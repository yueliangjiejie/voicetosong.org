// Shared CDN fonts for ordinary WXML text. Importing this module starts no request.
const CATALOG = {
  kai: {
    family: 'WxaCardKai',
    url: 'https://res8.wxqcloud.qq.com.cn/devplatform/assets/WxaCardKai-Regular-gb2312-v0.3.ttf'
  },
  song: {
    family: 'WxaCardSong',
    url: 'https://res8.wxqcloud.qq.com.cn/devplatform/assets/WxaCardSong-Regular-gb2312-v0.3.ttf'
  }
};
const requests = Object.create(null);

function loadOne(id) {
  if (!Object.prototype.hasOwnProperty.call(CATALOG, id)) {
    return Promise.resolve({ id, status: 'unsupported-font' });
  }
  const previous = requests[id];
  if (previous && (previous.status === 'loading' || previous.status === 'loaded')) {
    return previous.promise;
  }
  if (typeof wx === 'undefined' || typeof wx.loadFontFace !== 'function') {
    return Promise.resolve({ id, status: 'unavailable' });
  }
  const font = CATALOG[id];
  const request = { status: 'loading', promise: null };
  let resolveResult;
  request.promise = new Promise(function (resolve) { resolveResult = resolve; });
  requests[id] = request;
  function finish(status, error) {
    if (request.status !== 'loading') return;
    request.status = status;
    resolveResult({ id, family: font.family, status, error: error || null });
  }
  try {
    wx.loadFontFace({
      family: font.family,
      source: 'url("' + font.url + '")',
      global: true,
      scopes: ['webview'],
      desc: { style: 'normal', weight: 'normal' },
      success: function () { finish('loaded'); },
      fail: function (result) { finish('failed', result && result.status || 'loadFontFace failed'); }
    });
  } catch (error) {
    finish('failed', error && error.message || 'loadFontFace threw');
  }
  return request.promise;
}

// Results never reject on font/network failures; keep system-font fallbacks in WXSS.
// Concurrent/successful loads are reused. A later explicit call may retry a failure.
function loadFonts(ids) {
  if (!Array.isArray(ids)) return Promise.resolve([]);
  return Promise.all(ids.map(loadOne));
}

module.exports = { loadFonts };

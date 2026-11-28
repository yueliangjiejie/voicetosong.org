// 自定义导航的胶囊对齐与正文间距计算
function getNavMetrics(navRowHeight, navContentGap) {
  var win = wx.getWindowInfo ? wx.getWindowInfo() : wx.getSystemInfoSync();
  var statusBarHeight = win.statusBarHeight || 0;
  var menu = null;
  try {
    menu = wx.getMenuButtonBoundingClientRect();
  } catch (_) {}
  var valid = menu &&
    [menu.top, menu.bottom, menu.height, menu.left].every(function (v) { return Number.isFinite(v); }) &&
    menu.height > 0 && menu.top >= 0 && menu.bottom > menu.top &&
    menu.left > 0 && menu.left < win.windowWidth;
  var centerY = valid ? menu.top + menu.height / 2 : statusBarHeight + navRowHeight / 2;
  var navTop = centerY - navRowHeight / 2;
  var headerHeight = navTop + navRowHeight;
  var navRight = valid ? win.windowWidth - menu.left + 12 : 104;
  var bodyTop = Math.max(headerHeight, valid ? menu.bottom : headerHeight) + navContentGap;
  return {
    navTop: navTop,
    navRowHeight: navRowHeight,
    headerHeight: headerHeight,
    navRight: navRight,
    bodyTop: bodyTop,
    bodyGap: bodyTop - headerHeight
  };
}

module.exports = { getNavMetrics: getNavMetrics };

const { getPrimaryDisplayInfo } = require('./apis/getPrimaryDisplayInfo.js');
const { getCustomDisplayInfo } = require('./apis/getCustomDisplayInfo.js');
const { getConfirmationDisplayInfo } = require('./apis/getConfirmationDisplayInfo.js');

if (wx && wx.modelContext && wx.modelContext.registerAPI) {
  wx.modelContext.registerAPI('getPrimaryDisplayInfo', getPrimaryDisplayInfo);
  wx.modelContext.registerAPI('getCustomDisplayInfo', getCustomDisplayInfo);
  wx.modelContext.registerAPI('getConfirmationDisplayInfo', getConfirmationDisplayInfo);
} else {
  const { registerAtomicAPI } = wx.agentKit;
  registerAtomicAPI('getPrimaryDisplayInfo', getPrimaryDisplayInfo);
  registerAtomicAPI('getCustomDisplayInfo', getCustomDisplayInfo);
  registerAtomicAPI('getConfirmationDisplayInfo', getConfirmationDisplayInfo);
}

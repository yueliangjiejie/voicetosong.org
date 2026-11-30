// __AIDEV_INJECT__BEGIN__
(() => {
  var __defProp = Object.defineProperty;
  var __defProps = Object.defineProperties;
  var __getOwnPropDescs = Object.getOwnPropertyDescriptors;
  var __getOwnPropSymbols = Object.getOwnPropertySymbols;
  var __hasOwnProp = Object.prototype.hasOwnProperty;
  var __propIsEnum = Object.prototype.propertyIsEnumerable;
  var __defNormalProp = (obj, key, value) => key in obj ? __defProp(obj, key, { enumerable: true, configurable: true, writable: true, value }) : obj[key] = value;
  var __spreadValues = (a, b) => {
    for (var prop in b || (b = {}))
      if (__hasOwnProp.call(b, prop))
        __defNormalProp(a, prop, b[prop]);
    if (__getOwnPropSymbols)
      for (var prop of __getOwnPropSymbols(b)) {
        if (__propIsEnum.call(b, prop))
          __defNormalProp(a, prop, b[prop]);
      }
    return a;
  };
  var __spreadProps = (a, b) => __defProps(a, __getOwnPropDescs(b));

  // public/injectCode/base.ts
  var REQUEST_SUCCESS_CODE = 0;
  function handleApiError(errMsg, options, reject, createErrorResult) {
    var _a, _b;
    const errorResult = createErrorResult(errMsg);
    (_a = options.fail) == null ? void 0 : _a.call(options, { errMsg });
    (_b = options.complete) == null ? void 0 : _b.call(options, errorResult);
    reject(new Error(errMsg));
  }
  function handleApiSuccess(data, apiName, options, resolve, createResult) {
    var _a, _b;
    const result = createResult(data, `${apiName}:ok`);
    (_a = options.success) == null ? void 0 : _a.call(options, result);
    (_b = options.complete) == null ? void 0 : _b.call(options, result);
    resolve(result);
  }
  function operateWXDataPipe(requestBody) {
    const { apiName, data, options = { requestInQueue: false } } = requestBody;
    return new Promise((resolve, reject) => {
      const wx2 = globalThis.wx;
      wx2.operateWXData(__spreadProps(__spreadValues({
        apiName,
        reqData: __spreadValues({}, data)
      }, options), {
        complete(res) {
          var _a;
          console.log(
            `operateWXDataPipe: ${apiName} reqData: ${JSON.stringify(
              data
            )} res: ${JSON.stringify(res)}`
          );
          const isSuccess = ((_a = res.respData) == null ? void 0 : _a.err_no) === REQUEST_SUCCESS_CODE;
          const result = isSuccess ? JSON.parse(res.rawData) : null;
          resolve({
            success: isSuccess,
            data: result,
            code: res.respData.err_no,
            errorMsg: res.respData.err_msg || res.errMsg
          });
        }
      }));
    });
  }

  // public/injectCode/api/getNanoTimeline.ts
  async function getNanoTimeline(options) {
    var _a, _b, _c, _d, _e;
    if (!options) {
      options = {};
    }
    const wx2 = globalThis.wx;
    const tokenResult = await operateWXDataPipe({
      apiName: "GenAidevTokenByWebapi",
      data: {}
    });
    console.log("GenAidevTokenByWebapi: result", tokenResult);
    if (!tokenResult.success) {
      const errMsg = "getNanoTimeline:fail tokenResult is not success";
      const errorResult = { errMsg };
      (_a = options.fail) == null ? void 0 : _a.call(options, { errMsg });
      (_b = options.complete) == null ? void 0 : _b.call(options, errorResult);
      return errorResult;
    }
    const token = (_c = tokenResult.data) == null ? void 0 : _c.access_token;
    const count = options.count || 200;
    const max_id = options.max_id;
    const need_comment_like = options.need_comment_like;
    const need_bifriends = options.need_bifriends;
    const url = `https://servicewechat.com/aistream/wxaaidev/commroute/getnanotimeline?aidev_token=${token}`;
    const requestBody = {
      count
    };
    if (max_id !== void 0 && max_id !== null) {
      requestBody.max_id = max_id;
    }
    if (need_comment_like !== void 0) {
      requestBody.need_comment_like = need_comment_like;
    }
    if (need_bifriends !== void 0) {
      requestBody.need_bifriends = need_bifriends;
    }
    const createErrorResult = (errMsg) => ({
      errMsg
    });
    const createSuccessResult = (data, errMsg) => ({
      data,
      errMsg
    });
    try {
      const result = await new Promise(
        (resolve, reject) => {
          wx2.request({
            url,
            method: "POST",
            data: requestBody,
            header: {
              "Content-Type": "application/json"
            },
            success: (resp) => {
              console.log("getNanoTimeline: resp", resp);
              try {
                const res = resp.data;
                if (!res || !res.base_resp) {
                  handleApiError(
                    "getNanoTimeline:fail invalid response structure",
                    options,
                    reject,
                    createErrorResult
                  );
                  return;
                }
                if (res.base_resp.ret !== 0) {
                  const errMsg = res.base_resp.errmsg || `getNanoTimeline:fail ret=${res.base_resp.ret}`;
                  handleApiError(errMsg, options, reject, createErrorResult);
                  return;
                }
                if (!res.data) {
                  handleApiError(
                    "getNanoTimeline:fail data is empty",
                    options,
                    reject,
                    createErrorResult
                  );
                  return;
                }
                const parsedData = JSON.parse(res.data);
                handleApiSuccess(
                  parsedData,
                  "getNanoTimeline",
                  options,
                  resolve,
                  createSuccessResult
                );
              } catch (parseError) {
                handleApiError(
                  `getNanoTimeline:fail parse error: ${parseError.message}`,
                  options,
                  reject,
                  createErrorResult
                );
              }
            },
            fail: (err) => {
              const errMsg = err.errMsg || "getNanoTimeline:fail request failed";
              handleApiError(errMsg, options, reject, createErrorResult);
            }
          });
        }
      );
      return result;
    } catch (error) {
      const errMsg = `${error.message || "unknown error"}`;
      const errorResult = { errMsg };
      (_d = options.fail) == null ? void 0 : _d.call(options, { errMsg });
      (_e = options.complete) == null ? void 0 : _e.call(options, errorResult);
      return errorResult;
    }
  }

  // public/injectCode/api/genMomentReply.ts
  async function genMomentReply(options) {
    var _a, _b, _c, _d, _e;
    if (!options) {
      options = {};
    }
    const wx2 = globalThis.wx;
    const tokenResult = await operateWXDataPipe({
      apiName: "GenAidevTokenByWebapi",
      data: {}
    });
    console.log("GenAidevTokenByWebapi: result", tokenResult);
    if (!tokenResult.success) {
      const errMsg = "genMomentReply:fail tokenResult is not success";
      const errorResult = { errMsg };
      (_a = options.fail) == null ? void 0 : _a.call(options, { errMsg });
      (_b = options.complete) == null ? void 0 : _b.call(options, errorResult);
      return errorResult;
    }
    const token = (_c = tokenResult.data) == null ? void 0 : _c.access_token;
    const requestBody = {};
    if (options.id !== void 0 && options.id !== null) {
      requestBody.id = options.id;
    }
    if (options.style !== void 0 && options.style !== null) {
      requestBody.style = options.style;
    }
    const url = `https://servicewechat.com/aistream/wxaaidev/commroute/genmomentreply?aidev_token=${token}`;
    const createErrorResult = (errMsg) => ({
      errMsg
    });
    const createSuccessResult = (data, errMsg) => ({
      data,
      errMsg
    });
    try {
      const result = await new Promise(
        (resolve, reject) => {
          wx2.request({
            url,
            method: "POST",
            data: requestBody,
            header: {
              "Content-Type": "application/json"
            },
            success: (resp) => {
              console.log("genMomentReply: resp", resp);
              try {
                const res = resp.data;
                if (!res || !res.base_resp) {
                  handleApiError(
                    "genMomentReply:fail invalid response structure",
                    options,
                    reject,
                    createErrorResult
                  );
                  return;
                }
                if (res.base_resp.ret !== 0) {
                  const errMsg = res.base_resp.errmsg || `genMomentReply:fail ret=${res.base_resp.ret}`;
                  handleApiError(errMsg, options, reject, createErrorResult);
                  return;
                }
                if (!res.data) {
                  handleApiError(
                    "genMomentReply:fail data is empty",
                    options,
                    reject,
                    createErrorResult
                  );
                  return;
                }
                const parsedData = JSON.parse(res.data);
                handleApiSuccess(
                  parsedData,
                  "genMomentReply",
                  options,
                  resolve,
                  createSuccessResult
                );
              } catch (parseError) {
                handleApiError(
                  `genMomentReply:fail parse error: ${parseError.message}`,
                  options,
                  reject,
                  createErrorResult
                );
              }
            },
            fail: (err) => {
              const errMsg = err.errMsg || "genMomentReply:fail request failed";
              handleApiError(errMsg, options, reject, createErrorResult);
            }
          });
        }
      );
      return result;
    } catch (error) {
      const errMsg = `${error.message || "unknown error"}`;
      const errorResult = { errMsg };
      (_d = options.fail) == null ? void 0 : _d.call(options, { errMsg });
      (_e = options.complete) == null ? void 0 : _e.call(options, errorResult);
      return errorResult;
    }
  }

  // public/injectCode/api/getNanoCardList.ts
  async function getCardPicListWithDetail(options) {
    var _a, _b, _c, _d, _e;
    if (!options) {
      options = {};
    }
    const wx2 = globalThis.wx;
    const tokenResult = await operateWXDataPipe({
      apiName: "GenAidevTokenByWebapi",
      data: {}
    });
    console.log("GenAidevTokenByWebapi: result", tokenResult);
    if (!tokenResult.success) {
      const errMsg = "getCardPicListWithDetail:fail tokenResult is not success";
      const errorResult = { errMsg };
      (_a = options.fail) == null ? void 0 : _a.call(options, { errMsg });
      (_b = options.complete) == null ? void 0 : _b.call(options, errorResult);
      return errorResult;
    }
    const token = (_c = tokenResult.data) == null ? void 0 : _c.access_token;
    const requestBody = {};
    if (options.page !== void 0 && options.page !== null) {
      requestBody.page = options.page;
    }
    if (options.size !== void 0 && options.size !== null) {
      requestBody.size = options.size;
    }
    const url = `https://servicewechat.com/aistream/wxaaidev/commroute/getcardpiclistwithdetail?aidev_token=${token}`;
    const createErrorResult = (errMsg) => ({
      errMsg
    });
    const createSuccessResult = (data, errMsg) => ({
      data,
      errMsg
    });
    try {
      const result = await new Promise(
        (resolve, reject) => {
          wx2.request({
            url,
            method: "POST",
            data: requestBody,
            header: {
              "Content-Type": "application/json"
            },
            success: (resp) => {
              console.log("getCardPicListWithDetail: resp", resp);
              try {
                const res = resp.data;
                if (!res || !res.base_resp) {
                  handleApiError(
                    "getCardPicListWithDetail:fail invalid response structure",
                    options,
                    reject,
                    createErrorResult
                  );
                  return;
                }
                if (res.base_resp.ret !== 0) {
                  const errMsg = res.base_resp.errmsg || `getCardPicListWithDetail:fail ret=${res.base_resp.ret}`;
                  handleApiError(errMsg, options, reject, createErrorResult);
                  return;
                }
                if (!res.data) {
                  handleApiError(
                    "getCardPicListWithDetail:fail data is empty",
                    options,
                    reject,
                    createErrorResult
                  );
                  return;
                }
                const parsedData = JSON.parse(
                  res.data
                );
                handleApiSuccess(
                  parsedData,
                  "getCardPicListWithDetail",
                  options,
                  resolve,
                  createSuccessResult
                );
              } catch (parseError) {
                handleApiError(
                  `getCardPicListWithDetail:fail parse error: ${parseError.message}`,
                  options,
                  reject,
                  createErrorResult
                );
              }
            },
            fail: (err) => {
              const errMsg = err.errMsg || "getCardPicListWithDetail:fail request failed";
              handleApiError(errMsg, options, reject, createErrorResult);
            }
          });
        }
      );
      return result;
    } catch (error) {
      const errMsg = `${error.message || "unknown error"}`;
      const errorResult = { errMsg };
      (_d = options.fail) == null ? void 0 : _d.call(options, { errMsg });
      (_e = options.complete) == null ? void 0 : _e.call(options, errorResult);
      return errorResult;
    }
  }

  // public/injectCode/api/getOcrResult.ts
  async function getOcrResult(options) {
    var _a, _b, _c, _d, _e, _f, _g;
    if (!options) {
      options = {};
    }
    if (!options.imgBase64List || options.imgBase64List.length === 0) {
      const errMsg = "getOcrResult:fail imgBase64List is required";
      const errorResult = { errMsg };
      (_a = options.fail) == null ? void 0 : _a.call(options, { errMsg });
      (_b = options.complete) == null ? void 0 : _b.call(options, errorResult);
      return errorResult;
    }
    const wx2 = globalThis.wx;
    const tokenResult = await operateWXDataPipe({
      apiName: "GenAidevTokenByWebapi",
      data: {}
    });
    console.log("GenAidevTokenByWebapi: result", tokenResult);
    if (!tokenResult.success) {
      const errMsg = "getOcrResult:fail tokenResult is not success";
      const errorResult = { errMsg };
      (_c = options.fail) == null ? void 0 : _c.call(options, { errMsg });
      (_d = options.complete) == null ? void 0 : _d.call(options, errorResult);
      return errorResult;
    }
    const token = (_e = tokenResult.data) == null ? void 0 : _e.access_token;
    const requestBody = {
      img_base64_list: options.imgBase64List
    };
    if (options.wxUin !== void 0 && options.wxUin !== null) {
      requestBody.wx_uin = options.wxUin;
    }
    const url = `https://servicewechat.com/aistream/wxaaidev/commroute/scancardpiclist?aidev_token=${token}`;
    const createErrorResult = (errMsg) => ({
      errMsg
    });
    const createSuccessResult = (data, errMsg) => ({
      data,
      errMsg
    });
    try {
      const result = await new Promise(
        (resolve, reject) => {
          wx2.request({
            url,
            method: "POST",
            data: requestBody,
            header: {
              "Content-Type": "application/json"
            },
            success: (resp) => {
              console.log("getOcrResult: resp", resp);
              try {
                const res = resp.data;
                if (!res || !res.base_resp) {
                  handleApiError(
                    "getOcrResult:fail invalid response structure",
                    options,
                    reject,
                    createErrorResult
                  );
                  return;
                }
                if (res.base_resp.ret !== 0) {
                  const errMsg = res.base_resp.errmsg || `getOcrResult:fail ret=${res.base_resp.ret}`;
                  handleApiError(errMsg, options, reject, createErrorResult);
                  return;
                }
                if (!res.data) {
                  handleApiError(
                    "getOcrResult:fail data is empty",
                    options,
                    reject,
                    createErrorResult
                  );
                  return;
                }
                const rawData = JSON.parse(res.data);
                const parsedData = {
                  nodeList: rawData.node_list || rawData.nodeList,
                  cardPicType: rawData.card_pic_type || rawData.cardPicType,
                  cardSide: rawData.card_side || rawData.cardSide
                };
                handleApiSuccess(
                  parsedData,
                  "getOcrResult",
                  options,
                  resolve,
                  createSuccessResult
                );
              } catch (parseError) {
                handleApiError(
                  `getOcrResult:fail parse error: ${parseError.message}`,
                  options,
                  reject,
                  createErrorResult
                );
              }
            },
            fail: (err) => {
              const errMsg = err.errMsg || "getOcrResult:fail request failed";
              handleApiError(errMsg, options, reject, createErrorResult);
            }
          });
        }
      );
      return result;
    } catch (error) {
      const errMsg = `${error.message || "unknown error"}`;
      const errorResult = { errMsg };
      (_f = options.fail) == null ? void 0 : _f.call(options, { errMsg });
      (_g = options.complete) == null ? void 0 : _g.call(options, errorResult);
      return errorResult;
    }
  }

  // public/injectCode/api/getChatRoomActivityId.ts
  async function getChatRoomActivityId(options) {
    var _a, _b, _c, _d, _e;
    if (!options) {
      options = {};
    }
    const wx2 = globalThis.wx;
    const tokenResult = await operateWXDataPipe({
      apiName: "GenAidevTokenByWebapi",
      data: {}
    });
    console.log("GenAidevTokenByWebapi: result", tokenResult);
    if (!tokenResult.success) {
      const errMsg = "getChatRoomActivityId:fail tokenResult is not success";
      const errorResult = { errMsg };
      (_a = options.fail) == null ? void 0 : _a.call(options, { errMsg });
      (_b = options.complete) == null ? void 0 : _b.call(options, errorResult);
      return errorResult;
    }
    const token = (_c = tokenResult.data) == null ? void 0 : _c.access_token;
    const requestBody = {};
    if (options.type !== void 0 && options.type !== null) {
      requestBody.type = options.type;
    }
    if (options.activity_id !== void 0 && options.activity_id !== null) {
      requestBody.activity_id = options.activity_id;
    }
    if (options.member_list !== void 0 && options.member_list !== null) {
      requestBody.member_list = options.member_list;
    }
    const url = `https://servicewechat.com/aistream/wxaaidev/commroute/getchatroomactivityid?aidev_token=${token}`;
    const createErrorResult = (errMsg) => ({
      errMsg
    });
    const createSuccessResult = (data, errMsg) => ({
      data,
      errMsg
    });
    try {
      const result = await new Promise(
        (resolve, reject) => {
          wx2.request({
            url,
            method: "POST",
            data: requestBody,
            header: {
              "Content-Type": "application/json"
            },
            success: (resp) => {
              console.log("getChatRoomActivityId: resp", resp);
              try {
                const res = resp.data;
                if (!res || !res.base_resp) {
                  handleApiError(
                    "getChatRoomActivityId:fail invalid response structure",
                    options,
                    reject,
                    createErrorResult
                  );
                  return;
                }
                if (res.base_resp.ret !== 0) {
                  const errMsg = res.base_resp.errmsg || `getChatRoomActivityId:fail ret=${res.base_resp.ret}`;
                  handleApiError(errMsg, options, reject, createErrorResult);
                  return;
                }
                if (!res.data) {
                  handleApiError(
                    "getChatRoomActivityId:fail data is empty",
                    options,
                    reject,
                    createErrorResult
                  );
                  return;
                }
                const parsedData = JSON.parse(
                  res.data
                );
                handleApiSuccess(
                  parsedData,
                  "getChatRoomActivityId",
                  options,
                  resolve,
                  createSuccessResult
                );
              } catch (parseError) {
                handleApiError(
                  `getChatRoomActivityId:fail parse error: ${parseError.message}`,
                  options,
                  reject,
                  createErrorResult
                );
              }
            },
            fail: (err) => {
              const errMsg = err.errMsg || "getChatRoomActivityId:fail request failed";
              handleApiError(errMsg, options, reject, createErrorResult);
            }
          });
        }
      );
      return result;
    } catch (error) {
      const errMsg = `${error.message || "unknown error"}`;
      const errorResult = { errMsg };
      (_d = options.fail) == null ? void 0 : _d.call(options, { errMsg });
      (_e = options.complete) == null ? void 0 : _e.call(options, errorResult);
      return errorResult;
    }
  }

  // public/injectCode/api/sendWxAppChatToolMsg.ts
  async function sendWxAppChatToolMsg(options) {
    var _a, _b, _c, _d, _e;
    if (!options) {
      options = {};
    }
    const wx2 = globalThis.wx;
    const tokenResult = await operateWXDataPipe({
      apiName: "GenAidevTokenByWebapi",
      data: {}
    });
    console.log("GenAidevTokenByWebapi: result", tokenResult);
    if (!tokenResult.success) {
      const errMsg = "sendWxAppChatToolMsg:fail tokenResult is not success";
      const errorResult = { errMsg };
      (_a = options.fail) == null ? void 0 : _a.call(options, { errMsg });
      (_b = options.complete) == null ? void 0 : _b.call(options, errorResult);
      return errorResult;
    }
    const token = (_c = tokenResult.data) == null ? void 0 : _c.access_token;
    const requestBody = {};
    if (options.wx_uin !== void 0 && options.wx_uin !== null) {
      requestBody.wx_uin = options.wx_uin;
    }
    if (options.activity_id !== void 0 && options.activity_id !== null) {
      requestBody.activity_id = options.activity_id;
    }
    if (options.target_state !== void 0 && options.target_state !== null) {
      requestBody.target_state = options.target_state;
    }
    if (options.participator_info_list !== void 0 && options.participator_info_list !== null) {
      requestBody.participator_info_list = options.participator_info_list;
    }
    if (options.version_type !== void 0 && options.version_type !== null) {
      requestBody.version_type = options.version_type;
    }
    const url = `https://servicewechat.com/aistream/wxaaidev/commroute/sendwxappchattoolmsg?aidev_token=${token}`;
    const createErrorResult = (errMsg) => ({
      errMsg
    });
    const createSuccessResult = (data, errMsg) => ({
      data,
      errMsg
    });
    try {
      const result = await new Promise(
        (resolve, reject) => {
          wx2.request({
            url,
            method: "POST",
            data: requestBody,
            header: {
              "Content-Type": "application/json"
            },
            success: (resp) => {
              console.log("sendWxAppChatToolMsg: resp", resp);
              try {
                const res = resp.data;
                if (!res || !res.base_resp) {
                  handleApiError(
                    "sendWxAppChatToolMsg:fail invalid response structure",
                    options,
                    reject,
                    createErrorResult
                  );
                  return;
                }
                if (res.base_resp.ret !== 0) {
                  const errMsg = res.base_resp.errmsg || `sendWxAppChatToolMsg:fail ret=${res.base_resp.ret}`;
                  handleApiError(errMsg, options, reject, createErrorResult);
                  return;
                }
                if (!res.data) {
                  handleApiError(
                    "sendWxAppChatToolMsg:fail data is empty",
                    options,
                    reject,
                    createErrorResult
                  );
                  return;
                }
                const parsedData = JSON.parse(
                  res.data
                );
                handleApiSuccess(
                  parsedData,
                  "sendWxAppChatToolMsg",
                  options,
                  resolve,
                  createSuccessResult
                );
              } catch (parseError) {
                handleApiError(
                  `sendWxAppChatToolMsg:fail parse error: ${parseError.message}`,
                  options,
                  reject,
                  createErrorResult
                );
              }
            },
            fail: (err) => {
              const errMsg = err.errMsg || "sendWxAppChatToolMsg:fail request failed";
              handleApiError(errMsg, options, reject, createErrorResult);
            }
          });
        }
      );
      return result;
    } catch (error) {
      const errMsg = `${error.message || "unknown error"}`;
      const errorResult = { errMsg };
      (_d = options.fail) == null ? void 0 : _d.call(options, { errMsg });
      (_e = options.complete) == null ? void 0 : _e.call(options, errorResult);
      return errorResult;
    }
  }

  // public/injectCode/api/getOpenidByAidevToken.ts
  async function getOpenidByAidevToken(options) {
    var _a, _b, _c, _d, _e;
    if (!options) {
      options = {};
    }
    const wx2 = globalThis.wx;
    const tokenResult = await operateWXDataPipe({
      apiName: "GenAidevTokenByWebapi",
      data: {}
    });
    console.log("GenAidevTokenByWebapi: result", tokenResult);
    if (!tokenResult.success) {
      const errMsg = "getOpenidByAidevToken:fail tokenResult is not success";
      const errorResult = { errMsg };
      (_a = options.fail) == null ? void 0 : _a.call(options, { errMsg });
      (_b = options.complete) == null ? void 0 : _b.call(options, errorResult);
      return errorResult;
    }
    const token = (_c = tokenResult.data) == null ? void 0 : _c.access_token;
    const url = `https://servicewechat.com/aistream/wxaaidev/commroute/getopenidbyaidevtoken?aidev_token=${token}`;
    const createErrorResult = (errMsg) => ({
      errMsg
    });
    const createSuccessResult = (data, errMsg) => ({
      data,
      errMsg
    });
    try {
      const result = await new Promise(
        (resolve, reject) => {
          wx2.request({
            url,
            method: "POST",
            data: {},
            header: {
              "Content-Type": "application/json"
            },
            success: (resp) => {
              console.log("getOpenidByAidevToken: resp", resp);
              try {
                const res = resp.data;
                if (!res || !res.base_resp) {
                  handleApiError(
                    "getOpenidByAidevToken:fail invalid response structure",
                    options,
                    reject,
                    createErrorResult
                  );
                  return;
                }
                if (res.base_resp.ret !== 0) {
                  const errMsg = res.base_resp.errmsg || `getOpenidByAidevToken:fail ret=${res.base_resp.ret}`;
                  handleApiError(errMsg, options, reject, createErrorResult);
                  return;
                }
                if (!res.data) {
                  handleApiError(
                    "getOpenidByAidevToken:fail data is empty",
                    options,
                    reject,
                    createErrorResult
                  );
                  return;
                }
                const parsedData = JSON.parse(
                  res.data
                );
                handleApiSuccess(
                  parsedData,
                  "getOpenidByAidevToken",
                  options,
                  resolve,
                  createSuccessResult
                );
              } catch (parseError) {
                handleApiError(
                  `getOpenidByAidevToken:fail parse error: ${parseError.message}`,
                  options,
                  reject,
                  createErrorResult
                );
              }
            },
            fail: (err) => {
              const errMsg = err.errMsg || "getOpenidByAidevToken:fail request failed";
              handleApiError(errMsg, options, reject, createErrorResult);
            }
          });
        }
      );
      return result;
    } catch (error) {
      const errMsg = `${error.message || "unknown error"}`;
      const errorResult = { errMsg };
      (_d = options.fail) == null ? void 0 : _d.call(options, { errMsg });
      (_e = options.complete) == null ? void 0 : _e.call(options, errorResult);
      return errorResult;
    }
  }

  // public/injectCode/api/invokeOpenApi.ts
  function randomStr() {
    return Math.random().toString(36).slice(2, 17).padEnd(15, "0");
  }
  async function preprocessWeRun() {
    const wx2 = globalThis.wx;
    const weRunRes = await wx2.getWeRunData();
    const { encryptedData, iv } = weRunRes || {};
    if (!encryptedData || !iv) {
      throw new Error("wx.getWeRunData returned empty data");
    }
    return {
      data: {
        encrypted_data: encryptedData,
        iv,
        api_name: "getWeRunData"
      }
    };
  }
  async function innerInvokeOpenApi(apiName, data, opts) {
    var _a;
    const wx2 = globalThis.wx;
    const localFail = (errMsg, err) => {
      var _a2, _b;
      const failPayload = err !== void 0 ? { ret: -1, errMsg, err } : { ret: -1, errMsg };
      (_a2 = opts.fail) == null ? void 0 : _a2.call(opts, failPayload);
      (_b = opts.complete) == null ? void 0 : _b.call(opts, failPayload);
      return failPayload;
    };
    let dataStr = "";
    try {
      dataStr = JSON.stringify(data != null ? data : {});
    } catch (e) {
      return localFail(
        `invokeopenapi failed: stringify data failed ${(e == null ? void 0 : e.message) || e}`
      );
    }
    const tokenResult = await operateWXDataPipe({
      apiName: "GenAidevTokenByWebapi",
      data: {}
    });
    console.log("GenAidevTokenByWebapi: result", tokenResult);
    if (!tokenResult.success) {
      return localFail("invokeopenapi failed: get aidev_token failed");
    }
    const token = (_a = tokenResult.data) == null ? void 0 : _a.access_token;
    const client_msg_id = randomStr();
    const url = `https://servicewechat.com/minitool/commroute/invokeopenapi?aidev_token=${token}`;
    return new Promise((resolve) => {
      wx2.request({
        url,
        method: "POST",
        data: {
          api_name: apiName,
          data: dataStr,
          client_msg_id
        },
        header: { "Content-Type": "application/json" },
        success: (result) => {
          var _a2, _b, _c, _d, _e, _f, _g, _h, _i;
          console.log("invokeOpenApi: resp", result);
          const ret = (_b = (_a2 = result == null ? void 0 : result.data) == null ? void 0 : _a2.base_resp) == null ? void 0 : _b.ret;
          if (ret === 0) {
            let finalData = {};
            try {
              const businessDataStr = ((_c = result.data) == null ? void 0 : _c.data) || "{}";
              const businessData = JSON.parse(businessDataStr);
              finalData = JSON.parse(businessData.data);
            } catch (e) {
              const failPayload2 = {
                ret: -1,
                errMsg: `invokeopenapi failed: JSON.parse failed ${(e == null ? void 0 : e.message) || e}`
              };
              (_d = opts.fail) == null ? void 0 : _d.call(opts, failPayload2);
              (_e = opts.complete) == null ? void 0 : _e.call(opts, failPayload2);
              resolve(failPayload2);
              return;
            }
            const successPayload = { ret, data: finalData };
            (_f = opts.success) == null ? void 0 : _f.call(opts, successPayload);
            (_g = opts.complete) == null ? void 0 : _g.call(opts, successPayload);
            resolve(successPayload);
            return;
          }
          const failPayload = {
            ret: typeof ret === "number" ? ret : -1,
            errMsg: `invokeopenapi failed: ${apiName} ret is not 0`
          };
          (_h = opts.fail) == null ? void 0 : _h.call(opts, failPayload);
          (_i = opts.complete) == null ? void 0 : _i.call(opts, failPayload);
          resolve(failPayload);
        },
        fail: (err) => {
          var _a2, _b;
          const failPayload = {
            ret: -1,
            errMsg: `invokeopenapi failed: ${apiName} wx.request failed`,
            err
          };
          (_a2 = opts.fail) == null ? void 0 : _a2.call(opts, failPayload);
          (_b = opts.complete) == null ? void 0 : _b.call(opts, failPayload);
          resolve(failPayload);
        }
      });
    });
  }
  async function invokeOpenApi(options) {
    var _a;
    const opts = options || {};
    const apiName = opts.api_name;
    const localFail = (errMsg, err) => {
      var _a2, _b;
      const failPayload = err !== void 0 ? { ret: -1, errMsg, err } : { ret: -1, errMsg };
      (_a2 = opts.fail) == null ? void 0 : _a2.call(opts, failPayload);
      (_b = opts.complete) == null ? void 0 : _b.call(opts, failPayload);
      return failPayload;
    };
    if (!apiName) {
      return localFail("invokeopenapi failed: api_name is required");
    }
    switch (apiName) {
      case "GetWeRunData": {
        try {
          const { data } = await preprocessWeRun();
          return await innerInvokeOpenApi(
            "DecryptWxRequestData",
            data,
            opts
          );
        } catch (e) {
          return localFail(
            `invokeopenapi preprocess failed: ${(e == null ? void 0 : e.message) || e}`
          );
        }
      }
    }
    return innerInvokeOpenApi(apiName, (_a = opts.data) != null ? _a : {}, opts);
  }

  // public/injectCode/utf8.ts
  function bytesNeeded(lead) {
    if (lead < 128) return 1;
    if (lead < 192) return 0;
    if (lead < 224) return 2;
    if (lead < 240) return 3;
    if (lead < 248) return 4;
    return 0;
  }
  function isContinuation(byte) {
    return byte >= 128 && byte < 192;
  }
  function completeEnd(bytes) {
    const length = bytes.length;
    const lookback = Math.min(3, length);
    for (let back = 1; back <= lookback; back += 1) {
      const index = length - back;
      const lead = bytes[index];
      if (isContinuation(lead)) continue;
      const need = bytesNeeded(lead);
      if (need > back) return index;
      return length;
    }
    return length;
  }
  function decodeComplete(bytes) {
    let text = "";
    let i = 0;
    while (i < bytes.length) {
      const lead = bytes[i];
      const need = bytesNeeded(lead);
      if (need === 1) {
        text += String.fromCharCode(lead);
        i += 1;
        continue;
      }
      if (need < 2 || i + need > bytes.length) {
        text += "\uFFFD";
        i += 1;
        continue;
      }
      let value = lead - (need === 2 ? 192 : need === 3 ? 224 : 240);
      let ok = true;
      for (let j = 1; j < need; j += 1) {
        const byte = bytes[i + j];
        if (!isContinuation(byte)) {
          ok = false;
          break;
        }
        value = value * 64 + (byte - 128);
      }
      if (!ok) {
        text += "\uFFFD";
        i += 1;
        continue;
      }
      text += String.fromCodePoint(value);
      i += need;
    }
    return text;
  }
  function toUint8Array(input) {
    if (!input) return new Uint8Array(0);
    return input instanceof Uint8Array ? input : new Uint8Array(input);
  }
  function createUtf8ChunkDecoder() {
    let pending = new Uint8Array(0);
    const take = (input, stream) => {
      const chunk = toUint8Array(input);
      const bytes = pending.length ? concat(pending, chunk) : chunk;
      pending = new Uint8Array(0);
      if (!bytes.length) return "";
      const end = stream ? completeEnd(bytes) : bytes.length;
      if (stream && end < bytes.length) pending = bytes.slice(end);
      return decodeComplete(bytes.subarray(0, end));
    };
    return {
      push(input) {
        return take(input, true);
      },
      finish() {
        return take(void 0, false);
      }
    };
  }
  function concat(left, right) {
    const merged = new Uint8Array(left.length + right.length);
    merged.set(left);
    merged.set(right, left.length);
    return merged;
  }

  // public/injectCode/api/invokeOpenApiStream.ts
  var STREAM_URL = "https://servicewechat.com/minitoolstream/invokeopenapistream";
  var STREAM_TIMEOUT_MS = 6e5;
  var MAX_RESUME_RETRY = 3;
  var MAX_RESTART_RETRY = 1;
  function randomStr2() {
    return Math.random().toString(36).slice(2, 17).padEnd(15, "0");
  }
  function withErrMsg(error) {
    if (error.errmsg && !error.errMsg) {
      return __spreadProps(__spreadValues({}, error), { errMsg: error.errmsg });
    }
    return error;
  }
  var SseParser = class {
    constructor(onEvent) {
      this.onEvent = onEvent;
      this.utf8 = createUtf8ChunkDecoder();
      this.buffer = "";
    }
    push(arrayBuffer) {
      this.buffer += this.utf8.push(arrayBuffer);
      this.drain();
    }
    finish() {
      this.buffer += this.utf8.finish();
      this.drain();
    }
    drain() {
      this.buffer = this.buffer.replace(/\r\n/g, "\n");
      let boundary = this.buffer.indexOf("\n\n");
      while (boundary >= 0) {
        const frame = this.buffer.slice(0, boundary);
        this.buffer = this.buffer.slice(boundary + 2);
        this.parseFrame(frame);
        boundary = this.buffer.indexOf("\n\n");
      }
    }
    parseFrame(frame) {
      let id;
      const dataLines = [];
      for (const line of frame.split("\n")) {
        if (line.startsWith("id:")) {
          const parsed = Number(line.slice(3).trim());
          if (Number.isInteger(parsed)) id = parsed;
        } else if (line.startsWith("data:")) {
          dataLines.push(line.slice(5).trimStart());
        }
      }
      if (!dataLines.length) return;
      let event;
      try {
        event = JSON.parse(dataLines.join("\n"));
      } catch (e) {
        throw new Error(
          `invokeopenapistream failed: parse sse failed ${(e == null ? void 0 : e.message) || e}`
        );
      }
      this.onEvent(event, id);
    }
  };
  function readCallId(header) {
    if (!header) return "";
    for (const key of Object.keys(header)) {
      if (key.toLowerCase() === "x-mt-openapi-call-id") {
        const value = header[key];
        return value == null ? "" : String(value);
      }
    }
    return "";
  }
  async function resolveAidevToken(options) {
    var _a;
    const explicit = options.aidev_token || options.aidevToken;
    if (explicit) return String(explicit);
    const tokenResult = await operateWXDataPipe({
      apiName: "GenAidevTokenByWebapi",
      data: {}
    });
    console.log("GenAidevTokenByWebapi: result", tokenResult);
    if (!tokenResult.success || !((_a = tokenResult.data) == null ? void 0 : _a.access_token)) {
      throw new Error("invokeopenapistream failed: get aidev_token failed");
    }
    return tokenResult.data.access_token;
  }
  function invokeOpenApiStream(options) {
    var _a;
    const opts = options || {};
    const apiName = opts.api_name || opts.apiName || "";
    const clientMsgId = opts.client_msg_id || opts.clientMsgId || randomStr2();
    let callId = "";
    let nextEventIdx = 0;
    let answer = "";
    let references = [];
    let finished = false;
    let retryCount = 0;
    let task;
    let retryTimer;
    let dataStr = "";
    const clearRetry = () => {
      if (retryTimer !== void 0) {
        clearTimeout(retryTimer);
        retryTimer = void 0;
      }
    };
    const emitError = (error) => {
      var _a2, _b, _c;
      if (finished) return;
      finished = true;
      clearRetry();
      const payload = withErrMsg(error);
      (_a2 = opts.onError) == null ? void 0 : _a2.call(opts, payload);
      (_b = opts.fail) == null ? void 0 : _b.call(opts, payload);
      (_c = opts.complete) == null ? void 0 : _c.call(opts, payload);
    };
    const emitDone = (result) => {
      var _a2, _b, _c;
      if (finished) return;
      finished = true;
      clearRetry();
      (_a2 = opts.onDone) == null ? void 0 : _a2.call(opts, result);
      (_b = opts.success) == null ? void 0 : _b.call(opts, result);
      (_c = opts.complete) == null ? void 0 : _c.call(opts, result);
    };
    const fail = (error) => {
      var _a2, _b, _c, _d;
      if (finished) return;
      finished = true;
      clearRetry();
      (_a2 = task == null ? void 0 : task.abort) == null ? void 0 : _a2.call(task);
      const payload = withErrMsg(error);
      (_b = opts.onError) == null ? void 0 : _b.call(opts, payload);
      (_c = opts.fail) == null ? void 0 : _c.call(opts, payload);
      (_d = opts.complete) == null ? void 0 : _d.call(opts, payload);
    };
    if (!apiName) {
      emitError({ errmsg: "invokeopenapistream failed: api_name is required" });
      return { abort() {
      } };
    }
    try {
      dataStr = JSON.stringify((_a = opts.data) != null ? _a : {});
    } catch (e) {
      emitError({
        errmsg: `invokeopenapistream failed: stringify data failed ${(e == null ? void 0 : e.message) || e}`
      });
      return { abort() {
      } };
    }
    const connect = (resume) => {
      var _a2, _b;
      if (finished) return;
      if (!resume) {
        answer = "";
        references = [];
        nextEventIdx = 0;
      }
      const parser = new SseParser((event, id) => {
        var _a3, _b2, _c, _d, _e, _f, _g, _h, _i;
        if (Number.isInteger(id)) nextEventIdx = id;
        switch (event.msg_type) {
          case "stream_start":
            callId = ((_a3 = event.json_data) == null ? void 0 : _a3.call_id) || callId;
            console.log("invokeOpenApiStream: start", callId);
            (_b2 = opts.onStart) == null ? void 0 : _b2.call(opts, callId);
            break;
          case "text_chunk":
            {
              const delta = ((_c = event.json_data) == null ? void 0 : _c.text) || "";
              answer += delta;
              (_d = opts.onText) == null ? void 0 : _d.call(opts, delta, answer);
            }
            break;
          case "references":
            references = ((_e = event.json_data) == null ? void 0 : _e.items) || [];
            (_f = opts.onReferences) == null ? void 0 : _f.call(opts, references);
            break;
          case "ping":
            break;
          case "cgi_finished":
            if (((_g = event.json_data) == null ? void 0 : _g.errcode) === 0) {
              emitDone({
                callId,
                answer,
                references,
                rid: event.rid
              });
            } else {
              emitError({
                errcode: (_h = event.json_data) == null ? void 0 : _h.errcode,
                errmsg: (_i = event.json_data) == null ? void 0 : _i.errmsg,
                rid: event.rid,
                answer
              });
            }
            break;
          default:
            break;
        }
      });
      const wx2 = globalThis.wx;
      task = wx2.request({
        url: `${STREAM_URL}?aidev_token=${encodeURIComponent(token)}`,
        method: "POST",
        enableChunked: true,
        timeout: STREAM_TIMEOUT_MS,
        header: {
          "content-type": "application/json",
          accept: "text/event-stream"
        },
        data: resume ? { call_id: callId, event_idx: nextEventIdx } : {
          api_name: apiName,
          data: dataStr,
          client_msg_id: clientMsgId
        },
        success() {
          try {
            parser.finish();
          } catch (e) {
            fail({ errmsg: (e == null ? void 0 : e.message) || String(e) });
            return;
          }
          if (finished) return;
          if (callId && retryCount < MAX_RESUME_RETRY) {
            retryCount += 1;
            schedule(true, 500 * retryCount);
            return;
          }
          fail({ errmsg: "stream closed" });
        },
        fail(error) {
          if (finished) return;
          if (callId && retryCount < MAX_RESUME_RETRY) {
            retryCount += 1;
            schedule(true, 500 * retryCount);
            return;
          }
          if (!callId && retryCount < MAX_RESTART_RETRY) {
            retryCount += 1;
            schedule(false, 500);
            return;
          }
          fail(error || { errmsg: "invokeopenapistream failed: wx.request failed" });
        }
      });
      (_a2 = task.onHeadersReceived) == null ? void 0 : _a2.call(task, ({ header }) => {
        callId = readCallId(header) || callId;
      });
      (_b = task.onChunkReceived) == null ? void 0 : _b.call(task, ({ data }) => {
        if (finished) return;
        try {
          parser.push(data);
        } catch (e) {
          fail({ errmsg: (e == null ? void 0 : e.message) || String(e) });
        }
      });
    };
    const schedule = (resume, delayMs) => {
      clearRetry();
      retryTimer = setTimeout(() => {
        retryTimer = void 0;
        connect(resume);
      }, delayMs);
    };
    let token = "";
    void resolveAidevToken(opts).then((resolved) => {
      if (finished) return;
      token = resolved;
      connect(false);
    }).catch((e) => {
      emitError({ errmsg: (e == null ? void 0 : e.message) || String(e) });
    });
    return {
      abort() {
        var _a2;
        finished = true;
        clearRetry();
        (_a2 = task == null ? void 0 : task.abort) == null ? void 0 : _a2.call(task);
      }
    };
  }

  // public/injectCode/index.ts
  (function() {
    "use strict";
    wx.getNanoTimeline = getNanoTimeline;
    wx.genMomentReply = genMomentReply;
    wx.getNanoCardList = getCardPicListWithDetail;
    wx.getOcrResult = getOcrResult;
    wx.getChatRoomActivityId = getChatRoomActivityId;
    wx.sendWxAppChatToolMsg = sendWxAppChatToolMsg;
    wx.getOpenidByAidevToken = getOpenidByAidevToken;
    wx.invokeOpenApi = invokeOpenApi;
    wx.invokeOpenApiStream = invokeOpenApiStream;
  })();
})();

function hijackCloud() {
  console.log('---begin hijack (shared env / cloudfunc)---')
  var requestedResourceEnv = "wxmt-prod-dw3g82d96g9f50aebe"
  var originalCloud = wx.cloud
  var CloudCtor = originalCloud.Cloud
  var cloudInstance = null
  var originalDatabase = null
  var isCloudReady = false
  var resolveInitPromise = null
  var rejectInitPromise = null
  var initPromise = new Promise(function(resolve, reject) {
    resolveInitPromise = resolve
    rejectInitPromise = reject
  })

  function safeValueSummary(value) {
    if (value === null) return { type: 'null' }
    var valueType = typeof value
    if (valueType === 'undefined' || valueType === 'string' || valueType === 'number' || valueType === 'boolean') {
      return { type: valueType, value: value }
    }
    if (valueType === 'function') return { type: 'function' }
    try {
      if (Array.isArray(value)) return { type: 'array', length: value.length }
      return { type: valueType, keys: Object.keys(value).slice(0, 8) }
    } catch(e) {
      return { type: valueType, unsafe: true }
    }
  }

  function safeErrorSummary(err) {
    if (!err) return { type: 'empty' }
    try {
      return {
        name: err.name || 'Error',
        message: err.message || 'unknown'
      }
    } catch(e) {
      return { name: 'Error', message: 'unsafe error object' }
    }
  }

  function summarizeArgs(args) {
    return Array.prototype.map.call(args || [], function(arg) { return safeValueSummary(arg) })
  }

  function summarizeOps(ops) {
    return (ops || []).map(function(op) {
      return {
        type: op.type,
        key: op.key,
        argCount: op.args ? op.args.length : 0,
        args: op.args ? summarizeArgs(op.args) : []
      }
    })
  }

  function normalizeResourceEnv(userCloudInfo) {
    console.debug('[shared env hijack/cloudfunc] normalize wx.getUserCloudInfo result', safeValueSummary(userCloudInfo))
    if (!userCloudInfo || !userCloudInfo.env) {
      throw new Error('wx.getUserCloudInfo did not return env')
    }
    console.debug('[shared env hijack/cloudfunc] resolved resourceEnv from wx.getUserCloudInfo', userCloudInfo.env)
    return userCloudInfo.env
  }

  wx.getUserCloudInfo = function() {
    console.debug('[shared env hijack/cloudfunc] wx.getUserCloudInfo start')
    return new Promise(function(resolve, reject) {
      console.debug('[shared env hijack/cloudfunc] wx.getUserCloudInfo operateWXData start')
      wx.operateWXData({
        apiName: "GenAidevTokenByWebapi",
        reqData: {},
        complete: function(res) {
          console.debug('[shared env hijack/cloudfunc] wx.getUserCloudInfo operateWXData complete', {
            errMsg: res && res.errMsg,
            respData: res && res.respData,
            hasRawData: !!(res && res.rawData),
          })
          var token = ''
          try {
            token = JSON.parse(res.rawData).access_token
          } catch(e) {
            console.debug('[shared env hijack/cloudfunc] wx.getUserCloudInfo parse token failed', safeErrorSummary(e))
            reject(e)
            return
          }
          if (!token) {
            console.debug('[shared env hijack/cloudfunc] wx.getUserCloudInfo missing token')
            reject(new Error('GenAidevTokenByWebapi did not return access_token'))
            return
          }
          console.debug('[shared env hijack/cloudfunc] wx.getUserCloudInfo got aidev token')
          console.debug('[shared env hijack/cloudfunc] wx.getUserCloudInfo request gethighlightappcloudinfo start')
          wx.request({
            url: 'https://servicewechat.com/minitool/commroute/gethighlightappcloudinfo?aidev_token=' + token,
            method: 'POST',
            data: {},
            header: {
              "Content-Type": "application/json",
            },
            success: function(res) {
              console.debug('[shared env hijack/cloudfunc] wx.getUserCloudInfo request success', safeValueSummary(res))
              try {
                var parsedData = typeof res.data.data === 'string' ? JSON.parse(res.data.data) : res.data.data
                var cloudInfo = parsedData && parsedData.cloud_info
                if (!cloudInfo) {
                  throw new Error('gethighlightappcloudinfo did not return cloud_info')
                }
                console.debug('[shared env hijack/cloudfunc] wx.getUserCloudInfo resolved cloud_info', safeValueSummary(cloudInfo))
                resolve(cloudInfo)
              } catch(e) {
                console.debug('[shared env hijack/cloudfunc] wx.getUserCloudInfo parse cloudInfo failed', safeErrorSummary(e))
                reject(e)
              }
            },
            fail: function(err) {
              console.debug('[shared env hijack/cloudfunc] wx.getUserCloudInfo request failed', safeValueSummary(err))
              reject(err)
            }
          })
        }
      })
    })
  }

  function resolveResourceEnv() {
    console.debug('[shared env hijack/cloudfunc] resolveResourceEnv start', requestedResourceEnv)
    if (requestedResourceEnv !== 'highlight-miniprogram-placeholder') {
      console.debug('[shared env hijack/cloudfunc] use provided resourceEnv', requestedResourceEnv)
      return requestedResourceEnv
    }
    if (typeof wx.getUserCloudInfo !== 'function') {
      throw new Error('wx.getUserCloudInfo is not available')
    }
    console.debug('[shared env hijack/cloudfunc] placeholder resourceEnv detected, call wx.getUserCloudInfo')
    var userCloudInfo = wx.getUserCloudInfo()
    if (userCloudInfo && typeof userCloudInfo.then === 'function') {
      console.debug('[shared env hijack/cloudfunc] wx.getUserCloudInfo returned promise')
      return userCloudInfo.then(function(info) { return normalizeResourceEnv(info) })
    }
    console.debug('[shared env hijack/cloudfunc] wx.getUserCloudInfo returned synchronously')
    return normalizeResourceEnv(userCloudInfo)
  }

  function createCloud(resourceEnv) {
    console.debug('[shared env hijack/cloudfunc] create shared Cloud start', resourceEnv)
    // 注意：init 完成前不要赋值 cloudInstance，否则 Proxy/其它路径可能直通未 ready 实例。
    var pendingCloud = new CloudCtor({
      resourceAppid: 'wxc90a07635bf0128e',
      resourceEnv: resourceEnv,
    })
    return pendingCloud.init().then(function() {
      cloudInstance = pendingCloud
      originalDatabase = cloudInstance.database.bind(cloudInstance)
      isCloudReady = true
      ensureStatics()
      console.debug('[shared env hijack/cloudfunc] shared env init success', resourceEnv)
      return cloudInstance
    })
  }

  function startInit() {
    console.debug('[shared env hijack/cloudfunc] startInit')
    try {
      var resourceEnv = resolveResourceEnv()
      if (resourceEnv && typeof resourceEnv.then === 'function') {
        console.debug('[shared env hijack/cloudfunc] wait async resourceEnv')
        return resourceEnv.then(function(env) { return createCloud(env) })
      }
      console.debug('[shared env hijack/cloudfunc] got sync resourceEnv', resourceEnv)
      return createCloud(resourceEnv)
    } catch(e) {
      console.debug('[shared env hijack/cloudfunc] startInit failed', safeErrorSummary(e))
      return Promise.reject(e)
    }
  }

  function whenCloudReady() {
    if (isCloudReady) {
      console.debug('[shared env hijack/cloudfunc] cloud already ready')
    } else {
      console.debug('[shared env hijack/cloudfunc] wait cloud ready')
    }
    return initPromise
  }

  function callCloudMethod(methodName, args) {
    console.debug('[shared env hijack/cloudfunc] call wx.cloud.' + methodName, summarizeArgs(args))
    // 一律等 initPromise：禁止在 isCloudReady 临界窗口直通实例。
    console.debug('[shared env hijack/cloudfunc] wx.cloud.' + methodName + ' queued until cloud ready')
    return whenCloudReady().then(function() {
      if (!cloudInstance || typeof cloudInstance[methodName] !== 'function') {
        throw new Error('wx.cloud.' + methodName + ' is not available')
      }
      console.debug('[shared env hijack/cloudfunc] wx.cloud.' + methodName + ' replay after cloud ready')
      return cloudInstance[methodName].apply(cloudInstance, args)
    })
  }

  function hijackedInit() {
    console.debug('[shared env hijack/cloudfunc] hijacked init called', summarizeArgs(arguments))
    return whenCloudReady()
  }


  var isFileTaskCloudReady = false

  function callCloudFileMethod(methodName, args) {
    var options = args[0] || {}
    var hasCallback = ['success', 'fail', 'complete'].some(function(key) {
      return typeof options[key] === 'function'
    })
    if (!hasCallback) return callCloudMethod(methodName, args)

    // Set only after initPromise is resolved, including ensureStatics(). Do not
    // use isCloudReady here: the cloud-function variant deliberately gates it.
    if (isFileTaskCloudReady) {
      return cloudInstance[methodName].apply(cloudInstance, args)
    }

    var nativeTask = null
    var stopped = false
    var pendingOps = []

    function failBeforeStart(error) {
      if (stopped) return
      stopped = true
      pendingOps = []
      var result = {
        errMsg: methodName + ':fail ' + (error && (error.errMsg || error.message) || String(error))
      }
      // Cancellation must finish even if environment lookup/init never settles.
      // Keep callbacks asynchronous and let complete run even if fail throws.
      Promise.resolve().then(function() {
        ;['fail', 'complete'].forEach(function(key) {
          if (typeof options[key] !== 'function') return
          try {
            options[key].call(options, result)
          } catch(e) {
            console.error('[shared env hijack] ' + methodName + ' ' + key + ' callback failed', e)
          }
        })
      })
    }

    var task = {
      abort: function() {
        if (stopped) return
        if (nativeTask) return nativeTask.abort()
        failBeforeStart(new Error('abort'))
      }
    }
    ;['onProgressUpdate', 'offProgressUpdate', 'onHeadersReceived', 'offHeadersReceived'].forEach(function(key) {
      task[key] = function() {
        if (stopped) return
        var methodArgs = Array.prototype.slice.call(arguments)
        if (nativeTask) return nativeTask[key].apply(nativeTask, methodArgs)
        pendingOps.push({ key: key, args: methodArgs })
      }
    })

    whenCloudReady().then(function() {
      if (stopped) return
      try {
        if (!cloudInstance || typeof cloudInstance[methodName] !== 'function') {
          throw new Error('wx.cloud.' + methodName + ' is not available')
        }
        nativeTask = cloudInstance[methodName].apply(cloudInstance, args)
      } catch(e) {
        failBeforeStart(e)
        return
      }
      var ops = pendingOps
      pendingOps = []
      ops.forEach(function(op) {
        try {
          nativeTask[op.key].apply(nativeTask, op.args)
        } catch(e) {
          // Upload/download has already started; do not manufacture an extra
          // fail/complete pair or prevent other listeners from being attached.
          console.error('[shared env hijack] ' + methodName + ' task.' + op.key + ' failed', e)
        }
      })
    }, failBeforeStart)
    return task
  }


  function hijackedUploadFile() {
    console.debug('[shared env hijack/cloudfunc] hijacked uploadFile called')
    return callCloudFileMethod('uploadFile', Array.prototype.slice.call(arguments))
  }

  function hijackedGetTempFileURL() {
    console.debug('[shared env hijack/cloudfunc] hijacked getTempFileURL called')
    return callCloudMethod('getTempFileURL', Array.prototype.slice.call(arguments))
  }

  function hijackedDownloadFile() {
    console.debug('[shared env hijack/cloudfunc] hijacked downloadFile called')
    return callCloudFileMethod('downloadFile', Array.prototype.slice.call(arguments))
  }

  function hijackedDeleteFile() {
    console.debug('[shared env hijack/cloudfunc] hijacked deleteFile called')
    return callCloudMethod('deleteFile', Array.prototype.slice.call(arguments))
  }

  function createHijackedCloudMethod(methodName) {
    return function() {
      console.debug('[shared env hijack/cloudfunc] hijacked dynamic method called', methodName)
      return callCloudMethod(methodName, Array.prototype.slice.call(arguments))
    }
  }

  var staticKeys = { command:1, Geo:1, RegExp:1, serverDate:1 }
  var staticProps = {}
  var lazyMetaKey = typeof Symbol !== 'undefined' ? Symbol('cloudLazyMeta') : '__cloudLazyMeta__'
  function ensureStatics() {
    if (!originalDatabase) {
      console.debug('[shared env hijack/cloudfunc] ensureStatics skipped, database not ready')
      return
    }
    try {
      console.debug('[shared env hijack/cloudfunc] ensure database static props')
      var _db = originalDatabase()
      for (var k in staticKeys) {
        if (!(k in staticProps) && k in _db) staticProps[k] = _db[k]
      }
    } catch(e) {}
  }

  var eagerMethods = { get:1, add:1, update:1, remove:1, count:1, set:1, end:1, watch:1 }

  function getLazyMeta(value) {
    if (!value || (typeof value !== 'object' && typeof value !== 'function')) return null
    try {
      return value[lazyMetaKey] || null
    } catch(e) {
      return null
    }
  }

  function isPlainObject(value) {
    if (!value || Object.prototype.toString.call(value) !== '[object Object]') return false
    var proto = Object.getPrototypeOf(value)
    return proto === Object.prototype || proto === null
  }

  function hasLazyValue(value) {
    if (getLazyMeta(value)) return true

    if (Array.isArray(value)) {
      for (var i = 0; i < value.length; i++) {
        if (hasLazyValue(value[i])) return true
      }
      return false
    }

    if (isPlainObject(value)) {
      for (var k in value) {
        if (Object.prototype.hasOwnProperty.call(value, k) && hasLazyValue(value[k])) {
          return true
        }
      }
    }

    return false
  }

  function materialize(value) {
    var meta = getLazyMeta(value)
    if (meta) return replay(meta.dbArgs, meta.ops)

    if (Array.isArray(value)) {
      if (!hasLazyValue(value)) return value
      return value.map(function(item) { return materialize(item) })
    }

    if (isPlainObject(value)) {
      if (!hasLazyValue(value)) return value
      var out = {}
      for (var k in value) {
        if (Object.prototype.hasOwnProperty.call(value, k)) {
          out[k] = materialize(value[k])
        }
      }
      return out
    }

    return value
  }

  function materializeArgs(args) {
    return Array.prototype.map.call(args, function(arg) { return materialize(arg) })
  }

  function replay(dbArgs, ops) {
    console.debug('[shared env hijack/cloudfunc] replay database ops', {
      dbArgs: summarizeArgs(dbArgs),
      ops: summarizeOps(ops)
    })
    if (!originalDatabase) {
      throw new Error('wx.cloud.database is not ready')
    }
    var target = originalDatabase.apply(null, dbArgs)
    for (var i = 0; i < ops.length; i++) {
      var op = ops[i]
      if (op.type === 'get') {
        target = target[op.key]
      } else {
        target = target[op.key].apply(target, materializeArgs(op.args))
      }
    }
    return target
  }

  function flush(dbArgs, ops) {
    console.debug('[shared env hijack/cloudfunc] flush database ops after cloud ready', {
      dbArgs: summarizeArgs(dbArgs),
      ops: summarizeOps(ops)
    })
    return whenCloudReady().then(function() { return replay(dbArgs, ops) })
  }

  function createLazy(dbArgs, ops, withStatics) {
    return new Proxy(Object.create(null), {
      get: function(_, prop) {
        if (prop === lazyMetaKey) return { dbArgs: dbArgs, ops: ops }

        if (withStatics && prop in staticKeys) {
          if (!(prop in staticProps)) ensureStatics()
          if (prop in staticProps) return staticProps[prop]
        }

        if (prop === 'then' || prop === 'catch' || prop === 'finally') {
          var last = ops[ops.length - 1]
          if (!last || last.type === 'get') return undefined
          var p = flush(dbArgs, ops)
          return p[prop].bind(p)
        }

        if (typeof prop !== 'string') return undefined

        var getOps = ops.concat([{ type: 'get', key: prop }])
        return new Proxy(function() {
          var callOps = ops.concat([{
            type: 'call', key: prop, args: Array.prototype.slice.call(arguments)
          }])
          if (prop in eagerMethods) return flush(dbArgs, callOps)
          return createLazy(dbArgs, callOps, false)
        }, {
          get: function(_, sub) {
            if (sub === lazyMetaKey) return { dbArgs: dbArgs, ops: getOps }
            if (sub === 'then') return undefined
            if (typeof sub !== 'string') return undefined
            return createLazy(dbArgs, getOps, false)[sub]
          }
        })
      }
    })
  }

  function hijackedDatabase() {
    console.debug('[shared env hijack/cloudfunc] hijacked database called', summarizeArgs(arguments))
    return createLazy(Array.prototype.slice.call(arguments), [], true)
  }

  console.debug('[shared env hijack/cloudfunc] patch original wx.cloud methods in-place')
  try {
    originalCloud.init = hijackedInit
    originalCloud.database = hijackedDatabase
    originalCloud.uploadFile = hijackedUploadFile
    originalCloud.getTempFileURL = hijackedGetTempFileURL
    // callFunction / downloadFile / deleteFile 在基础库上常为不可枚举；for-in 会漏掉。
    // 且 runtime 上 wx.cloud = Proxy 可能不生效，必须 in-place 打到原对象。
    originalCloud.callFunction = createHijackedCloudMethod('callFunction')
    originalCloud.downloadFile = hijackedDownloadFile
    originalCloud.deleteFile = hijackedDeleteFile
    for (var originalKey in originalCloud) {
      if (
        originalKey !== 'Cloud' &&
        originalKey !== 'init' &&
        originalKey !== 'database' &&
        originalKey !== 'uploadFile' &&
        originalKey !== 'getTempFileURL' &&
        originalKey !== 'callFunction' &&
        originalKey !== 'downloadFile' &&
        originalKey !== 'deleteFile' &&
        typeof originalCloud[originalKey] === 'function'
      ) {
        originalCloud[originalKey] = createHijackedCloudMethod(originalKey)
      }
    }
  } catch(e) {
    console.debug('[shared env hijack/cloudfunc] patch original wx.cloud methods failed', safeErrorSummary(e))
  }

  var hijackedCloudBase = {}
  for (var key in originalCloud) {
    if (key !== 'Cloud' && typeof originalCloud[key] !== 'function') {
      hijackedCloudBase[key] = originalCloud[key]
    }
  }
  hijackedCloudBase.Cloud = CloudCtor
  hijackedCloudBase.init = hijackedInit
  hijackedCloudBase.uploadFile = hijackedUploadFile
  hijackedCloudBase.getTempFileURL = hijackedGetTempFileURL
  hijackedCloudBase.downloadFile = hijackedDownloadFile
  hijackedCloudBase.deleteFile = hijackedDeleteFile
  hijackedCloudBase.database = hijackedDatabase

  console.debug('[shared env hijack/cloudfunc] replace wx.cloud synchronously')
  // 显式挂上 callFunction / downloadFile / deleteFile：与 database 一样走劫持入口，避免 Proxy 直通未 ready 的实例。
  hijackedCloudBase.callFunction = createHijackedCloudMethod('callFunction')

  wx.cloud = new Proxy(hijackedCloudBase, {
    get: function(target, prop) {
      if (prop in target) return target[prop]
      // 非函数属性：ready 后可读实例字段；函数一律排队，禁止在 isCloudReady 前直调。
      if (cloudInstance && prop in cloudInstance) {
        var value = cloudInstance[prop]
        if (typeof value === 'function') {
          return createHijackedCloudMethod(prop)
        }
        if (isCloudReady) return value
      }
      if (prop === 'then' || prop === 'catch' || prop === 'finally') return undefined
      if (typeof prop !== 'string') return undefined
      return createHijackedCloudMethod(prop)
    },
    set: function(target, prop, value) {
      target[prop] = value
      return true
    }
  })

  startInit().then(function(instance) {
    ensureStatics()
    console.debug('[shared env hijack/cloudfunc] resolve cloud ready promise')
    resolveInitPromise(instance)
    isFileTaskCloudReady = true
  }).catch(function(err) {
    console.error('[shared env hijack/cloudfunc] shared env init failed', err)
    rejectInitPromise(err)
  })
  console.log('---hijack success (cloudfunc)---')}

hijackCloud();

try {
  wx.setStorageSync('aidev_task_id', '4804652716516179969')
} catch (e) {
  console.log('save taskId to storage failed', e)
}

;(function () {
  function reportObsVersion() {
    try {
      var obs = wx.obs
      if (!obs || typeof obs.event !== 'function') return
      obs.event('aidev_version', {
        task_id: '4804652716516179969',
      })
    } catch (e) {
      console.log('obs report version failed', e)
    }
  }
  try {
    wx.onAppShow(reportObsVersion)
  } catch (e) {
    console.log('obs register onAppShow failed', e)
  }
})();

wx.onAppShow(() => {
  const accountInfo = wx.getAccountInfoSync()
  const envVersion = accountInfo.miniProgram.envVersion
  if (envVersion !== 'trial') {
    return
  }
  wx.operateWXData({
    apiName: "GenAidevTokenByWebapi",
    reqData: {},
    complete: (res) => {
      const token = JSON.parse(res.rawData).access_token
      wx.request({
        url: 'https://servicewechat.com/aistream/wxaaidev/commroute/getsandboxexpinfo?aidev_token=' + token,
        method: 'POST',
        data: {},
        header: {
          "Content-Type": "application/json",
        },
        success: (res) => {
          console.log('getsandboxexpinfo', res)
          const resp = JSON.parse(res.data.data)
          const task_id = resp.task_id
          console.log('latest task_id is', task_id)

          if (typeof globalThis && typeof globalThis.window != 'undefined' && typeof globalThis.window.top != 'undefined' && globalThis.window.top._minicard) return
          if (task_id !== '4804652716516179969') {
            wx.showModal({
              title: '小工具已更新，请重新打开',
              showCancel: false,
              success (res) {
                wx.exitMiniProgram({
                  success: console.log('exit success'),
                  fail: console.log('exit fail')
                })
              }
            })
          }
        },
        fail: (err) => {
          console.log('getsandboxexpinfo fail', err)
        }
      })
    }
  })
});

// __AIDEV_INJECT__END__
App({
  onLaunch() {
    if (wx.cloud && typeof wx.cloud.init === 'function') {
      wx.cloud.init();
    }
  }
});

主执行清单：[`audio-tools-pro-development-plan.md`](audio-tools-pro-development-plan.md)。

# Audio Tools PRO 权益/支付接入记录 — 2026-12-05

## 已实现

独立 `backend/audio-pro.mjs`，不修改 AI-song `entitlements` 表及 Creator/Studio 授权。新增迁移 `0004_audio_tools_pro.sql` 保存服务端结账关联与经验证的最小事件账本，不保存卡号、完整通知、支付链接或音频。

- GET `/api/audio-pro/status`：服务器会话身份、PRO、付费截止、取消续费状态、免费测试状态；重新登录或另一浏览器读取同一账户可恢复权限（不恢复音频）。
- POST `/api/audio-pro/checkout`：同源验证、服务器固定商品/币种、已购检查、30分钟结账防重复意图、官方SDK authenticated checkout、服务端身份、非试用订阅；不接受客户端金额/账户/商品。
- POST `/api/audio-pro/portal`：使用服务端身份创建即时账单门户URL；不缓存/记录链接。取消通过支付商门户处理；退款联系支持。
- POST `/api/audio-pro/webhook`：官方SDK RSA验签及时间窗口；按环境、商店、商户商品metadata、服务端结账记录和买家身份关联。账本唯一业务事件key保证重复通知幂等，按业务时间而非到达时间计算。
- 只有 activated/renewed/recovered 且有有效的起止日期与期数才延长权益；payment_succeeded本身不包含期限，不能据此发放。canceling/canceled不缩短已付期限；past_due不延长。部分退款保留，当前期对应付款累计全额退款移除该期权限；旧期退款不撤销新期。缺少退款金额/期数标记人工复核，不冒充已完成自动处理。
- 前端五页共用权限面板与状态来源。收费模式下高级导出、批量、存储新素材、保存/应用/导入预设和选区循环受统一权限控制；已保存文件的读取/下载/删除与预设导出仍可用。定期/回焦点刷新及截止定时器处理到期；免费单文件、128kbps、独立变调/保调保持可用。

## 发布开关

`lib/audio/pro-policy.mjs` 中 `AUDIO_PRO_PREVIEW = true`，所以仍是明确的免费功能测试；**不是伪造已付费状态**。服务器 `pro` 不因此变为 true。即使误设 `AUDIO_PRO_SALES_ENABLED=true`，此开关未完成代码审核切换前也不能开结账。

收费必须同时将统一policy设为false并设置服务端sales开关。当前没有创建商品、启用结账、改线上价格、应用远程迁移或真实扣款。已有AI支付代码保持原样但不能作为新PRO的收费入口。

## 配置契约（只记录名字，不记录值）

测试和正式分别配置：`WAFFO_TEST_MERCHANT_ID`/`PRIVATE_KEY`/`STORE_ID`/`AUDIO_PRO_PRODUCT_ID` 与 `WAFFO_PROD_MERCHANT_ID`/`PRIVATE_KEY`/`STORE_ID`/`AUDIO_PRO_PRODUCT_ID`。可选 `WAFFO_TEST_WEBHOOK_PUBLIC_KEY` 与 `WAFFO_PROD_WEBHOOK_PUBLIC_KEY`；未覆盖时官方SDK按指定环境使用内置公钥。私钥仅服务器。

Waffo固定月付订阅商品须在对应环境的商店中，并设置**商户控制**的product metadata：`audio_tools_product_id` 等于该环境的实际商品ID。不以买家可控制的order metadata作为商品权益白名单；order metadata中的 `audio_pro_intent` 仅关联本服务器的意图。首发只处理USD月付，不开年付、试用或其他商品。

通知地址指向对应环境的 `/api/audio-pro/webhook`，订阅代码支持的事件。迁移必须在预览部署前先应用。商户Website正确配置，确保门户回站入口存在。

## 协议来源与依赖

固定官方 `@waffo/pancake-ts@0.29.0`，MIT，官方npm完整性保存在lock中；SDK负责请求RSA签名、authenticated checkout、门户与Webhook验证，未抄用旧HMAC占位方案。

- https://docs.waffo.ai/api-reference/webhooks
- https://docs.waffo.ai/guides/checkout-session
- https://docs.waffo.ai/guides/customer-portal-sso

## 验证与剩余门禁

`checks/audio-pro-entitlement.test.mjs`：真实RSA签名/错误/过期签名；测试/生产和账户隔离；SQLite真实表迁移、重复Webhook唯一记录；取消截止、自动到期、乱序续期、部分/全额/旧期退款；AI entitlements未受影响；beta不伪造付费且结账关闭。与预设/PCM测试共8项通过。生产build、Cloudflare Worker dry-run（无部署）通过。音频PRO流程浏览器回归通过。

**尚不能称为可收款**：
1. 真实商户测试Key/商品metadata/Google登录配置与官方沙箱完整购买、门户取消、续费通知、退款通知仍未验证。测试RSA是本地生成密钥，不是Waffo真实投递。
2. 缺失Webhook时的主动支付商状态对账尚未实现；目前“恢复”恢复本站已验证账本，不能找回根本没收到的购买。必须补官方查询schema验证后的订单对账。
3. chargeback处理及退款字段不全/争议情形需支付商实际样本和人工处理流程；不声称已覆盖所有拒付/部分退款业务。
4. 真实交易故障下重复订阅恢复、支付商产品和结账是否严格绑定、Cloudflare真实运行时SDK签名、账单门户身份隔离、网络失败尚需预览E2E。现有30分钟结账意图避免重复，但支付商失败后用户也可能需等窗口到期，待沙箱完善重试机制。
5. 前端本地计算不能保证不可破解的DRM。当前权限控制用于正常产品行为，不承诺篡改客户端后仍无法绕过；不为收费而上传音频。
6. 真实音乐听感/手机/Safari/10分钟容量与编码器许可分发仍独立待验收。公开商品价格及退款条款仍需确认，不自动发布收费。

下一步：合并确切代码到ShipSite有效基线，只部署预览及迁移；获得已配置项的名称/状态（不输出密钥），补真实沙箱及对账，再做收费放行。音频和PRO后端由Codex单一写者维护，ShipSite仅同步、构建、QA及获批发布。

## 本轮状态语义修正

销售是否开放与beta是否开放独立。AUDIO_PRO_PREVIEW关闭后，即使因维护暂停售卖，未付费用户也不会被状态接口自动授予advanced_access。新增收费policy构建测试验证此场景。配置预检脚本只输出名字/是否存在，不显示值；缺配置以退出码2报告，不代表产品功能测试失败。

## 业务故障支持编号与收费模式回归

预览先应用0005_audio_pro_operations.sql，再部署包装后的/api/audio-pro路由。错误响应和账单操作包含X-Audio-Pro-Reference，前端显示经过格式检查的编号。管理员可用参数化查询按id查audio_pro_operations，看到operation/http_status/code/created_at；严禁为了定位问题收集支付门户链接、密钥或完整通知。成功轮询与未授权Webhook不保存操作行；只把已验证付款账本用于授权，操作审计不代表付款或收入。

本轮新增15项自动测试通过（含3项审计SQLite测试）；隔离收费模式浏览器测试通过历史文件取回、到期、乱序请求、支持编号和重复点击保护。测试使用受控状态响应，不等于Waffo沙箱或正式收款验收。

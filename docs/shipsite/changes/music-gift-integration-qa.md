# Music Gift 代码整合 — 预览全流程质检报告

状态：**待站长确认**（不合并 main、不上线生产、不改任何生产配置与生产 D1）  
任务：task_c75d5a0f56414bab8700（整合预览全流程质检并出具报告）  
基线：源分支 `codex/music-gift-integration-1214` @ `ace12b8f4ed499a1982381adc8eab0a003a502f0`，工作树固定基线 `4493aa7fa6b7`（平台证据：与该提交相差文件为无）

> 撰写轮次无执行工具：`npm test`、`npm run build`、`checks/gift-commerce-browser.cjs` 与内容哈希的**实测数值**由确定性运行轮次按 §4 程序执行后回填 §7，本报告不代填、不伪造，也不把模拟结果报成真实交易；§3 的静态核对结论均给出可复核证据。

## 1. 基线与导入内容

- 组成：功能提交 `fd0c819aab8c`（Music Gift checkout：私有投递、订单找回、撤销）+ main `2e3f55cf7e73`（shipsite-check 工作流）；礼物表迁移顺延编号为 `migrations/0011_music_gifts.sql`，保留 main 的 `0010_fulfillment.sql`。未恢复任何分叉旧版文件。
- 任务描述文本中的 “codex/music-gift-integration-1211” 为陈旧编号：实际源绑定与站长会话均为 `…1214`，基线提交同为 `ace12b8f…`。
- 导入内容哈希：`sha256sum migrations/0011_music_gifts.sql`（命令见 §4.2，数值回填 §7）。

## 2. 安全红线（最高约束）

1. **共享生产库禁写**：`wrangler.toml` 中 `env.preview.DB` 与 `env.production.DB` 绑定同一库 `voicetosong-production`（`999d5a77-23d0-4d6b-a0e8-bb8625cbcaef`）。对该库禁止：应用迁移、写测试订单、任何含写入的 QA、`wrangler d1 execute --remote`、远端 `d1 migrations apply`。
2. **浏览器质检写入仅限本地隔离测试库**：`checks/gift-fixture.mjs` 以 `node:sqlite` 的 `:memory:` 库按文件名序应用全部 migrations；`globalThis.fetch` 被替换为本地 provider（checkout 跳转 `checkout.example` 由路由本地应答，支付事件由本地 RSA fixture 签名），不产生任何真实 Waffo 请求；截图与下载仅写 `.cache/gift-commerce/`。
3. **收款默认关闭**：仓库不含 `GIFT_CHECKOUT_ENABLED` 与 `GIFT_PRODUCT_ID`，礼物 checkout 返回 503 `checkout_closed`；离线导出与免费分享路径不受影响。
4. 本任务仅新增本报告文件，不改任何源码、配置、迁移与密钥；不输出任何密钥值。

## 3. 静态核对结论（无需运行即可复核）

| 项 | 结论 | 证据 |
| --- | --- | --- |
| 未合并 main | 确认 | 本任务只写本报告；合并由 Shipsite 发布流程在站长确认后执行 |
| 未上线生产 | 确认 | 平台记录的线上生产提交仍为 `584f495e078a`（落后固定基线 7 个提交），生产未含 Music Gift 代码；本任务无部署动作 |
| 未改生产配置 | 确认 | `wrangler.toml`、`backend/product-map.json`、`backend/tiers.json` 与基线一致；未新增/修改环境变量、secret、产品或价格 |
| 礼物定价 USD 9.99 一次性 | 静态确认 | `backend/gifts.mjs`：`const price = "9.99"`；checkout 前强制查询 Waffo 目录，要求 `onetimeProduct` 存在且价格为 `USD 9.99`，否则 503 `checkout_closed`；`giftEvent` 仅接受 `currency === "USD"` 且 `amountUsd === 9.99` 的 `order.completed`，无订阅周期参与 |
| 订阅与免费分享不受影响 | 静态确认 | 礼物走独立 `GIFT_PRODUCT_ID`，`giftsEnabled` 拒绝其等于任何订阅产品 ID；`applyBillingEvent` 将 `tier:"music-gift"`、`orderMetadata.gift`、`gift_` 前缀外部单号或 `productId === env.GIFT_PRODUCT_ID` 的事件改道 `giftEvent`，后者只写 `music_gifts`，从不写 `entitlements`；免费/匿名路径不经过礼物与支付代码 |
| 模拟结果不报真实交易 | 确认 | §4.3 的通过仅为本地模拟回归证据；真实交易证据只能来自 Waffo 测试仪表板（§6 阻塞） |

## 4. 执行程序（由确定性运行时按序执行）

### 4.1 单测与构建

```bash
npm test        # node --test checks/*.test.mjs（无网络）
npm run build   # next build --webpack + postbuild 脚本链
```

任一失败：把失败用例/构建阶段逐条记入 §7，不标记通过。

### 4.2 迁移与哈希（隔离）

按 `docs/shipsite/changes/music-gift-integration-migration.md` §4 程序执行：`wrangler d1 execute DB --local --env preview --persist-to <一次性目录>` 按文件名序应用 `migrations/0*.sql`（0011 最后）；验证该报告 §5.1 的 4 个表/索引对象与 §5.2 的定时清理（预期 `music_gifts_left=0`、`gift_files_left=0`）；全程不触碰共享生产库。随后在仓库根目录：

```bash
sha256sum migrations/0011_music_gifts.sql   # macOS 用: shasum -a 256 migrations/0011_music_gifts.sql
```

数值回填 §7，即导入内容哈希。

### 4.3 浏览器全流程（11 项）

前置：按 `docs/music-gift-checkout.md` 安装 Playwright 与 Chrome（`PLAYWRIGHT_PATH` / `CHROME_PATH` 可选覆盖）。仓库根目录执行：

```bash
node checks/gift-commerce-browser.cjs
```

| # | 验收项 | 通过证据（与脚本断言/控制台输出一一对应） |
| --- | --- | --- |
| 1 | 首页 Send as a gift | `/` 点击 “Send as a gift” 进入礼物页，出现 “Your Voicetosong track” |
| 2 | 试听 | `.unseal` 后 `.letter audio` 播放越过 0.35s（15 秒预览截断） |
| 3 | 订单找回 | “My gifts (1)” → “Open gift” 后 Gift link 与原链接一致；控制台 `account recovery OK` |
| 4 | 未付款拦截 | 支付返回页显示 “Payment hasn’t been confirmed yet…”，`Save MP3` 计数为 0；控制台 `return alone cannot unlock` |
| 5 | MP3 | “Save MP3” 下载的 `gift.mp3` 字节与源 MP3 完全一致 |
| 6 | 离线文件 | “Download gift” 保存 `gift.html`（可离线打开的完整信件页） |
| 7 | 打印 QR | 生成 `print.pdf`（打印样式只剩 QR 卡片） |
| 8 | 免登录收礼 | 匿名（无会话）打开礼物链接：信件文案逐字一致、无 `mg-offer`、照片切换按钮可用、音频越过 0.5s 并在 43s 内播完；控制台 `anonymous received and heard full song` |
| 9 | 撤销 | “Turn off link”（确认对话框接受）→ “Link and QR code turned off.” |
| 10 | 分享页刷新 | 收礼页刷新后显示 “may have expired”，撤销后的链接被拒 |
| 11 | 手机端 | 收礼页在 390×844 视口完成第 8–10 项断言 |
| — | 无页面错误 | 全程 `errors` 数组为空；控制台 `revoked link denied, no page errors` |

任何一项失败：在 §7 逐条记录失败项、断言消息与控制台输出并列为阻塞，不整体标记通过。

## 5. 平台发布质检清单

| 检查项 | 结论 |
| --- | --- |
| 不合并 main | 确认（§3） |
| 不上线生产 | 确认（§3：线上提交未变） |
| 不改生产配置 | 确认（§3） |
| 礼物 USD 9.99 一次性定价 | 静态确认（§3） |
| 订阅与免费分享不受影响 | 静态确认（§3） |
| npm test / npm run build | 待运行时回填 §7 |
| checks/gift-commerce-browser.cjs 全流程 | 待运行时回填 §7（11 项对照 §4.3） |
| 迁移 0011 隔离验证 | 以 music-gift-integration-migration.md §7 回填记录为准 |
| Waffo sandbox 真实订单/退款 | 阻塞（§6：测试商品未确认） |

## 6. 阻塞项

**BLOCKED：Waffo 测试店铺专属一次性测试商品未确认。**

- 仓库无 `GIFT_PRODUCT_ID`，`backend/product-map.json` 无礼物商品，`docs/payments-setup.md` 产品清单亦无礼物商品；仅凭源码无法确认测试店铺（`WAFFO_STORE_ID = STO_7XA5STV3uS0JB4H994WMON`）已存在 USD 9.99 一次性（onetime）商品。详见 `docs/shipsite/changes/music-gift-integration-waffo-audit.md`。
- 解除条件（站长动作）：在 Waffo **测试**店铺创建/确认该商品（USD 9.99，无订阅、无促销）并配置为 preview Worker 的 `GIFT_PRODUCT_ID`，然后方可按 `docs/music-gift-checkout.md` 第 2–3 步在隔离预览开启 `GIFT_CHECKOUT_ENABLED=true` 做真实 sandbox 签名订单/退款验证。
- 在此之前 sandbox 真实交易验证保持阻塞；`checks/gift-commerce-browser.cjs` 的任何通过结果不得报告为真实交易。
- 次要条件：浏览器检查需环境提供 Playwright + Chrome；缺失时按 §4.3 记为该项阻塞。

## 7. 执行记录（由确定性运行时/执行轮次按 §4 程序回填）

| 字段 | 值 |
| --- | --- |
| 执行时间（UTC） | 待回填 |
| `npm test` | 待回填（预期全部通过） |
| `npm run build` | 待回填（预期成功） |
| 浏览器全流程 11 项 + 无页面错误 | 待回填（预期 §4.3 全部通过；失败逐条记录） |
| 迁移 0011 隔离验证 | 见 `docs/shipsite/changes/music-gift-integration-migration.md` §7（预期 music_gifts_left=0、gift_files_left=0） |
| sha256(migrations/0011_music_gifts.sql)（导入内容哈希） | 待回填 |
| 阻塞 / 异常 | Waffo 测试一次性商品未确认（§6，静态即可确认，持续有效直至站长配置） |

## 8. 结论与状态

- 质检程序、红线与静态核对结论如上；`npm test`、`npm run build`、浏览器全流程与哈希的实测结果由运行时回填 §7 后本报告即完整。
- 全部通过后**停在待站长确认**：不自动合并 main、不上线生产、不改生产配置、不触碰生产 D1。
- 站长确认前待办：① 核阅 §7 回填结果；② 解除 §6 阻塞（确认 Waffo 测试一次性商品并配置 preview `GIFT_PRODUCT_ID`）后另行安排 sandbox 真实订单/退款验证。

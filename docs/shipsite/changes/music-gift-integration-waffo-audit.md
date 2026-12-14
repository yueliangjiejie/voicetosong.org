# Music Gift Waffo 测试环境一次性商品审计

任务：task_32f5fd0a14ae44da8562（只读审计）。基线：codex/music-gift-integration-1214 @ ace12b8f4ed4。审计对象：`backend/product-map.json`、`backend/tiers.json`、`backend/pay.mjs`、`docs/payments-setup.md`，参照 `backend/gifts.mjs`、`migrations/0011_music_gifts.sql`、`checks/gift-commerce-browser.cjs`、`docs/music-gift-checkout.md`。本报告不含任何密钥值，未改动任何文件配置、商品或生产环境。

## 结论

- **礼物定价**：一次性 USD 9.99。依据：`backend/gifts.mjs` 中 `price = "9.99"` 常量；checkout 在创建会话前查询 Waffo 目录，要求 `onetimeProduct` 存在且有 `currency === "USD"` 且 `Number(priceInfo.amount) === 9.99` 的价格，否则返回 `checkout_closed`（503）；`giftEvent` 侧只接受 `info.type === "order.completed"`、`info.currency === "USD"`、`info.amountUsd === 9.99` 的事件并把礼物置为 `paid`。无订阅周期字段参与礼物流程。
- **订阅与免费分享不受影响的判定依据**：
  1. 礼物走独立的环境变量 `GIFT_PRODUCT_ID`，`giftsEnabled()` 明确拒绝 `GIFT_PRODUCT_ID` 等于 `backend/product-map.json` 中任何订阅产品 ID 的配置（Creator/Studio 产品 ID 会被拒绝启用）。
  2. `backend/pay.mjs` 的 `applyBillingEvent` 在订阅授予逻辑之前，把带 `tier === "music-gift"` 元数据、`orderMetadata.gift`、`orderMerchantExternalId` 以 `gift_` 开头、或 `productId === env.GIFT_PRODUCT_ID` 的事件改道到 `giftEvent`；`giftEvent` 只写 `music_gifts` 表，从不写 `entitlements`，因此不会授予或移除任何订阅计划。
  3. `backend/tiers.json` 与 `backend/product-map.json` 在本分支未被改动：creator $9.99/mo（首月 $3.49）、creator-annual $96/yr、studio $24.99/mo、studio-annual $240/yr；audio-pro 仍为 null（无产品、无 checkout）。免费（anonymous/free）路径不经过任何礼物或支付代码。
  4. 注意一个巧合风险点：礼物价格 9.99 与 Creator 月付价格数值相同，但两者通过产品 ID、事件元数据（`tier:"music-gift"`、`gift:<id>`）与 `orderMerchantExternalId:"gift_<id>"` 三重区分，且 `giftEvent` 校验 `info.productId === row.product` 与 `meta.account === row.owner`，误路由会被 `gift_payment_mismatch` 拒绝。
- **密钥安全**：`docs/payments-setup.md` 记录测试密钥（`PAYMENT_TEST_MERCHANT_ID`、`PAYMENT_TEST_PRIVATE_KEY`）只绑定在 preview Worker，生产 Worker 不绑定；所有密钥值只存在于 secret，仓库与 wrangler.toml 变量表中只有名字与 `WAFFO_STORE_ID`（店铺 ID，非密钥）。本审计未读取、未输出、未改动任何密钥。

## 阻塞项（sandbox 真实签名订单/退款测试的前提）

**BLOCKED：专属一次性测试商品未在仓库中确认。**

- 仓库中没有提交 `GIFT_PRODUCT_ID`（它只应作为 preview 环境变量存在）。`backend/product-map.json` 只含四个订阅产品；`docs/payments-setup.md` 的产品清单也没有礼物商品。因此仅凭源码**无法确认** Waffo 测试店铺（`WAFFO_STORE_ID = STO_7XA5STV3uS0JB4H994WMON`）里已存在一个 USD 9.99 的一次性（onetime）商品。
- 需要站长动作：在 Waffo **测试**店铺中创建/确认该专属一次性商品（USD 9.99，无订阅、无促销），并将其 ID 配置为 preview Worker 的 `GIFT_PRODUCT_ID` secret/变量。商品缺失时不得开启 `GIFT_CHECKOUT_ENABLED=true`。
- 在此之前，sandbox 真实签名订单/退款验证保持阻塞状态。

## 模拟结果不作为真实交易

`checks/gift-commerce-browser.cjs` 的全流程（Send as a gift、试听、订单找回、未付款拦截、MP3、离线文件、打印 QR、免登录收礼、撤销、分享页刷新、手机端）在本地运行：Playwright 从 `dist` 与本地 SQLite 提供请求，checkout 跳转到 `checkout.example`，支付事件由本地 fixture 签名（`gift-fixture.mjs`），不产生任何真实 Waffo 请求或扣款。其通过结果只能作为功能回归证据，**不得**报告为真实交易。真实 sandbox 证据须来自 Waffo 测试仪表板可核对的真实测试订单与退款事件（参照 `docs/music-gift-checkout.md` 第 3 步清单：目录查询与元数据、实付金额、店铺、订单、退款事件与结算）。

## 迁移与隔离约束（确认项）

`migrations/0011_music_gifts.sql` 建 `music_gifts`（含 owner/expires 索引、order_id 与 token 唯一约束）与 `gift_files`（(gift,part,chunk) 主键、ON DELETE CASCADE）。按 Change 约束只能在本地/独立临时库（`wrangler d1 --local` 加独立 persist 目录）应用验证，严禁对 `env.preview.DB` 与 `env.production.DB` 指向的共享库（wrangler.toml：preview 与 production 均绑定 `voicetosong-production` / `999d5a77-23d0-4d6b-a0e8-bb8625cbcaef`）执行迁移或含写入的 QA。

## 状态

**待站长确认**：确认测试商品后即可解除阻塞，按 `docs/music-gift-checkout.md` 第 2–3 步在隔离预览环境做真实 sandbox 订单/退款验证；在此之前不合并 main、不上线、不改生产配置。
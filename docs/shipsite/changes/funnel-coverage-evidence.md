# 漏斗六阶段埋点与证据（funnel coverage evidence）

Task: task_a48e8b8fb37f442b896e · 基线 pinned 41047017807b（main 含 5227cb3、f6624f4，保留 Codex 增量，未覆盖旧快照）。

六阶段定义：started 实际开始 → listened 试听 → checkout_opened 结账打开 → paid_first_use 付款及首次使用 → delivered 交付 → downloaded 下载。
本次改动：backend/gifts.mjs（补记 gift_delivered / gift_downloaded）、backend/store.mjs（FUNNEL_STAGES + funnelSummary 六阶段聚合，含 abandoned 对照与 other 兜底桶）、checks/funnel-coverage.test.mjs（新增断言）。

## 各阶段验证证据

### 1. started 实际开始 — 已验证
- 发射点：成歌工具 `task_start`（浏览器 → POST /api/_site/events → D1）；礼物 `gift_checkout_requested`（backend/gifts.mjs 保存草稿时）、`gift_link_created`（创建分享链接时）。
- 落库：backend/store.mjs `recordEvent` → shipsite_events。
- 证据：checks/voice-flow.cjs 断言 task_start 恰好一次（reload/return/offline/probe 等模式均覆盖）；checks/funnel-coverage.test.mjs 行为断言 gift_checkout_requested 恰好 +1，并静态断言发射点存在。

### 2. listened 试听 — 已验证
- 发射点：`shared_song_play`（components/native/SharePlayer.tsx，首次 onPlaying）；礼物信纸播放 `gift_play_ended`（app/music-gift/Delivery.tsx，由发布契约测试强制存在）；成歌工具 `song_first_play`（站点自有关键事件，名称见 components/site/SiteCtaEvents.tsx；其发射器在成歌工具组件内，本次未加载该源码 —— 该子项以命名证据记录，不单独标完成）。
- 证据：checks/release-contract.test.mjs 断言 Delivery.tsx 含 gift_play_ended；checks/funnel-coverage.test.mjs 静态断言 SharePlayer 的 shared_song_play 发射；checks/gift-commerce-browser.cjs 走通收件人完整播放（"anonymous received and heard full song"）。

### 3. checkout_opened 结账打开 — 已验证（复查结论：两条业务线原本均已落库，未发现漏记）
- 发射点：订阅 `checkout_started` + `checkout_opened`（backend/pay.mjs 结账路由，302 前落库）；礼物 `gift_checkout_opened`（backend/gifts.mjs，结账会话创建成功后）。
- 证据：checks/conversion.test.mjs 断言事件序列 ["checkout_requested","checkout_login_required","checkout_started","checkout_opened"]（含 sign-in resume 场景，以及缺 token / provider 失败时不报 redirect 的反向断言）；checks/funnel-coverage.test.mjs 行为断言 gift_checkout_opened 恰好 +1。

### 4. paid_first_use 付款及首次使用 — 部分验证（礼物侧已验证；订阅侧「首次使用」不标完成）
- 礼物付款：`gift_paid` 只在验签后的 provider webhook 落库（backend/gifts.mjs giftEvent，applied/duplicate 幂等）。证据：checks/gift-commerce.test.mjs（金额/商品/买家不一致不落账、退款后不可下载）+ checks/funnel-coverage.test.mjs 行为断言 event 后 gift_paid 恰好 +1。
- 礼物首次使用 = 收件人首次打开，由阶段 5 的 gift_delivered 行为断言覆盖。
- 订阅付款：`checkout_completed` 在 grant 路径落库（backend/pay.mjs applyEventToEntitlements；funnel-coverage 静态断言）。订阅「首次使用」依赖 fulfillment_ledger 的 usage 回写（markFulfillmentUsed），其调用点在本次可读范围之外，无仓库内测试证据 → **不标完成**，待上线后按 fulfillment_ledger.used_count / usage 事件核验。

### 5. delivered 交付 — 已验证（本次修复的漏记）
- 修复前：礼物 open 动作由 deliver() 直接回文件，D1 无任何记录（「交付后未记」）。
- 修复：backend/gifts.mjs open 动作在响应成功后记 `gift_delivered`（props 仅 shared 布尔，无个人信息；该查询 SELECT 增加 state 以区分 paid/shared 交付）；坏链与失败响应不计数。
- 证据：checks/funnel-coverage.test.mjs 行为断言：open 成功恰好 +1、坏 token 404 且计数不变、回传文件字节与购买内容一致。

### 6. downloaded 下载 — 已验证（本次修复的漏记）
- 修复前：买家 Save MP3（download 动作）不落任何事件。
- 修复：backend/gifts.mjs download 动作在响应成功后记 `gift_downloaded`。
- 成歌侧 MP3 导出信号 `export` 由浏览器上报；checks/voice-flow.cjs 断言分享不会误记为 export（下载与分享分离）。
- 证据：checks/funnel-coverage.test.mjs 行为断言 download 成功恰好 +1 且文件与 song 一致。

## 聚合与「无结果 / 不丢事件」
- backend/store.mjs 新增 `funnelSummary(env,{since})`：GROUP BY name 读取 shipsite_events，按 FUNNEL_STAGES 六桶归总；未匹配任何桶的事件名仍完整出现在 `other`，任何已落库事件不会从汇总中消失。
- abandoned 路径进入同一汇总（`abandoned_open` = abandoned_checkouts 未过期行数），用于对照「结账打开 → 付款」的差值；礼物侧弃单对照 = gift_checkout_requested 与 gift_paid 之差。
- 落库通道 recordEvent 保持「失败只告警、不阻断访客动作」（既有行为，未改）。生产 D1（voicetosong-production）的线上查询核验由发布流程在上线后执行；本仓库内证据以上述测试为准。

## 明确未做 / 未改
- lib/shipsite-funnel.js 未编辑：文件头注明其为平台每次构建重写的生成物，编辑不会随构建保留；浏览器侧六阶段信号已经由 lib/events.ts reportEvent → /api/_site/events → D1 全量落库。
- SiteAnalytics.tsx 未改：生产构建已加载 owner 标签（GA4/Clarity/Cloudflare/Plausible），lib/events.ts 已把每个事件转发给这些工具；/music-gift 页不加载第三方统计是现状隐私取舍，保持不变，第一方 D1 记录不受影响。
- 支付价格（$9.90 / tiers.json）、密钥、生产数据、D1 与库绑定（wrangler.toml）、DNS：未改动；backend/pay.mjs 未改动。

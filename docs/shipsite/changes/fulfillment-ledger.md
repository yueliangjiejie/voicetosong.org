# 付费承诺履约台账（fulfillment_ledger）

把「卖出去了但用没用上」变成可查的数据：购买完成（已验证签名的 Waffo 记账事件授予权益）时，按购买档位把每项已售承诺写成一行台账；付款后的使用事件统计据此区分已用/未用。

## 写入时机与幂等

- 位置：`backend/pay.mjs` `applyEventToEntitlements` 的授予分支，在 `entitlements` 落库后调用 `backend/store.mjs` 的 `recordFulfillment`。
- 只有 creator / studio 计划产生台账行；free、anonymous 与未映射产品不写行。
- 幂等：`UNIQUE(order_id, tier_id, entitlement_key)`。同一订单的重复通知刷新 `target_date` 而不重复建行；事件重放在 `webhook_events` 层就被忽略，到不了台账。写入失败只记日志，不影响已授予的权益。

## 台账行（只读 backend/tiers.json，不新增承诺、不改价格）

| 授予计划 | entitlement_key | 数量 | 周期 | 成本估算 (USD/周期) |
| --- | --- | --- | --- | --- |
| creator | songs_per_month | 60 | month | 3.00 |
| creator | downloads_per_month | 60 | month | 0.60 |
| creator | commercial_license | 1 | period | 0.00 |
| studio | songs_per_month | 120 | month | 6.00 |
| studio | downloads_per_month | 120 | month | 1.20 |
| studio | commercial_license | 1 | period | 0.00 |
| studio | priority_queue | 1 | period | 0.00 |

- creator-annual / studio-annual 授予 creator / studio：台账同时记 `tier_id`（卖出的档位）与 `plan`（授予的计划），权益数量取授予计划在 tiers.json 的限额。
- tiers.json 没有的限额不生成行；续费若带新订单 ID 则生成新周期的行。

## 成本估算（静态保守值，仅记账）

常量在 `backend/store.mjs` 的 `FULFILLMENT_UNIT_COST_ESTIMATES`：

- 单次成歌 = 一次自托管 ACE-Step 1.5 桥调用 ≈ $0.05
- 单次 MP3 下载 = D1 音频分块读出 ≈ $0.01
- 商业用途授权、优先队列：无边际成本，记 $0

按满额用量估算的周期成本：Creator ≈ $3.60（售价 $9.99/月）、Studio ≈ $7.20（售价 $24.99/月），付费毛利为正。这些字段是估算，不是价格，从不向买家收取。

## target_date（目标日期）

= 本次授予的计费周期到期时间（webhook 的 `currentPeriodEnd`，缺失时按计费周期推算），与 `entitlements.valid_until` 同源同值，即该承诺应在此之前被兑现。

## 使用统计留位

`status`（默认 `pending`）、`used_count`、`last_used_at` 由付款后使用事件（生成、下载、导出路径发出的按订单+用户区分的事件）更新；本批台账交付负责授予时落行与读取函数（`fulfillmentRecords`，可按订单或用户查询）。

## 不变量

- 只登记 `backend/tiers.json` 现有承诺；不新增承诺、不改价格、免费层零改动。
- `fulfillment_ledger` 不参与任何计费判断，只是观测台账。

## QA 验证路径

- `npm test`（checks/entitlement.test.mjs）：内存 SQLite 自动执行 `migrations/*.sql`，creator/studio 授予后可查 `fulfillment_ledger` 对应行（order_id、sub、cost_estimate_usd、target_date 齐全）。
- 真实测试订单：签名 webhook 触发一次授予后执行 `SELECT * FROM fulfillment_ledger WHERE order_id = ?`，应返回该档位每项权益各一行。

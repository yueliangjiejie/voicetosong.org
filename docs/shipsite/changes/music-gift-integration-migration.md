# Music Gift 代码整合 — 0011_music_gifts.sql 隔离迁移验证报告

状态：**待站长确认**（不合并 main、不上线、不改任何生产配置与生产 D1）  
任务：task_3bb96aaa900e4fe1a627（隔离验证 0011_music_gifts.sql 迁移）

一句话：礼物表迁移只在 `wrangler d1 --local` + 独立 persist 目录的临时测试库中按序应用与验证，全程不触碰 `env.preview.DB` / `env.production.DB` 指向的共享生产库；执行数值由运行轮次按本报告 §4 的程序执行后回填 §7，再交站长确认。

## 1. 基线与导入内容

| 项 | 值 |
| --- | --- |
| 分支 | `codex/music-gift-integration-1214` |
| 导入 HEAD / 固定基线 | `ace12b8f4ed499a1982381adc8eab0a003a502f0`（平台证据：该提交即当前默认分支 head） |
| 组成 | 功能提交 `fd0c819aab8c`（Music Gift checkout：私有投递、订单找回与撤销）+ main `2e3f55cf7e73`（shipsite-check 工作流 1.8.92） |
| 迁移文件 | `migrations/0011_music_gifts.sql`：`music_gifts`、`gift_files` 两表，`gifts_by_owner`、`gifts_expiry` 两索引（原文见附录 A） |
| 与分叉的关系 | 分叉提交原以 `migrations/0010_music_gifts.sql` 携带同一份礼物 schema；整合保留 main 的 `0010_fulfillment.sql`（履约账本），礼物表顺延编号为 0011，内容与分叉版逐字一致（以基线文件与附录 A diff 为准）。未恢复任何分叉旧版文件。 |

逐文件静态审阅（0001→0011）：全部为建表/加列/建索引/一次性回填，按文件名序可在全新库上依次执行，无跨文件反向依赖；`0011_music_gifts.sql` 只依赖同文件内先建的 `music_gifts`（`gift_files` 的外键指向它），单独应用亦可完成本任务验证。

## 2. 安全红线（本任务最高约束）

1. `wrangler.toml` 中 `env.preview.DB` 与 `env.production.DB` 绑定**同一共享生产库**：`database_name = "voicetosong-production"`、`database_id = 999d5a77-23d0-4d6b-a0e8-bb8625cbcaef`。对该库禁止：应用迁移、写测试订单、任何含写入的 QA、`wrangler d1 execute --remote`、远端 `d1 migrations apply`。
2. 所有验证只在 `wrangler d1 --local` + 独立 `--persist-to` 目录的临时库进行；`--local` 只读写本机临时 SQLite，不产生任何远端调用。`--env preview` 仅用于从 wrangler.toml 解析 `DB` 绑定，不改变这一隔离性质。
3. 账号 D1 已达 10 库上限（wrangler.toml 注释），暂无法另建独立预览库——这正是必须用一次性本地临时库的原因。
4. 本任务不改 `wrangler.toml`、不设置 `GIFT_CHECKOUT_ENABLED`、不动 `GIFT_PRODUCT_ID` 与任何支付配置；`GIFT_CHECKOUT_ENABLED` 未配置时礼物收款默认关闭，不影响订阅与免费分享。

## 3. 导入内容哈希

在仓库根目录执行：

```bash
sha256sum migrations/0011_music_gifts.sql   # macOS 用: shasum -a 256 migrations/0011_music_gifts.sql
```

- 哈希值由执行轮次计算并回填 §7；本文档撰写轮次无执行工具，不代填数值，避免伪造。
- 内容一致性另由附录 A 保证：基线 `ace12b8f…` 的 `0011_music_gifts.sql` 与附录 A 逐字一致，可直接 diff 比对。

## 4. 隔离执行程序（按序应用并验证）

复制到仓库根目录执行（bash，CI/非交互环境亦可）：

```bash
set -euo pipefail

# 一次性隔离工作目录：全新临时库 + 独立 persist 目录（脚本只删除这一个目录）
QA="$PWD/.cache/gift-migration-qa"
rm -rf "$QA" && mkdir -p "$QA/persist"

# --env preview 仅用于从 wrangler.toml 解析 DB 绑定；
# --local + --persist-to 使全部读写落在本机临时 SQLite，
# 不触碰 env.preview.DB / env.production.DB 指向的共享生产库（999d5a77-…）。
D1() {
  npx wrangler d1 execute DB --local --env preview --persist-to "$QA/persist" "$@"
}

# 1) 从零按文件名序应用全部迁移（0001 → 0011，0011 最后），即目标预览库应有的完整形态
for f in migrations/0*.sql; do
  echo "== applying $f =="
  D1 --file "$f"
done

# 2) 表与索引存在性：应恰返回 §5.1 列出的 4 个对象
D1 --command "SELECT type,name,tbl_name FROM sqlite_master WHERE name IN ('music_gifts','gift_files','gifts_by_owner','gifts_expiry') ORDER BY type,name"

# 3) 结构与约束（建表/建索引语句原文，含 PK/FK/UNIQUE/DEFAULT）
D1 --command "SELECT name,sql FROM sqlite_master WHERE tbl_name IN ('music_gifts','gift_files') AND sql IS NOT NULL ORDER BY name"

# 4) 造一条已过期礼物 + 一个媒体块（id/owner/product 均为纯 QA 假值，仅存在于临时库）
D1 --command "INSERT INTO music_gifts(id,owner,product,state,details,created,expires) VALUES('qa00000000000000000000000000000a','qa_owner','qa_product','pending','{}',1,1)"
D1 --command "INSERT INTO gift_files(gift,part,chunk,bytes) VALUES('qa00000000000000000000000000000a',0,0,'cQ==')"

# 5) 执行 worker.mjs scheduled() 里同一条清理语句（生产用 ? 绑定 Date.now() 毫秒；
#    此处以等价的当前毫秒时间戳代入）
D1 --command "DELETE FROM music_gifts WHERE expires<=CAST(strftime('%s','now') AS INTEGER)*1000"

# 6) 清理结果：预期 music_gifts_left=0 且 gift_files_left=0（级联行为见 §5.2）
D1 --command "SELECT (SELECT count(*) FROM music_gifts) AS music_gifts_left,(SELECT count(*) FROM gift_files) AS gift_files_left"

# 7) 导入内容哈希（结果回填 §7）
sha256sum migrations/0011_music_gifts.sql
```

验证后整个 `.cache/gift-migration-qa/` 可整体删除；目录内只有临时测试数据，不含任何生产数据。

## 5. 验证项与预期结果

### 5.1 表与索引存在（步骤 2/3）

`sqlite_master` 查询应恰返回以下 4 个对象：

- `index gifts_by_owner`：music_gifts(owner, created)
- `index gifts_expiry`：music_gifts(expires)
- `table music_gifts`：9 列 —— id（TEXT PRIMARY KEY）、owner、product、state（DEFAULT 'pending'）、order_id（UNIQUE）、token（UNIQUE）、details、created、expires
- `table gift_files`：4 列 —— gift、part、chunk、bytes，PRIMARY KEY(gift, part, chunk)，外键 gift → music_gifts(id) ON DELETE CASCADE

（`order_id`/`token` 的 UNIQUE 与 gift_files 的复合主键会额外生成 sqlite_autoindex 自动索引，属正常，不计入上述 4 个对象。）

### 5.2 定时清理逻辑可用（步骤 4–6）

插入 `expires=1` 的礼物与 1 个媒体块后，执行与 worker.mjs `scheduled()` 相同的 `DELETE FROM music_gifts WHERE expires<=?`（毫秒时间戳），预期计数 **music_gifts_left=0、gift_files_left=0**：礼物行被删除，`gift_files` 由外键 ON DELETE CASCADE 级联删除。若 `gift_files_left≠0`（本地模拟未启用外键级联），记为阻塞并升级：在预览库启用礼物功能前须核实 D1 的外键级联行为，不得据此宣布验证通过。

### 5.3 保留期与排程（基线代码证据，无需运行）

- 草稿保留 24 小时：backend/gifts.mjs `saveDraft` 写入 `expires = now+DAY`（86400000 毫秒）
- 支付后保留 30 天：`giftEvent` 写入 `expires = Date.now()+30*DAY`
- 退款：`expires = Date.now()`（立即进入可清理状态）且 `token=NULL`
- 清理语句：worker.mjs `scheduled()` → `DELETE FROM music_gifts WHERE expires<=?`（绑定 `Date.now()` 毫秒）
- 排程：wrangler.toml `[triggers]` 与 `[env.preview.triggers]` 均为 `17 3 * * *`（每日 03:17 UTC）

### 5.4 索引可用性（可选观察项）

`EXPLAIN QUERY PLAN SELECT * FROM music_gifts WHERE owner='x' AND expires>1` 预期能命中 `gifts_by_owner`；清理 DELETE 按 `expires` 过滤可命中 `gifts_expiry`。临时库只有极少量行时 SQLite 可能选择全表扫描——索引存在性以 §5.1 为准，计划输出仅作观察记录。

## 6. 范围外事项（由变更内其他任务与运行时检查承担）

`npm test`、`npm run build`、`checks/gift-commerce-browser.cjs` 全流程、平台发布质检、Waffo 测试环境 USD 9.99 一次性商品核对，以及 sandbox 真实签名订单/退款验证，均不在本报告范围。测试商品缺失时，sandbox 真实交易保持明确阻塞，不以模拟结果冒充真实交易。

## 7. 执行记录（由确定性运行时/执行者按 §4 程序回填）

| 字段 | 值 |
| --- | --- |
| 执行时间（UTC） | 待回填 |
| 步骤 1：0001→0011 逐文件应用 | 待回填（预期全部无错完成） |
| 步骤 2/3：表与索引对象 | 待回填（预期 §5.1 的 4 个对象） |
| 步骤 6：music_gifts_left / gift_files_left | 待回填（预期 0 / 0） |
| 步骤 7：sha256(migrations/0011_music_gifts.sql) | 待回填 |
| 阻塞 / 异常 | 待回填（无则填「无」） |

## 附录 A：migrations/0011_music_gifts.sql 原文（基线 ace12b8f4ed4…）

```sql
CREATE TABLE IF NOT EXISTS music_gifts (
  id TEXT PRIMARY KEY,
  owner TEXT NOT NULL,
  product TEXT NOT NULL,
  state TEXT NOT NULL DEFAULT 'pending',
  order_id TEXT UNIQUE,
  token TEXT UNIQUE,
  details TEXT NOT NULL,
  created INTEGER NOT NULL,
  expires INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS gifts_by_owner ON music_gifts(owner, created);
CREATE INDEX IF NOT EXISTS gifts_expiry ON music_gifts(expires);
CREATE TABLE IF NOT EXISTS gift_files (
  gift TEXT NOT NULL REFERENCES music_gifts(id) ON DELETE CASCADE,
  part INTEGER NOT NULL,
  chunk INTEGER NOT NULL,
  bytes TEXT NOT NULL,
  PRIMARY KEY(gift, part, chunk)
);
```

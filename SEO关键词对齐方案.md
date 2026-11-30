# voicetosong SEO 关键词对齐方案

> 版本：v1.0（2026-11-30）
> 状态：词量待实测，方案按"已验证有搜索量的细分词"优先原则设计，实测后微调
> 配套：小工具「音域测试」（微信小程序）已同步完成同名关键词布局

---

## 0. 一句话策略

**不围绕 voicetosong 这个空词做站，围绕 sped up / nightcore / slowed + reverb / vaporwave 四个已验证有搜索量的细分词铺站；小工具与网站用同一套关键词矩阵互相导流。**

---

## 1. 核心判断（来自市场机会报告）

- `voicetosong` 作为搜索词已被 Windows 音频故障排除页占据，词义与任务错位 —— 它是**品牌名**，负责记住和传播，不是 SEO 主词
- `ai song cover generator` 是红海头部词（Musicfy / Jammable / Suno 在位），MVP 阶段不硬碰
- 行为证据显示品类需求真实且大（Musicfy 自称 500 万用户，Jammable 单声音页 37.5 万次使用）
- 法律红线：不做艺人声音翻唱，只用用户自己的声音 / 无版权声音

---

## 2. 关键词矩阵（小工具 + 网站共用）

| 词簇 | 关键词 | 量级判断 | 竞争判断 | 谁承接 |
|---|---|---|---|---|
| 品牌词 | voicetosong | 无价值（词义被占） | — | 全站品牌露出，不做排名指望 |
| 核心词 1 | sped up | 有量（报告+竞品佐证） | 中 | 升调·高亢页 + 网站落点 A |
| 核心词 2 | nightcore | 有量，sped up 的强关联变体 | 中 | 同上，作为同页第二主词 |
| 核心词 3 | slowed / slowed + reverb | 有量 | 中 | 降调·氛围页 + 网站落点 B |
| 核心词 4 | vaporwave | 有量（slowed 的审美近亲） | 低-中 | 同上，作为同页第三主词 |
| 长尾 1 | voice to song / voice to song ai | 待实测 | 未知 | 首页/工具页通用语义覆盖 |
| 长尾 2 | turn my voice into a song / app | 待实测 | 未知 | 首页与博客指南文 |
| 长尾 3 | free / no signup / parody voice cover | 待实测 | 低 | 页标题与 CTA 文案 |
| 弃用词 | hum a song to identify name | 另一任务（识别歌名） | — | 不蹭，避免意图错配 |
| 弃用词 | 任何艺人名 + voice | 法律红线 | — | 永不出现 |

---

## 3. 网站页面规划（名词 → 页面映射）

> 网站由 ShipSite 构建，以下内容是给 ShipSite 的需求输入；小工具侧已按同矩阵完成。

### 3.1 首页（voicetosong.org）
- 主词：voice to song（待实测确认）
- H1：Turn Your Voice into a Song
- 副文案自然覆盖：free, no signup, sped up, slowed + reverb
- 结构：品牌故事一句 + 两个核心工具入口卡片 + 音域测试入口 + 合规说明一句

### 3.2 落点 A（升调工具页）
- 路径建议：`/sped-up-nightcore/` 或 `/tools/sped-up`
- 主词：sped up、nightcore
- H1：Sped Up / Nightcore Maker
- 文案要点：record a cappella → speed up → 高亢 nightcore 质感；free, no signup
- 与小工具「升调·高亢」页同款交互（录清唱→变速→试听→保存）

### 3.3 落点 B（降调工具页）
- 路径建议：`/slowed-reverb/` 或 `/tools/slowed-reverb`
- 主词：slowed、slowed + reverb、vaporwave
- H1：Slowed + Reverb / Vaporwave Maker

### 3.4 音域测试入口（辅助页/卡片）
- 路径建议：`/pitch-test/` 或首页卡片
- 主词：vocal range test / pitch test（待实测）
- 作用：承接"voice to song"类意图中"先了解自己音域"的次级流量

### 3.5 指南/内容页（长尾承接，分批做）
| 标题方向 | 目标词 | 意图 |
|---|---|---|
| How to Make a Nightcore Song from Any Vocal | nightcore tutorial / make nightcore | 信息 |
| What Does Slowed + Reverb Mean? | slowed reverb meaning | 信息 |
| Sped Up vs Nightcore: What's the Difference | sped up vs nightcore | 比较 |
| Free Vocal Range Test: Find Your Belonging Voice Type | vocal range test | 工具 |
| How to Turn Your Voice into a Song (No Signup) | turn my voice into a song no signup | 信息+工具 |

---

## 4. 已完成的对齐（2026-11-30）

小工具侧（微信小程序「音域测试」）已落地：

| 位置 | 关键词 |
|---|---|
| 首页标题 | voicetosong 把清唱变成歌 |
| 升调·高亢页标题 | 升调·高亢 Sped Up Nightcore |
| 降调·氛围页标题 | 降调·氛围 Slowed Reverb Vaporwave |
| 首页品牌区 | voicetosong + slogan「把清唱变成歌」 |
| 分享标题 | 已带 nightcore / slowed + reverb 英文词 |

网站侧：待 ShipSite 按第 3 节页面规划实施。

---

## 5. 词量实测（第一优先，决定最终微调）

当前所有量级判断都标"待实测"。接通词量来源后按下表复测，**测完回填到第 2 节**：

**测量方法（任选其一，约 10 分钟）：**
1. Google Keyword Planner（需 Google Ads 账号，免费）
2. Keywords Everywhere 浏览器插件（付费点数，量最准）
3. Ubersuggest 免费额度（每日限量）

**复测关键词清单（原样复制去查）：**

```
voicetosong
voice to song
voice to song ai
ai song cover generator
turn my voice into a song
ai voice cover generator
sped up
sped up song
nightcore
slowed
slowed reverb
slowed + reverb
vaporwave
vocal range test
turn my voice into a song app
ai song cover generator free no signup
make a song with my voice
record my voice and turn it into a song
voice to song converter
ai parody voice cover
```

**决策规则：**
- 核心词 4 个（sped up / nightcore / slowed / reverb / vaporwave）合计 > 每月数万 → 按现方案执行
- 核心词合计 < 每月数千 → 把主落点转向 `ai voice cover generator` / `voice to song` 组合长尾，页面结构不变、换主词
- `voicetosong` 词量无论结果如何都不投入 SEO 资源，只作品牌露出

---

## 6. 与 ShipSite 的交接清单

把以下内容作为网站内容需求喂给 ShipSite：

1. 第 2 节关键词矩阵（全站统一词库）
2. 第 3 节页面规划（5 个页面/落点，含 H1 与文案要点）
3. 合规声明：只用用户自己的声音与无版权声音，不做艺人声音，页脚放一行说明
4. 性能与结构要求：页面静态可索引、每个落点页有独立 title/description、OG 分享卡片带英文关键词
5. 第 5 节词量实测回填后，再决定是否加码内容页（3.5 节）

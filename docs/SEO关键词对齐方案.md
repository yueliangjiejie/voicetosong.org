# voicetosong SEO 关键词对齐方案（双表面矩阵版）

> 版本：v2.0（2026-11-30）
> 变更：v1 假设「小工具和网站共用一套关键词」，v2 按《产品方案》落地——两个表面是**兄弟产品**，各自用一套词，双向导流
> 状态：词量待实测；网站由 ShipSite 按产品方案第 8 节实施

---

## 0. 一句话策略

**网站押任务词做 AI 成歌主产品（花钱的后端生成），小程序押 sped up / nightcore / slowed / reverb / vaporwave 做零成本钩子（本地处理、免注册），两边用同一品牌 voicetosong 互导流量。**

---

## 1. 两个表面的定位差异（先想清楚的）

| | 网站 voicetosong.org | 小程序「音域测试」 |
|---|---|---|
| 核心功能 | 后端 AI 生成整首带人声的歌（Musicfy API，站长密钥） | 本地变速/混响效果（零服务器成本） |
| 成本结构 | 每次生成消耗站长额度（有成本） | 零成本 |
| 商业模式 | Freemium：匿名 1 首/日 → 登录 30 首/月 → Creator $9.99 → Studio $24.99 | 完全免费，无变现 |
| 获客语言 | 任务词（voice to song / turn my voice into a song / ai song cover generator） | 效果词（sped up / nightcore / slowed reverb / vaporwave） |
| 品牌角色 | 主产品，记住和传播 | 钩子，「先试后买」的试吃装 |
| 注册墙 | 核心任务免注册（匿名可用），登录在额度用尽/下载时出现 | 无注册概念 |

**为什么不矛盾**：搜「sped up song」的人要的是免费的即时效果，小程序零成本接住；搜「turn my voice into a song」的人要的是完整 AI 成歌，网站接住并付费。两拨人在品牌 voicetosong 下汇合。

---

## 2. 关键词矩阵（双表面）

### 2.1 网站词（任务词，主战场）

| 词簇 | 关键词 | 状态 | 承接页面（按产品方案路由） |
|---|---|---|---|
| 主任务词 | voice to song | 待实测 | 首页 "/" H1「Turn your voice into a song」 |
| 主任务词 | turn my voice into a song | 待实测 | /turn-your-voice-into-a-song/ |
| 红海词 | ai song cover generator | 待实测，大概率红海 | /ai-song-cover-generator/（合规角度切入，不对拼） |
| 商用意图 | ai song commercial use rights | 待实测 | /usage-rights/ |
| 声音库 | copyright free ai voices | 待实测 | /voices/ |
| 长尾 | ai song cover generator free no signup | 待实测 | 定价页与首页文案覆盖 |
| 弃用 | voicetosong 字面词 | 词义被 Windows 页占据 | 仅作品牌露出，不投 SEO 资源 |
| 弃用 | 任何艺人名 + voice | 法律红线 | 永不出现 |

### 2.2 小程序词（效果词，钩子）

| 词簇 | 关键词 | 承接位置（已落地） |
|---|---|---|
| 升调 | sped up | 升调·高亢页标题、分享标题、首页入口卡 |
| 升调变体 | nightcore | 同上（升调·高亢 Sped Up Nightcore） |
| 降调 | slowed / slowed + reverb | 降调·氛围页标题、分享标题、首页入口卡 |
| 降调变体 | vaporwave | 同上（降调·氛围 Slowed Reverb Vaporwave） |
| 辅助 | vocal range test / pitch test | 音域测试页（副入口，承接「先了解自己音域」） |
| 品牌词 | voicetosong 把清唱变成歌 | 小程序首页标题（搜一搜品牌露出） |

### 2.3 互不抢词的规则

- 网站页面标题/描述里**不堆** sped up / nightcore / slowed / vaporwave（那是小程序的地盘，避免同一品牌下两站互抢排名）
- 小程序文案里**不承诺**「完整 AI 成歌」，只说「加速/放慢效果」——完整成歌是网站的卖点，话术不串
- 例外：网站 /ai-song-cover-generator/ 页可在对比语境合法提及这些风格词（作为效果类型说明），但不作为该页主词

---

## 3. 双向导流路径（已落地 + 待落地）

### 3.1 小程序 → 网站（已落地）

- 两个效果页（升调·高亢、降调·氛围）起始页提示区小字：「完整 AI 成歌请访问 voicetosong.org」
- 两个效果页结果卡片：「想要完整 AI 成歌？上 voicetosong.org」，点击复制网址 + toast 引导浏览器打开（小程序内跳外链受限，复制是最可靠路径）
- 释放在结果卡片的理由：用户刚听到自己的效果版本，兴趣最高，「完整版」转化意愿最强

### 3.2 网站 → 小程序（待 ShipSite 实施）

挂点与文案（作为网站需求喂给 ShipSite）：

| 挂点 | 场景 | 文案方向 |
|---|---|---|
| 匿名额度用尽 | 「今天的免费歌已用完」状态 | 加一个次级出口：「想马上再玩？小程序搜『音域测试』，免费做 sped up / slowed reverb 效果」 |
| 下载按钮（免费用户） | 点击下载触发升级说明时 | 升级说明尾部加一行：「只想先玩玩效果？微信小程序搜『音域测试』，免注册免费做变速/混响」 |
| 首页页脚 | 常驻 | 一行小字：「免注册轻量工具：微信小程序搜索 音域测试」 |
| 分享页 | 每个成歌分享链接页 | 页脚加「用你的声音免费做 sped up / slowed reverb 效果 → 微信小程序 音域测试」 |

### 3.3 导流转化的诚实边界

- 小程序是**真免费**，导流文案只陈述事实，不暗示网站内容在小程序里也有（避免错配预期）
- 网站→小程序导流只挂在「用户撞到成本墙」或「页脚」场景，不打断核心任务流程

---

## 4. 当前完成状态（2026-11-30）

| 项 | 状态 |
|---|---|
| 小程序首页标题 voicetosong 把清唱变成歌 | ✅ 已上线 |
| 小程序升调页标题 Sped Up Nightcore | ✅ 已上线 |
| 小程序降调页标题 Slowed Reverb Vaporwave | ✅ 已上线 |
| 小程序两个效果页 → 网站导流入口 | ✅ 已上线（复制网址方式） |
| 网站 → 小程序四处挂点 | ⏳ 待 ShipSite 实施（第 3.2 节） |
| 词量实测（任务词 5 词 + 效果词 4 词） | ⏳ 待站长执行 |
| 网站整站（产品方案第 8 节） | ⏳ 待 ShipSite 按产品方案实施 |

---

## 5. 词量实测（决定微调，站长 30 分钟）

**通过线（对齐产品方案 as_1）**：至少 1 个任务词美国月量 ≥1,000。不达标（任务词全 <300/月）→ 网站转社区分发为主，小程序线不变。

**测量方法（任选其一）：**
1. Google Keyword Planner（需 Google Ads 账号，免费）
2. Keywords Everywhere 浏览器插件
3. Ubersuggest 免费额度

**复测关键词清单（原样复制）：**

任务词（网站）：
```
voice to song
turn my voice into a song
ai song cover generator
voice to song ai
ai voice cover generator
vocal range test
ai song commercial use rights
copyright free ai voices
```

效果词（小程序）：
```
sped up
sped up song
nightcore
slowed reverb
slowed + reverb
vaporwave
```

**回填规则**：数字填回第 2.1/2.2 节；若某效果词量极大而任务词平平，小程序钩子权重上调（反之亦然）；网站侧按产品方案执行，不因词量结果改路由结构。

---

## 6. 与 ShipSite 的交接清单（相对 v1 的增量）

在《产品方案》既有交接内容（站点配置、功能契约、验收清单）基础上，追加第 3.2 节的四处小程序导流挂点。要求：

1. 全部为文字链接形态，非弹窗、非横幅广告样式
2. 匿名额度用尽与下载触发两个场景的导流只作为次级出口，主出口仍是升级/登录
3. 文案用简体中文（小程序在微信生态内被搜索），与页面英文语境自然共存
4. 上线后按周看「voicetosong.org 来自微信小程序的访问量」（用聚合统计的引荐来源粗测即可），验证钩子效果

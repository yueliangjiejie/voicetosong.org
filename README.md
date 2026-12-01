# voicetosong.org

「把你的声音变成一首歌」——英语区免费起步的声音变歌网页工具。

## 仓库结构

本仓库为**网站主仓库**（ShipSite 构建，Cloudflare 部署）。微信小程序代码不在本仓库，其权威副本在微信开发者工具的项目目录（`WeappMinitool/wxbaae68e91fe2a5ae`）。

```
/                网站源码（Next.js + Cloudflare Worker，ShipSite 构建维护）
docs/            产品协作文档（市场机会报告、产品方案、设计方案、SEO 关键词对齐、ShipSite 修正附注）
```

## 两个产品的关系

- **网站**（本仓库）：完整 AI 成歌。录/传声音 → 后端 Musicfy API 生成带人声的整首歌 → 免费试听分享，付费下载 MP3。Freemium：匿名 1 首/日 → 登录 30 首/月 → Creator $9.99 → Studio $24.99。
- **微信小程序「音域测试」**：轻量音效工具箱（升调·高亢 / 降调·氛围 / 音域测试及乐器练耳工具）。效果在手机本地处理，零服务器成本，免注册免费。权威副本在微信开发者工具项目目录，独立开发、构建、发布。

两产品共用 voicetosong 品牌，但目前独立运行；现阶段先让海外网站上线并验证使用数据，暂不从网站挂小程序入口。后续再依据数据决定是否及如何互相导流。

- 小程序 → 网站：小程序效果页已有复制网址引导（以小程序项目中的当前版本为准）

## 开发与发布

- **网站**：GitHub Actions 中的 ShipSite 检查工作流负责构建与质量检查，不负责部署。上线由 ShipSite 的发布流程执行；本地 `npm run deploy` 目标为 Wrangler `production` 环境。
- **生产密钥**：Cloudflare Worker production 环境须配置 `MUSICFY_API_KEY`、`GEMINI_API_KEY` 与至少 32 字符的 `DOWNLOAD_SIGNING_KEY`。缺少音频审核密钥时不接受新生成；缺少下载签名密钥时停用 MP3 下载。密钥只放 Worker secret，不提交仓库。
- **音频审核**：生成的伴奏及最终歌曲会把实际 MP3 送至 Gemini 音频理解接口。每次判定及音频 SHA-256 记录在 D1 `audio_moderation`，关联 `jobs.id`；只有 `allow` 才开放音频。服务错误、无法判断或缺少密钥均保持不可播放。部署前须应用 `migrations/0003_audio_moderation.sql`；旧歌曲默认锁定，需用真实音频重新审核后才可开放。
- **小程序**：微信开发者工具维护，开发者工具内上传发布；改动后如需归档，单独在小程序项目目录建 git 仓库。

## 合规边界

- 只用访客本人或已授权的声音；不做艺人/名人声音克隆翻唱
- AI 生成内容带「AI-generated」标签
- 商用授权规则见站内 /usage-rights/ 页

# Site memory

<!-- site-memory/1 -->

What this site's agents (the engineer, its repairs, the designer and the maker) decided and learned, so a mistake fixed once stays fixed.
Every build, repair and design run reads it first. It is your file: edit, add or delete any line, and add sections of your own.
One line per entry: `- date · what — why: reason (from where)`.
An owner decision that relays your words reads `- date · intent — owner's words: "…" — examples, not rules: … — why: …`: your words kept verbatim, the intent in one sentence, and what you named only as an example.

## Owner decisions
_(none yet)_

## Never do
- 2026-11-30 · Never write pricing or terms facts the contract does not sell: Creator uploads are 3 minutes (8 is Studio's), the free song is complete and unwatermarked with a share link per song, and commercial use needs Creator or St — why: run_59334cb8-794 QA found /pricing/ selling Creator an 8-minute upload, an invented "Watermark on the preview" row and "Three share links per song", and /terms/ granting unlimited commercial use to free visitors — three pages contradicting one contract. (from run_59334cb8-794-infra-qa)
- 2026-11-30 · Never rename the tool's start button away from data-tool-primary: checks/verify-live.mjs (the site's real-path script, rewritten each run and not ours to edit) drives [data-tool-primary]. Keep other hooks alongside it, n — why: run_59334cb8-794 QA: the button emitted only data-jtbd-action="generate-song", so the real-path check always reported the start button below the first screen and aborted. (from run_59334cb8-794-infra-qa)

## Product decisions
- 2026-11-30 · Maker chose build: On a rebuilt preview: (1) the home tool's voice input is a single native <input type="file" name="take" data-tool-input="take" accept="audio/*…"> whose accepted — why: The blocking findings are all in the built pages, not in the plan or the look: the approved tool spec (tool-specs.json) already names the file input `take` with `files.take`, the platform requires the example markers, the pricing contract a (from run_59334cb8-794-infra-qa)
- 2026-11-30 · /voices/ must render the site's own voice catalogue (my voice, cartoon, monster, parody crooner) with source, licence class and one-line licence note from the PRD, even while MUSICFY_API_KEY is unadded; only the external — why: QA found the page promising per-voice source/licence rows and rendering none; those four voices are in tool-specs.json, so listing them is not faking the engine — memory m3q4c3 only forbids faking the external library. (from run_59334cb8-794-infra-qa)
- 2026-11-30 · 首页工具的时刻由 <html data-state> 驱动，六个值固定为 arrival / recording / working / result / playing / quota；结果、进度、额度三种活区都是卡内 #1B463B 面板，播放态是蜜金实心暂停 + 2px 薄荷播放头。 — why: 设计文档 §3、§8 与 design_system.variant_defaults 都按这套状态与明度台阶写好了；build 若换状态名或改回描边分隔，视觉与文档立刻不一致，质检的「操作控件后每个状态都看得见」「播放键能播放也能暂停」两条也会一起失守。 (from run_dfa3b2e6-79e)
- 2026-11-30 · 站点→小程序的四处导流挂点（额度用尽、下载触发、页脚、分享页）落地为真实的「添加到手机主屏」回路，不是微信小程序深链：工作区没有真实小程序与可解析地址，指向不存在的路径会成死链被质检拦。 — why: 站长要求把 SEO 方案 3.2 节四处挂点接入页面；文案与槽位已按四处固定，等真有独立地址时只换链接目标不改设计。 (from run_dfa3b2e6-79e)
- 2026-11-28 · site_chrome_contract: SiteHeader is called as <SiteHeader config={siteConfig} currentPath?/> — config is required (brandLogo paints <img className="brand-logo"> when set) and aria-current comes from usePathname() inside  — why: The build check's chrome contract names these every round if broken; FrozenCopy and NativeToolHome compile against the optional currentPath signature. (from run_509b1a0e-b37)

## Open issues
- 2026-11-28 · 首版部署被卡：Cloudflare 账号未开通 R2（对象存储），部署工具需要桶 voicetosong-audio-preview，而开通 R2 只能主人在 dash.cloudflare.com 接受条款，API 代做不了。 — why: 主人在 Cloudflare 控制台开通 R2（免费）后重试部署；成功后继续 configure_baseline / bind_route 把 voicetosong.org 绑到正式站。 (from dijiang:turn_1c3db23ae6e640bcad43)
- 2026-11-28 · MUSICFY_API_KEY is not added by the owner yet: GET /api/generate/voices honestly answers {"voices":[]} and POST /api/generate answers 503 api_key_missing by design. Do not fake library voices or stub the engine — the pag — why: Tool-smoke once failed on a 404 for the voices route; the empty-list state is the intended free-first state, not a defect. (from run_509b1a0e-b37)
- 2026-11-28 · R2 is not enabled on the owner's Cloudflare account (wrangler error 10042, dashboard-only consent). wrangler.toml declares voicetosong-audio-preview and voicetosong-audio-production (the tool's generated-audio store, env — why: Deploy of the passing build to the preview Worker fails at binding validation; the tool's core audio streaming uses env.AUDIO so the binding cannot be dropped instead. (from run_509b1a0e-b37)

## Lessons
- 2026-11-30 · 设计阶段的 render_draft 会整轮被 site_browser_busy:no_free_browser 挡住（本阶段连续 6 次、跨两轮失败）；此时用 self_check_draft 读草稿源码里的 render blocker，不要反复重试耗轮次。 — why: 渲染走站长 Cloudflare 账号的浏览器池，池满时不是稿件问题；self_check_draft 不花 render 也能报出 hover/focus/disabled、溢出、空图等会被打回的项。 (from run_dfa3b2e6-79e)
- 2026-11-28 · Naive dollar-amount greps on built HTML hit Next flight-payload chunk ids ("$2", "$17", "$18"); strip tags AND scripts (visible text) before auditing prices on a page. — why: dist/pricing/index.html showed non-contract $-amounts that are module references inside inline flight scripts, not page text. (from run_509b1a0e-b37)
- 2026-11-28 · The pricing contract check reads the rendered /pricing/ text for exact contract phrases: price and billing period must be adjacent in one text run ("$24.99/month", "$9.99/month" via planThen, "$96/year (billed yearly)",  — why: pricing_off_contract failed twice while $24.99 existed in the HTML: first because PricingPlans rendered "/mo" and "$8/mo" derived prices, then confirmed fixed by raw-HTML adjacency greps. (from run_509b1a0e-b37)
- 2026-11-28 · js_admission refuses raw-HTML injection in authored code: no dangerouslySetInnerHTML anywhere (even a legacy inline <style> fallback). The recipe stylesheet is linked from /__shipsite/static/recipe.<hash>.css via stylesh — why: Build check flagged dangerous_html in app/s/page.tsx:29 (and the same pattern in the shell files); the platform note says the pinned shell owns the only sanctioned raw-HTML injection (JSON-LD, rendered as JSX children in PageRenderer). (from run_509b1a0e-b37)
- 2026-11-28 · edit_file silently no-ops (reports ok, file unchanged) when new_text contains a literal `$${` sequence; verify such edits with grep and fall back to sed. — why: Hit twice on this site (PricingPlans price render, ui-strings planThen) — the "$24.99 never appeared" pricing_off_contract finding traced to it. (from run_509b1a0e-b37)

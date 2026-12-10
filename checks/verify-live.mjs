// The site's own functional gate: what a visitor does on the deployed site.
// Runs on the built preview (SHIPSITE_URL) in Chromium and WebKit.
//
// The song engine is the self-hosted ACE-Step 1.5 bridge (configured on the Worker
// with the bridge URL and token): until it is configured the tool answers 503
// api_key_missing. This script drives the real path either way and reports which
// one it met; it never pretends a song came back when none did.

import { chromium, webkit } from "playwright";
import path from "node:path";
import fs from "node:fs";

const BASE = process.env.SHIPSITE_URL;
const BROWSER = process.env.SHIPSITE_BROWSER || "chromium";
const MAX_WAIT_MS = 8 * 60 * 1000;
const QUIET_MS = 2 * 60 * 1000;

if (!BASE) {
  console.log("VERIFY_LIVE {\"ok\":false,\"detail\":\"SHIPSITE_URL is not set\"}");
  process.exit(1);
}

function loadManifest() {
  const raw = process.env.SHIPSITE_FIXTURES;
  if (!raw) return null;
  try {
    const parsed = raw.trim().startsWith("{") ? JSON.parse(raw) : JSON.parse(fs.readFileSync(raw, "utf8"));
    return parsed;
  } catch {
    return null;
  }
}
const MANIFEST = loadManifest();

function fixtureFor(kind) {
  if (!MANIFEST) return null;
  const a = (MANIFEST.assignments || []).find((x) => x.tool === kind);
  if (!a) return null;
  const f = (MANIFEST.fixtures || {})[a.fixture];
  if (!f) return null;
  const dir = MANIFEST.dir || "";
  const p = path.isAbsolute(f.file) ? f.file : path.resolve(process.cwd(), dir, f.file);
  return { ...f, path: p };
}

const results = {
  controls: [],
  downloads: [],
  share: null,
  overflow: [],
  consoleErrors: [],
  failedRequests: [],
  realInput: [],
};

const IGNORE_CONSOLE = [/\[Report Only\]/i, /report-only mode/i, /Content Security Policy/i];
const dead = [];

function watch(page, label) {
  page.on("console", (msg) => {
    if (msg.type() !== "error") return;
    const t = msg.text();
    if (IGNORE_CONSOLE.some((re) => re.test(t))) return;
    dead.push(`${label}: console: ${t.slice(0, 200)}`);
  });
  page.on("pageerror", (err) => {
    dead.push(`${label}: pageerror: ${String(err && err.message ? err.message : err).slice(0, 200)}`);
  });
  page.on("requestfailed", (req) => {
    if (!req.url().startsWith(BASE)) return;
    dead.push(`${label}: requestfailed ${req.url()} ${req.failure()?.errorText || ""}`);
  });
  page.on("response", (res) => {
    if (!res.url().startsWith(BASE)) return;
    if (res.status() >= 400 && !res.url().includes("/api/generate")) {
      dead.push(`${label}: ${res.status()} ${res.url()}`);
    }
  });
}

async function session(kind) {
  if (kind === "webkit") return await webkit.launch();
  return await chromium.launch();
}

async function overflowAt(page, label, width) {
  await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
  await page.waitForTimeout(300);
  const sw = await page.evaluate(() => document.documentElement.scrollWidth);
  if (sw > width + 1) {
    results.overflow.push({ page: label, width, scrollWidth: sw });
    dead.push(`${label}@${width}: horizontal overflow ${sw}px`);
  }
}

const PAGES = ["/", "/pricing/", "/contact/", "/privacy/", "/terms/", "/refund-policy/", "/share/demo/"];

async function checkStaticPages(browser) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  for (const route of PAGES) {
    const page = await ctx.newPage();
    watch(page, route);
    const res = await page.goto(BASE + route, { waitUntil: "domcontentloaded" });
    if (!res || res.status() >= 400) dead.push(`${route}: answered ${res ? res.status() : "nothing"}`);
    await page.waitForTimeout(600);
    const info = await page.evaluate(() => ({
      h1: (document.querySelector("h1")?.textContent || "").trim().slice(0, 80),
      text: (document.body.innerText || "").trim().length,
      header: !!document.querySelector(".site-header, header"),
      footer: !!document.querySelector(".site-footer, footer"),
      main: !!document.querySelector("main"),
    }));
    if (!info.h1) dead.push(`${route}: no h1`);
    if (!info.main) dead.push(`${route}: no main`);
    if (!info.header || !info.footer) dead.push(`${route}: missing header or footer`);
    if (info.text < 120) dead.push(`${route}: almost no text (${info.text} chars)`);
    await overflowAt(page, route, 1440);
    await overflowAt(page, route, 390);
    await page.close();
  }
  await ctx.close();
}

async function checkContactForm(browser) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  watch(page, "/contact/");
  await page.goto(BASE + "/contact/", { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(500);
  const form = await page.$("form[data-shipsite-contact]");
  if (!form) {
    dead.push("/contact/: no data-shipsite-contact form");
  } else {
    await page.fill('form[data-shipsite-contact] input[type="email"]', "verify@example.com");
    await page.fill('form[data-shipsite-contact] textarea[name="message"]', "Verify-live check: does this message reach the site?");
    await page.click('form[data-shipsite-contact] button[type="submit"], form[data-shipsite-contact] button:not([type])');
    await page.waitForFunction(
      () => {
        const p = document.querySelector("[data-shipsite-status]");
        return p && (p.textContent || "").trim().length > 0;
      },
      { timeout: 20000 },
    ).catch(() => {});
    const status = await page.evaluate(() => (document.querySelector("[data-shipsite-status]")?.textContent || "").trim());
    const ok = status.length > 0 && !/could not|failed|try again|sorry/i.test(status);
    results.controls.push({ name: "contact form", ok, detail: status.slice(0, 80) });
    if (!ok) dead.push(`/contact/: status line said "${status.slice(0, 120)}"`);
  }
  await ctx.close();
}

async function checkPricing(browser) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  watch(page, "/pricing/");
  await page.goto(BASE + "/pricing/", { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(500);
  // Sales are paused on this site: nothing may carry a checkout control, and
  // every paid tier says plainly that it opens later.
  const commerce = await page.evaluate(() => ({
    checkouts: document.querySelectorAll("[data-shipsite-checkout]").length,
    soon: document.querySelectorAll(".tier-cta--soon").length,
    tiers: document.querySelectorAll(".tier").length,
  }));
  const ok = commerce.checkouts === 0 && commerce.soon > 0 && commerce.tiers >= 3;
  results.controls.push({
    name: "paused sales state",
    ok,
    detail: `${commerce.tiers} tiers, ${commerce.soon} coming-soon, ${commerce.checkouts} checkout controls`,
  });
  if (!ok) dead.push(`/pricing/: paused-sales state ${JSON.stringify(commerce)}`);

  // The billing toggle: yearly view swaps each card's price block in place.
  const toggle = await page.$(".billing-toggle label");
  if (toggle) {
    const figure = () =>
      page.evaluate(() => {
        const card = document.querySelector(".tier--popular") || document.querySelectorAll(".tier")[1];
        const shown = [...(card?.querySelectorAll(".tier-figure") || [])].find(
          (el) => el.getBoundingClientRect().height > 0,
        );
        return (shown?.textContent || "").trim();
      });
    const before = await figure();
    await page.click(".billing-toggle label[for='billing-annual']");
    await page.waitForTimeout(300);
    const after = await figure();
    const ok2 = before.length > 0 && after.length > 0 && before !== after;
    results.controls.push({ name: "billing toggle", ok: ok2, detail: `${before} -> ${after}` });
    if (!ok2) dead.push(`/pricing/: billing toggle did not change the figure (${before} -> ${after})`);
  }
  await ctx.close();
}

async function checkSharePage(browser) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  watch(page, "/share/");
  await page.goto(BASE + "/share/demo/", { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(500);
  const info = await page.evaluate(() => ({
    robots: document.querySelector('meta[name="robots"]')?.getAttribute("content") || "",
    player: !!document.querySelector("#listening, .share-player, audio, [data-share-player]"),
    homeLink: !!document.querySelector('a[href="/"]'),
  }));
  const ok = info.player && info.homeLink;
  results.share = { ok };
  if (!ok) dead.push(`/share/demo/: player ${info.player} home link ${info.homeLink}`);
  if (!/noindex/i.test(info.robots)) dead.push(`/share/demo/: not noindex (${info.robots || "none"})`);
  await ctx.close();
}

async function driveTool(page, fixture, label) {
  const fileInput = await page.$('input[type="file"]');
  if (!fileInput) {
    dead.push(`${label}: no file input`);
    return { finished: false, state: "no-input" };
  }
  if (fixture) await fileInput.setInputFiles(fixture.path);

  // The visitor's own choices: a style and (optionally) a library voice.
  const styleSel = await page.$('[data-tool-input="style"]');
  if (styleSel) {
    const values = await page.evaluate(
      (el) => [...el.options].map((o) => o.value).filter(Boolean),
      styleSel,
    );
    if (values.length) await styleSel.selectOption(values[values.length > 1 ? 1 : 0]);
  }
  const voiceSel = await page.$('[data-tool-input="voice"]');
  let voiceOptions = [];
  if (voiceSel) {
    voiceOptions = await page.evaluate((el) => [...el.options].map((o) => o.textContent.trim()), voiceSel);
  }

  const primary = await page.$("[data-tool-primary]");
  if (!primary) {
    dead.push(`${label}: no [data-tool-primary]`);
    return { finished: false, state: "no-primary" };
  }
  const primaryLabel = (await primary.textContent())?.trim() || "";
  const notReady = await primary.getAttribute("aria-disabled");

  const started = Date.now();
  await primary.click({ force: true });

  let state = "";
  let blocker = "";
  let lastChange = Date.now();
  let lastSeen = "";
  while (Date.now() - started < MAX_WAIT_MS) {
    const snap = await page.evaluate(() => ({
      state: document.documentElement.getAttribute("data-state") || document.querySelector("[data-state]")?.getAttribute("data-state") || "",
      blocker: document.querySelector("[data-tool-blocker]")?.getAttribute("data-tool-blocker") || "",
      body: (document.body.innerText || "").slice(0, 4000),
    }));
    state = snap.state;
    blocker = snap.blocker;
    if (snap.body !== lastSeen) {
      lastSeen = snap.body;
      lastChange = Date.now();
    }
    if (state === "result" || state === "playing") break;
    if (state === "error" || blocker) break;
    if (Date.now() - lastChange > QUIET_MS) break;
    await page.waitForTimeout(1000);
  }
  const seconds = Math.round((Date.now() - started) / 1000);

  const out = { finished: state === "result" || state === "playing", state, blocker, seconds, primaryLabel, notReady, voiceOptions };

  const audio = await page.$("audio");
  if (audio) {
    const playBtn = await page.$('[data-tool-play], .play-btn, button[aria-label*="Play" i], button[aria-label*="Pause" i]');
    if (playBtn) {
      await playBtn.click();
      await page.waitForTimeout(700);
      const played = await page.evaluate(() => {
        const a = document.querySelector("audio");
        return a ? { paused: a.paused, t: a.currentTime } : null;
      });
      await playBtn.click();
      await page.waitForTimeout(300);
      const paused = await page.evaluate(() => {
        const a = document.querySelector("audio");
        return a ? { paused: a.paused, t: a.currentTime } : null;
      });
      const ok = !!played && !played.paused && !!paused && paused.paused;
      results.controls.push({ name: "play/pause", ok, detail: JSON.stringify({ played, paused }) });
      if (!ok) dead.push(`${label}: play/pause did not toggle ${JSON.stringify({ played, paused })}`);
      // Seek while playing.
      const seek = await page.$('input[type="range"]');
      if (seek) {
        await playBtn.click();
        await seek.evaluate((el) => {
          el.value = String(Number(el.max) * 0.5);
          el.dispatchEvent(new Event("input", { bubbles: true }));
          el.dispatchEvent(new Event("change", { bubbles: true }));
        });
        await page.waitForTimeout(800);
        const moved = await page.evaluate(() => document.querySelector("audio")?.currentTime || 0);
        const okSeek = moved > 0.3;
        results.controls.push({ name: "seek", ok: okSeek, detail: `currentTime ${moved.toFixed(2)}` });
        if (!okSeek) dead.push(`${label}: seek did not move playback (${moved})`);
        await playBtn.click();
      }
      const dl = await page.$("a[download], a[href*='/audio']");
      if (dl) {
        const [download] = await Promise.all([
          page.waitForEvent("download", { timeout: 30000 }).catch(() => null),
          dl.click().catch(() => {}),
        ]);
        if (download) {
          const file = await download.path();
          const buf = file ? fs.readFileSync(file) : Buffer.alloc(0);
          const head = buf.subarray(0, 12).toString("latin1");
          const okType = head.startsWith("RIFF") || head.startsWith("ID3") || buf.subarray(0, 2).toString("hex") === "fffb";
          const okDl = okType && buf.length > 5000;
          results.downloads.push({ name: "song", ok: okDl, type: head.slice(0, 4), bytes: buf.length });
          if (!okDl) dead.push(`${label}: download ${head.slice(0, 4)} ${buf.length} bytes`);
        } else {
          results.downloads.push({ name: "song", ok: false, type: "", bytes: 0 });
          dead.push(`${label}: download did not start`);
        }
      }
    } else {
      results.controls.push({ name: "play/pause", ok: false, detail: "no play control beside the audio" });
      dead.push(`${label}: audio without a play control`);
    }
  }
  return out;
}

async function toolFlow(browser) {
  const fixture = fixtureFor("voice-to-song");
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  watch(page, "/");
  await page.goto(BASE + "/", { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(800);

  const firstScreen = await page.evaluate(() => {
    const pick = (sel) => document.querySelector(sel)?.getBoundingClientRect();
    const inView = (r) => !!r && r.top >= -1 && r.bottom <= window.innerHeight + 1;
    return {
      input: inView(pick('input[type="file"]')),
      start: inView(pick("[data-tool-primary]")),
    };
  });
  results.controls.push({
    name: "first screen",
    ok: firstScreen.start,
    detail: `file input ${firstScreen.input}, start ${firstScreen.start}`,
  });
  if (!firstScreen.start) dead.push("/: the start button is below the first screen at 1440");

  // Library voices must carry their licence, and My voice must be the default.
  const voiceInfo = await page.evaluate(() => {
    const sel = document.querySelector('[data-tool-input="voice"]');
    if (!sel) return null;
    return { value: sel.value, options: [...sel.options].map((o) => o.textContent.trim()) };
  });
  const libOk = !!voiceInfo && voiceInfo.options.length > 1 && voiceInfo.options.every((o) => o.length > 3);
  results.controls.push({
    name: "voice library",
    ok: libOk,
    detail: voiceInfo ? `${voiceInfo.options.length} voices, default ${voiceInfo.value}` : "no selector",
  });
  if (!libOk) dead.push("/: voice library selector missing or empty");

  const run = await driveTool(page, fixture, "/");
  const engineConnected = run.finished;
  results.realInput.push({
    tool: "voice-to-song",
    fixtures: fixture ? [fixture.file] : [],
    ok: engineConnected,
    finished: run.finished,
    seconds: run.seconds,
    detail: engineConnected
      ? `song in ${run.seconds}s`
      : `engine not connected: ${run.blocker || run.state} after ${run.seconds}s`,
  });
  if (!engineConnected) {
    dead.push(`/: the tool produced no song (state "${run.state}"${run.blocker ? `, blocker ${run.blocker}` : ""})`);
  }

  await overflowAt(page, "/", 1440);
  await overflowAt(page, "/", 390);
  await ctx.close();
  return run;
}

async function phoneFlow(browser) {
  const fixture = fixtureFor("voice-to-song");
  const ctx = await browser.newContext({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
    userAgent:
      "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1",
  });
  await ctx.addInitScript(() => {
    // Most phones have no WebGPU.
    try {
      delete Navigator.prototype.gpu;
    } catch {}
  });
  const page = await ctx.newPage();
  watch(page, "/@390");
  await page.goto(BASE + "/", { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(800);
  const firstScreen = await page.evaluate(() => {
    const start = document.querySelector("[data-tool-primary]")?.getBoundingClientRect();
    return { start: !!start && start.top >= 0 && start.bottom <= window.innerHeight };
  });
  results.controls.push({ name: "phone first screen", ok: firstScreen.start, detail: `start visible ${firstScreen.start}` });
  if (!firstScreen.start) dead.push("/@390: the start button is not on the first screen");
  const run = await driveTool(page, fixture, "/@390");
  if (!run.finished) {
    results.realInput.push({
      tool: "voice-to-song@390",
      fixtures: fixture ? [fixture.file] : [],
      ok: false,
      finished: false,
      seconds: run.seconds,
      detail: `engine not connected: ${run.blocker || run.state}`,
    });
  }
  await overflowAt(page, "/", 390);
  await ctx.close();
}

function emit() {
  const ok =
    dead.length === 0 &&
    results.overflow.length === 0 &&
    results.controls.every((c) => c.ok) &&
    results.downloads.every((d) => d.ok) &&
    (results.share === null || results.share.ok) &&
    results.realInput.every((r) => r.ok);
  results.consoleErrors = dead.slice(0, 20);
  console.log("VERIFY_LIVE " + JSON.stringify({ ok, ...results }));
  process.exit(ok ? 0 : 1);
}

(async () => {
  const browser = await session(BROWSER);
  try {
    await checkStaticPages(browser);
    await checkContactForm(browser);
    await checkPricing(browser);
    await checkSharePage(browser);
    await toolFlow(browser);
    if (BROWSER === "chromium") await phoneFlow(browser);
  } catch (err) {
    dead.push(`script: ${String(err && err.stack ? err.stack.split("\n")[0] : err)}`);
  } finally {
    await browser.close();
  }
  emit();
})();

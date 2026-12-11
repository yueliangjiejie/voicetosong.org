// Real-file acceptance for the five audio effect tools: upload -> preview -> export -> verify file.
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path'), { execFileSync } = require('child_process');
const base = 'http://localhost:4199';
const dir = __dirname + '/fix'; const out = __dirname + '/out'; fs.mkdirSync(out, { recursive: true });
const tools = [
  ['change-audio-speed', 'speed', 'song.mp3'], ['change-audio-pitch', 'pitch', 'song.m4a'], ['nightcore', 'nightcore', 'song-v.ogg'],
  ['slowed-reverb', 'slowed', 'voice-22050.mp3'], ['sped-up', 'sped-up', 'song.ogg'],
];
const viewports = { desktop: { width: 1440, height: 900 }, mobile: { width: 390, height: 844 } };
const results = [];
const log = (...a) => console.log(...a);
function probe(file) {
  const j = JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'stream=codec_name,sample_rate,channels:format=duration', '-of', 'json', file]).toString());
  return { codec: j.streams[0].codec_name, rate: +j.streams[0].sample_rate, ch: j.streams[0].channels, dur: +j.format.duration };
}
function loudness(file) {
  try { const s = execFileSync('ffmpeg', ['-v', 'info', '-i', file, '-af', 'volumedetect', '-f', 'null', '-']).toString(); const m = /max_volume: ([-\d.]+) dB/.exec(s); return m ? +m[1] : NaN; } catch (e) { return NaN; }
}
(async () => {
  const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
  for (const [vpName, vp] of Object.entries(viewports)) for (const [route, id, file] of tools) {
    const r = { tool: route, vp: vpName, file, steps: {} }; results.push(r);
    const ctx = await browser.newContext({ viewport: vp, acceptDownloads: true });
    const page = await ctx.newPage(); const errors = [];
    page.on('pageerror', e => errors.push('pageerror ' + e.message)); page.on('console', m => m.type() === 'error' && errors.push('console ' + m.text() + ' ' + (m.location()?.url||''))); page.on('response', r => r.status() >= 400 && errors.push(r.status() + ' ' + r.url()));
    const step = async (name, fn) => { const t = Date.now(); try { r.steps[name] = { ok: true, ms: Date.now() - t, note: await fn() }; } catch (e) { r.steps[name] = { ok: false, ms: Date.now() - t, note: String(e.message).split('\n')[0] }; } return r.steps[name].ok; };
    await step('open', async () => { await page.goto(`${base}/${route}/`, { waitUntil: 'load' }); await page.waitForSelector('#effects-file', { state: 'attached', timeout: 15000 }); return 'h1=' + await page.locator('h1').first().innerText(); });
    await step('upload', async () => {
      await page.locator('#effects-file').setInputFiles(path.join(dir, file));
      await page.waitForFunction(() => { const b = document.querySelector('.effects-render'); return b && !b.disabled; }, null, { timeout: 30000 });
      const name = await page.locator('.effects-file-name').innerText(); const err = await page.locator('.effects-error').count();
      if (err) throw Error(await page.locator('.effects-error').innerText());
      return name.replace(/\n/g, ' | ');
    });
    // tap target check on mobile: file button + render button reachable by a real tap
    await step('tappable', async () => {
      const bad = [];
      for (const sel of ['.effects-file-button', '.effects-render', '#effects-rate, #effects-pitch']) {
        const el = page.locator(sel).first(); await el.scrollIntoViewIfNeeded(); await page.waitForTimeout(150); const box = await el.boundingBox(); if (!box) { bad.push(sel + ' no box'); continue; }
        if (!/effects-rate|effects-pitch/.test(sel) && (box.height < 44 || box.width < 44)) bad.push(`${sel} ${Math.round(box.width)}x${Math.round(box.height)}`); r.sizes = r.sizes || {}; r.sizes[sel] = `${Math.round(box.width)}x${Math.round(box.height)}`;
        const hit = await page.evaluate(([x, y]) => { const e = document.elementFromPoint(x, y); return e ? e.tagName + '.' + e.className : 'none'; }, [box.x + box.width / 2, box.y + box.height / 2]);
        if (/none/.test(hit)) bad.push(sel + ' covered');
      }
      await page.screenshot({ path: `${out}/${id}-${vpName}-loaded.png` });
      if (bad.length) throw Error(bad.join('; ')); return 'ok';
    });
    await step('preview', async () => {
      const live = await page.locator('.speed-preview .speed-play').count();
      await page.evaluate(() => { window.__peak = 0; const AC = window.AudioContext; const orig = AC.prototype.createMediaElementSource; });
      let how;
      if (live) {
        // SpeedLivePreview: hook the AudioContext destination to measure output
        await page.addInitTag === undefined;
        how = await page.evaluate(async () => {
          // Tap into the running context by monkeypatching AudioNode.prototype.connect for destination
          let ctx; const d = Object.getOwnPropertyDescriptor(AudioContext.prototype, 'destination');
          const sp = await page0();
          async function page0() {}
          return null;
        }).catch(() => null);
        await page.locator('.speed-preview .speed-play').click();
        await page.waitForFunction(() => { const b = document.querySelector('.speed-preview .speed-play'); return b && /Pause/.test(b.textContent); }, null, { timeout: 30000 });
        await page.waitForTimeout(1500);
        const state = await page.evaluate(() => ({ btn: document.querySelector('.speed-preview .speed-play').textContent, pos: document.querySelector('#speed-seek')?.value, err: document.querySelector('.speed-preview .effects-error')?.textContent }));
        if (state.err) throw Error(state.err);
        if (!(+state.pos > 0.2)) throw Error('position did not advance ' + JSON.stringify(state));
        how = 'live engine pos=' + (+state.pos).toFixed(2);
      } else {
        const a = page.locator('.effects-live-preview audio'); await a.scrollIntoViewIfNeeded();
        await page.evaluate(() => { const a = document.querySelector('.effects-live-preview audio'); a.muted = false; return a.play().catch(e => window.__perr = e.message); });
        await page.waitForTimeout(1800);
        const s = await page.evaluate(() => { const a = document.querySelector('.effects-live-preview audio'); return { t: a.currentTime, rate: a.playbackRate, pp: a.preservesPitch, paused: a.paused, rs: a.readyState, err: a.error?.code, perr: window.__perr, ctx: document.querySelector('#effects-rate').value }; });
        if (s.err || s.perr || s.paused || s.t < 0.5) throw Error('preview silent ' + JSON.stringify(s));
        if (Math.abs(s.rate - +s.ctx) > 0.001) throw Error('playbackRate ' + s.rate + ' != slider ' + s.ctx);
        if (s.pp) throw Error('preservesPitch true: pitch would not follow speed');
        how = `<audio> t=${s.t.toFixed(2)} rate=${s.rate} preservesPitch=${s.pp}`;
      }
      return how;
    });
    await step('export', async () => {
      if (!(await page.locator('#audio-format').isVisible())) await page.locator('.audio-export-options > summary').first().click(); await page.locator('#audio-format').selectOption('mp3-320'); await page.locator('.effects-render').click();
      await page.waitForFunction(() => { const a = document.querySelector('.effects-result audio'); return a && a.readyState >= 1; }, null, { timeout: 90000 }).catch(async () => { throw Error('no result; status=' + await page.locator('.effects-result').innerText().catch(() => '?') + ' error=' + await page.locator('.effects-error').allInnerTexts()); });
      const label = await page.locator('.effects-render').innerText();
      await page.screenshot({ path: `${out}/${id}-${vpName}-result.png` });
      return 'button=' + label;
    });
    const dl = `${out}/${id}-${vpName}.mp3`;
    await step('download', async () => {
      const [d] = await Promise.all([page.waitForEvent('download', { timeout: 20000 }), page.locator('.effects-result-actions a').click()]);
      await d.saveAs(dl); return 'name=' + d.suggestedFilename();
    });
    await step('export-file', async () => {
      const p = probe(dl); const l = loudness(dl); const src = probe(path.join(dir, file));
      r.export = { ...p, maxDb: l, srcDur: src.dur };
      if (l < -40) throw Error('export silent ' + l);
      if (p.codec !== 'mp3' || p.ch !== 2) throw Error(JSON.stringify(p));
      return `${p.codec} ${p.rate}Hz ${p.ch}ch dur=${p.dur} max=${l}dB`;
    });
    await step('result-plays', async () => {
      const s = await page.evaluate(async () => { const a = document.querySelector('.effects-result audio'); await a.play(); await new Promise(r => setTimeout(r, 1200)); return { t: a.currentTime, paused: a.paused, d: a.duration, err: a.error?.code }; });
      if (s.err || s.paused || s.t < 0.3) throw Error(JSON.stringify(s)); return `t=${s.t.toFixed(2)} duration=${(+s.d).toFixed(2)}`;
    });
    // error path: a non-audio file renamed to .mp3 must give a reason + retry
    await step('error-path', async () => {
      const junk = `${out}/junk-${id}-${vpName}.mp3`; fs.writeFileSync(junk, 'this is not audio at all, just text pretending to be a song file');
      await page.locator('#effects-file').setInputFiles(junk);
      await page.waitForSelector('.effects-error', { timeout: 20000 }).catch(() => { throw Error('no error shown for unreadable file'); });
      const txt = await page.locator('.effects-error').innerText(); const retry = await page.getByRole('button', { name: /try again/i }).count();
      await page.locator('.effects-error').scrollIntoViewIfNeeded(); await page.screenshot({ path: `${out}/${id}-${vpName}-error.png` });
      r.errorText = txt;
      if (retry < 1) throw Error(`no Try again button; text="${txt}"`);
      return `text="${txt}" retry=${retry}`;
    });
    r.errors = errors.filter(e => !/favicon|adsbygoogle|googlesyndication|ERR_BLOCKED/.test(e));
    await ctx.close();
  }
  await browser.close();
  fs.writeFileSync(out + '/results.json', JSON.stringify(results, null, 1));
  for (const r of results) { log(`\n${r.tool} @${r.vp} (${r.file})`); for (const [k, v] of Object.entries(r.steps)) log(`  ${v.ok ? 'PASS' : 'FAIL'} ${k} ${v.ms}ms ${v.note ?? ''}`); if (r.errors?.length) log('  js errors:', r.errors.slice(0, 3)); }
})().catch(e => { console.error(e); process.exit(1); });

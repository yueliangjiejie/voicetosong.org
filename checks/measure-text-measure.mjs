// MEASURE script: layout questions the eye answers badly.
// 1) At 320 phone width: does the page (and its open phone menu) stay inside the viewport?
// 2) Does any reading paragraph or list item render past ~90 characters a line,
//    at 1440 desktop and 320 phone?
// Prints MEASURE lines and exits non-zero when one is out of bounds.
import { chromium } from "playwright";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join } from "node:path";

const PORT = 4173;
const routes = ["/", "/pricing/", "/contact/", "/privacy/", "/terms/", "/refund-policy/"];

const MIME = {
  ".html": "text/html",
  ".css": "text/css",
  ".js": "text/javascript",
  ".mjs": "text/javascript",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".webp": "image/webp",
  ".svg": "image/svg+xml",
  ".woff2": "font/woff2",
  ".json": "application/json",
  ".txt": "text/plain",
};

const server = createServer(async (req, res) => {
  try {
    let p = decodeURIComponent(new URL(req.url, "http://x").pathname);
    if (p.endsWith("/")) p += "index.html";
    let file = join("dist", p);
    try {
      await readFile(file);
    } catch {
      file = join("dist", p, "index.html");
    }
    const data = await readFile(file);
    res.writeHead(200, { "content-type": MIME[extname(file)] ?? "application/octet-stream" });
    res.end(data);
  } catch {
    res.writeHead(404);
    res.end("not found");
  }
});
await new Promise((r) => server.listen(PORT, r));

const browser = await chromium.launch();
let fails = 0;
const line = (r) => console.log(`MEASURE ${JSON.stringify(r)}`);

async function inkCh(el) {
  return el.evaluate((node) => {
    const range = document.createRange();
    range.selectNodeContents(node);
    const box = range.getBoundingClientRect();
    const s = getComputedStyle(node);
    const c = document.createElement("canvas").getContext("2d");
    c.font = `${s.fontWeight} ${s.fontSize} ${s.fontFamily}`;
    const ch = c.measureText("0").width;
    return ch > 0 ? box.width / ch : 0;
  });
}

for (const width of [1440, 320]) {
  const page = await browser.newPage({ viewport: { width, height: 900 } });
  for (const route of routes) {
    await page.goto(`http://localhost:${PORT}${route}`, { waitUntil: "networkidle" });
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    line({
      name: `overflow ${route} @${width}`,
      ok: overflow <= 0,
      value: overflow,
      unit: "px",
      detail: "scrollWidth - viewport",
    });
    if (overflow > 0) fails++;
    // open the phone menu and measure the panel and its links
    const menu = page.locator(".menu-toggle");
    if (width === 320 && (await menu.count()) > 0) {
      await menu.click();
      await page.waitForTimeout(150);
      const boxes = await page.evaluate(() => {
        const out = [];
        const panel = document.querySelector(".menu-panel");
        const els = panel ? [panel, ...panel.querySelectorAll("a, button")] : [];
        for (const el of els) {
          const r = el.getBoundingClientRect();
          out.push({
            tag: el.tagName.toLowerCase() + (el.className ? `.${String(el.className).split(" ")[0]}` : ""),
            x: Math.round(r.x),
            w: Math.round(r.width),
            right: Math.round(r.right),
          });
        }
        return out;
      });
      for (const b of boxes) {
        if (b.right > width) {
          line({ name: `menu-box ${route} @320`, ok: false, value: b.right, unit: "px", detail: `${b.tag} x=${b.x} w=${b.w}` });
          fails++;
        }
      }
      await menu.click();
    }
    const els = await page.$$("p, li");
    for (const el of els) {
      if (!(await el.isVisible())) continue;
      const skip = await el.evaluate((node) => Boolean(node.closest(".status-strip, .demo-block, .legal-meta, .tool-allowance, footer, .site-header, .hero-links, .plan-card, nav")));
      if (skip) continue;
      const ch = await inkCh(el);
      if (ch > 92) {
        const text = (await el.innerText()).slice(0, 48).replace(/\n/g, " ");
        line({ name: `measure ${route} @${width}`, ok: false, value: Math.round(ch), unit: "ch", detail: `p "${text}"` });
        fails++;
      }
    }
  }
  await page.close();
}
await browser.close();
server.close();
console.log(fails === 0 ? "MEASURE-PASS all in bounds" : `MEASURE-FAIL ${fails} out of bounds`);
process.exit(fails === 0 ? 0 : 1);

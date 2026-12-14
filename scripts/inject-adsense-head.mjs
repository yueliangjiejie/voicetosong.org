// Puts the Google AdSense ownership verification script (owner request
// 2026-12, ca-pub-9996546501696954) in the <head> of every exported page:
// preview and production alike, once per page, and nothing else (no ad
// unit, no <ins>). Authored JSX may not carry a <script> element (code
// admission: interactivity comes from the site's own components), so the
// tag is written into the built HTML here, the way the CSP manifest and the
// RSC payload flattening are. The visitor's browser gets the same tag a
// server-rendered one would give it.
import { readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import process from "node:process";

// The one tag this site puts in every page's head (owner request 2026-12).
// The URL is pinned here, and here only: it is a verification tag, not
// content. The site's origin is allowed in scripts/csp-script-hosts.mjs.
const ADSENSE_SRC =
  "https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=ca-pub-9996546501696954";

/** The one tag this site puts in every page's head. */
export function adsenseHeadTag(src = ADSENSE_SRC) {
  return `<script async src="${src}" crossorigin="anonymous"></script>`;
}

// Any earlier copy of the same script (an older build, a stale tag) goes
// first, so a page never carries it twice.
const EXISTING = /<script\b[^>]*\bsrc="https:\/\/pagead2\.googlesyndication\.com\/pagead\/js\/adsbygoogle\.js[^"]*"[^>]*>\s*<\/script>\s*/g;

/** Adds the tag to one HTML document's head; returns true when it changed the file. */
export function injectAdsenseHead(html, client) {
  const tag = adsenseHeadTag(client);
  const cleaned = html.replace(EXISTING, "");
  const at = cleaned.indexOf("</head>");
  if (at < 0) return { html: cleaned, changed: cleaned !== html };
  const out = `${cleaned.slice(0, at)}${tag}${cleaned.slice(at)}`;
  return { html: out, changed: out !== html };
}

/** Walks `distDir` and writes every .html file with the tag in its head; returns the files written. */
export function injectAdsenseEverywhere(distDir = "dist") {
  const written = [];
  const walk = (folder) => {
    for (const name of readdirSync(folder)) {
      const entry = join(folder, name);
      if (statSync(entry).isDirectory()) {
        // The gift editor keeps private photos and notes off third-party scripts.
        if (entry !== join(distDir, "music-gift")) walk(entry);
      }
      else if (name.endsWith(".html")) {
        const html = readFileSync(entry, "utf8");
        const result = injectAdsenseHead(html);
        if (result.changed) writeFileSync(entry, result.html);
        written.push(entry);
      }
    }
  };
  if (statSync(distDir).isDirectory()) walk(distDir);
  return written;
}

if (process.argv[1] && /inject-adsense-head\.mjs$/.test(process.argv[1])) {
  const files = injectAdsenseEverywhere(process.argv[2] ?? "dist");
  console.log(`inject-adsense-head: ${files.length} pages carry the AdSense verification script once`);
}

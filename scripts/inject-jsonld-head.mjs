// Writes each page's structured data (the JSON-LD graph components/
// PageRenderer.tsx renders, one @graph per page) into the built <head> as a
// real <script type="application/ld+json"> element.
//
// Why postbuild: authored JSX may not carry a <script> element (code
// admission: interactivity comes from the site's own components), so the
// renderer emits the graph as
//   <meta name="shipsite-page-graph" content="<JSON, HTML-escaped>">
// and this step replaces that marker with the script element in every
// exported page. The graph itself is still the renderer's (same data, one
// source); only the element is written here, the way
// scripts/inject-adsense-head.mjs writes the AdSense tag.
//
// Runs right after inject-adsense-head.mjs in the postbuild chain, so the
// CSP manifest that follows hashes the finished page. A <script type=
// "application/ld+json"> is inert data, which CSP script-src does not govern,
// so it needs no hash of its own.
import { readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import process from "node:process";

const MARKER =
  /<meta(?=[^>]*\bname="shipsite-page-graph")(?=[^>]*\bcontent="([^"]*)")[^>]*\/?>\s*/gi;

const unescapeAttribute = (value) =>
  value
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    // &amp; last, so "&amp;quot;" stays "&quot;".
    .replace(/&amp;/g, "&");

/** Replaces the graph marker in one HTML document with the ld+json script. */
export function injectJsonLd(html) {
  let count = 0;
  const out = html.replace(MARKER, (_match, encoded) => {
    const json = unescapeAttribute(encoded ?? "").replace(/</g, "\\u003c");
    if (!json) return "";
    count += 1;
    return `<script type="application/ld+json">${json}</script>`;
  });
  return { html: out, count };
}

/** Walks `distDir` and rewrites every .html file; returns the files touched. */
export function injectJsonLdEverywhere(distDir = "dist") {
  const touched = [];
  const walk = (folder) => {
    for (const name of readdirSync(folder)) {
      const entry = join(folder, name);
      if (statSync(entry).isDirectory()) walk(entry);
      else if (name.endsWith(".html")) {
        const html = readFileSync(entry, "utf8");
        const result = injectJsonLd(html);
        if (result.html !== html) {
          writeFileSync(entry, result.html);
          touched.push(entry);
        }
      }
    }
  };
  if (statSync(distDir).isDirectory()) walk(distDir);
  return touched;
}

if (process.argv[1] && /inject-jsonld-head\.mjs$/.test(process.argv[1])) {
  const files = injectJsonLdEverywhere(process.argv[2] ?? "dist");
  console.log(`inject-jsonld-head: ${files.length} pages carry their JSON-LD graph`);
}

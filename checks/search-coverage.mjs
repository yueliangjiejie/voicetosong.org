// Check actual server-rendered links, excluding navigation, footer and serialized React data.
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";

if (process.argv.includes("--production-only") && process.env.NEXT_PUBLIC_BUILD_ENV !== "production") process.exit(0);

const read = path => readFileSync(path, "utf8");
const { routes } = JSON.parse(read("lib/site-config.json"));
const guides = routes.filter(r => r.guideFor);
const sourcePages = new Map(guides.map(g => [g.path, new Set()]));
const origin = "https://voicetosong.org";
const pages = [...read("dist/sitemap.xml").matchAll(/<loc>([^<]+)<\/loc>/g)].map(m => new URL(m[1]));
assert.ok(pages.length && guides.length, "Sitemap and guide list must be populated");
const problems = [];
for (const url of pages) {
  assert.equal(url.origin, origin);
  assert.ok(!url.pathname.startsWith("/share/") && !url.pathname.startsWith("/api/"));
  const html = read("dist" + url.pathname + "index.html").replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, "");
  assert.ok(html.includes('rel="canonical" href="' + url.href + '"'), url.href);
  assert.doesNotMatch(html, /<meta [^>]*name="robots"[^>]*noindex/i, url.href);
  const main = html.match(/<main\b[^>]*>([\s\S]*?)<\/main>/)?.[1];
  assert.ok(main, url.href);
  for (const [, path] of main.matchAll(/<a\b[^>]*\bhref="([^"?#]+)/g)) {
    if (path !== url.pathname) sourcePages.get(path)?.add(url.pathname);
  }
  for (const [link] of html.matchAll(/<a\b[^>]*href="\/api\/(?:auth|pay)\/[^>]+>/g)) {
    if (!/rel="[^"]*\bnofollow\b/.test(link)) problems.push(url.pathname + " API link needs nofollow");
  }
}
for (const [path, sources] of sourcePages) {
  if (sources.size < 3) problems.push(path + " only linked by " + [...sources].join(", "));
}
assert.deepEqual(problems, []);
console.log("Verified", pages.length, "canonical pages and", guides.length, "guides with 3+ distinct in-content sources.");

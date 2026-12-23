// Check actual server-rendered links, excluding navigation, footer and serialized React data.
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";

if (process.argv.includes("--production-only") && process.env.NEXT_PUBLIC_BUILD_ENV !== "production") process.exit(0);

const read = path => readFileSync(path, "utf8");
const { routes } = JSON.parse(read("lib/site-config.json"));
const guides = routes.filter(r => r.guideFor);
const sourcePages = new Map(guides.map(g => [g.path, new Set()]));
sourcePages.set("/audio-trimmer/", new Set());
sourcePages.set("/mic-test/", new Set());
sourcePages.set("/tap-bpm/", new Set());
sourcePages.set("/audio-to-midi/", new Set());
const origin = "https://voicetosong.org";
const pages = [...read("dist/sitemap.xml").matchAll(/<loc>([^<]+)<\/loc>/g)].map(m => new URL(m[1]));
assert.ok(pages.length && guides.length, "Sitemap and guide list must be populated");
const problems = [];
// Check the published HTML, not just the copy source. Keep one main task per tool.
const toolPhrases = new Map(Object.entries({
  "/": "voice to song", "/turn-your-voice-into-a-song/": "voice memo to song",
  "/voice-to-music/": "voice to music", "/humming-to-song/": "humming to song",
  "/speech-to-song/": "speech to song", "/ai-song-cover-generator/": "ai song cover generator",
  "/sped-up/": "sped up song maker", "/nightcore/": "nightcore maker",
  "/slowed-reverb/": "slowed and reverb maker", "/change-audio-speed/": "audio speed changer",
  "/change-audio-pitch/": "pitch shifter", "/key-finder/": "song key finder",
  "/song-key-changer/": "song key changer", "/audio-joiner/": "audio joiner",
  "/audio-trimmer/": "audio trimmer",
  "/mic-test/": "mic test",
  "/tap-bpm/": "tap bpm",
  "/audio-to-midi/": "audio to midi",
  "/bpm-speed-calculator/": "bpm speed calculator", "/sped-up-song-calculator/": "sped up song calculator",
  "/music-gift/": "personalized music gift", "/birthday-song-for-mom/": "birthday song for mom",
  "/personalized-birthday-song/": "personalized birthday song",
}));
const robots = read("dist/robots.txt").split(/\r?\n/);
for (const prefix of ["/api/auth/google/", "/api/pay/checkout", "/api/pay/portal"]) {
  if (!robots.includes("Disallow: " + prefix)) problems.push("Missing crawl rule for " + prefix);
}
const birthdays = ["/birthday-song-for-mom/", "/personalized-birthday-song/"];
for (const path of birthdays) sourcePages.set(path, new Set());
for (const url of pages) {
  assert.equal(url.origin, origin);
  assert.ok(!url.pathname.startsWith("/share/") && !url.pathname.startsWith("/api/"));
  const html = read("dist" + url.pathname + "index.html").replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, "");
  assert.ok(html.includes('rel="canonical" href="' + url.href + '"'), url.href);
  assert.doesNotMatch(html, /<meta [^>]*name="robots"[^>]*noindex/i, url.href);
  const main = html.match(/<main\b[^>]*>([\s\S]*?)<\/main>/)?.[1];
  assert.ok(main, url.href);
  const phrase = toolPhrases.get(url.pathname);
  if (phrase) {
    const title = html.match(/<title>(.*?)<\/title>/)?.[1] ?? "";
    const summary = html.match(/<meta name="description" content="([^"]*)"/)?.[1] ?? "";
    const text = main.replace(/<svg\b[^>]*>[\s\S]*?<\/svg>/gi, "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
    for (const part of [title, summary, text]) assert.ok(part.toLowerCase().includes(phrase), url.pathname + " missing " + phrase);
    toolPhrases.delete(url.pathname);
  }
  if (url.pathname === "/") {
    const hero = main.slice(0, main.indexOf("</section>"));
    for (const marker of ['class="record-btn"', 'type="file"', 'id="take"', '/sounds/voice-before-after.mp3']) {
      assert.ok(hero.includes(marker), "Missing homepage studio control or preview: " + marker);
    }
    assert.ok(readFileSync("dist/sounds/voice-before-after.mp3").length > 0);
    assert.ok(readFileSync("dist/brand/voice-memo.svg").length > 0);
  }
  for (const [, path] of main.matchAll(/<a\b[^>]*\bhref="([^"?#]+)/g)) {
    if (path !== url.pathname) sourcePages.get(path)?.add(url.pathname);
  }
  for (const [link] of html.matchAll(/<a\b[^>]*href="\/api\/(?:auth|pay)\/[^>]+>/g)) {
    if (!/rel="[^"]*\bnofollow\b/.test(link)) problems.push(url.pathname + " API link needs nofollow");
  }
}
for (const [path, sources] of sourcePages) {
  if (birthdays.includes(path) && !sources.has("/music-gift/")) problems.push("Missing Music Gift link to " + path);
  if (sources.size < 3) problems.push(path + " only linked by " + [...sources].join(", "));
}
assert.deepEqual([...toolPhrases.keys()], [], "Tool missing from sitemap");
assert.deepEqual(problems, []);
console.log("Verified", pages.length, "canonical pages and", guides.length, "guides plus two birthday pages with 3+ distinct in-content sources.");

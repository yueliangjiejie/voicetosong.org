import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const read = file => JSON.parse(readFileSync(file, "utf8"));
const { routes } = read("lib/site-config.json");
const topics = ["", "turn-your-voice-into-a-song", "speech-to-song", "humming-to-song", "voice-to-music",
  "sped-up", "nightcore", "slowed-reverb", "change-audio-speed", "change-audio-pitch", "key-finder",
  "song-key-changer", "audio-joiner", "music-gift"];
test("Every studio has a distinct task guide with a way back to the right editor", () => {
  const guides = routes.filter(r => r.guideFor);
  for (const topic of topics) {
    const path = topic ? "/" + topic + "/" : "/";
    assert.ok(guides.some(r => r.guideFor === path), path);
  }
  for (const key of ["title", "description", "path"]) {
    assert.equal(new Set(routes.map(r => r[key])).size, routes.length, key);
  }
  for (const r of guides) {
    const c = read("content/" + r.contentKey + ".json");
    assert.equal(r.path, r.canonical);
    assert.equal(r.index, true);
    assert.equal(c.title, r.title);
    assert.equal(c.description, r.description);
    assert.equal(c.ctas[0].href.split(/[?#]/)[0], r.guideFor);
    assert.ok(c.sections.length >= 3);
    assert.equal(new Set(c.sections.map(s => s.id)).size, c.sections.length);
  }
});

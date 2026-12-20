// Shipsite builds can use a source archive with no .git metadata.
// Inspect the tree being built, even when its branch name looks correct.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, statSync } from "node:fs";

const read = file => readFileSync(file, "utf8");

test("production build retains the recorder, preflight, mix recovery and gift entry", () => {
  const tool = read("components/native/VoiceToSongTool.tsx");
  for (const key of ["file_picker_requested", "file_picker_cancelled", "file_read_failed", "decodeM4a", "clip_cancelled", "mic_waiting", "mic_cancelled", "stageRechecking", "backing_download",
    "backing_decode", "mix_upload", "song_play_ended", "/api/gifts/offer", "/music-gift/#song="]) {
    assert.ok(tool.includes(key), "Missing homepage behavior: " + key);
  }
  const cases = read("checks/voice-flow.cjs");
  assert.ok(read("scripts/magenta-backing-server.py").includes("self.reply_backing(state)"), "Missing backing lookup on the local service");
  assert.ok(read("backend/api.mjs").includes("lookup: true"), "Missing backing lookup in the Worker");
  for (const scenario of ["picker", "m4a", "trim", "micCancel", "probeRetry", "mixDrop", "mixLostReply", "backingReconnect"]) {
    assert.ok(cases.includes(scenario), "Missing browser case: " + scenario);
  }
  assert.ok(read("backend/pay.mjs").includes("giftEvent"), "Missing gift webhook routing");
  assert.ok(read("app/music-gift/Delivery.tsx").includes("/api/gifts/"), "Missing gift delivery");
});

test("an unavailable engine cannot pass the song acceptance case", () => {
  const { toolSpecs } = JSON.parse(read("lib/site-config.json"));
  const example = toolSpecs.find(t => t.id === "voice-to-song")?.acceptance.find(a => a.id === "my-voice-pop");
  assert.ok(example && example.expectedState !== "error" && !example.acceptedErrorOutcome,
    "Do not count an offline message as a completed song");
});

test("the gift builder and share flow stay in the release archive", () => {
  const editor = read("app/music-gift/Gift.tsx");
  const delivery = read("app/music-gift/Delivery.tsx");
  for (const key of ["<StoryPrompts", "<Lyricist", "<Singer", "<VoiceNote", "setMemory", "setEdits", "<ShareCard", "hashchange"]) {
    assert.ok(editor.includes(key), "Missing gift flow: " + key);
  }
  for (const key of ["<PaidTakes", "<VoiceReply", 'call("choose"', "QRCodeSVG", 'call("share"', 'call("revoke"', "gift_play_ended"]) {
    assert.ok(delivery.includes(key), "Missing gift delivery: " + key);
  }
  const { scripts } = JSON.parse(read("package.json"));
  for (const suite of ["gift-sharing", "gift-story", "gift-commerce", "gift-ai"]) {
    assert.ok(scripts.prebuild.includes("checks/" + suite + ".test.mjs"), "Missing prebuild check: " + suite);
  }
});

test("production gift keeps songwriting and singing enabled", () => {
  const config = read("wrangler.toml");
  assert.match(config.split("[env.production.ai]")[1]?.split("[")[0] ?? "", /^binding = "AI"$/m);
  assert.match(config.split("[env.production.vars]")[1].split("[")[0], /^GIFT_SINGING_ENABLED = "true"$/m);
});

test("gift sandbox uses a separate database, a one-time SKU and separate one-time checkouts",()=>{
  const config=read("wrangler.toml");
  const [preview,production]=["preview","production"].map(name=>config.split("[[env."+name+".d1_databases]]")[1].split("[")[0].match(/database_id = "([^"]+)"/)[1]);
  assert.notEqual(preview,production);
  for(const name of ["preview","production"]){
    const settings=config.split("[env."+name+".vars]")[1].split("[")[0];
    const sku=name==="preview"?"PROD_4LZWNEsjKdURv6Eh6MYTq8":"PROD_3jacVr7aGnwmYK8WRmrFL5";
    assert.ok(settings.includes('GIFT_PRODUCT_ID = "'+sku+'"'));
    assert.ok(settings.includes('GIFT_CHECKOUT_ENABLED = "true"'));
  }
});

test("release includes the local joiner and both playable demos", () => {
  const demo = read("components/native/DemoVideo.tsx");
  assert.match(demo, /<video\b[^>]*playsInline/);
  assert.doesNotMatch(demo, /<dialog|showModal\(/, "Keep both hero videos visible in the page");
  const home = read("components/native/HomePage.tsx");
  assert.ok(home.includes('href="/audio-joiner/"') && home.includes('href="/demos/"'));
  assert.ok(read("app/audio-joiner/page.tsx").includes("<AudioJoiner"));
  assert.ok(read("app/audio-joiner/AudioJoiner.tsx").includes("encodeAudio("));
  for (const name of ["voice-to-song", "music-gift"]) {
    assert.ok(read("app/demos/page.tsx").includes(name));
    assert.ok((name === "voice-to-song" ? home : read("app/music-gift/Gift.tsx")).includes('<DemoVideo name="' + name + '"'));
    const base = "public/demos/" + name;
    assert.ok(statSync(base + ".mp4").size > 100000 && statSync(base + ".jpg").size > 1000);
    assert.match(read(base + ".en.vtt"), /^WEBVTT[\s\S]*-->/);
  }
});

test("release retains the voice, gift, key and editing entry points", () => {
  const { routes } = JSON.parse(read("lib/site-config.json"));
  const registry = read("components/native/registry.tsx");
  for (const slug of ["turn-your-voice-into-a-song", "voice-to-music", "speech-to-song", "humming-to-song", "key-finder", "song-key-changer"]) {
    const route = "/" + slug + "/";
    assert.ok(registry.includes(route) && routes.some(r=>r.path===route && r.index), route);
  }
  for (const slug of ["birthday-song-for-mom","personalized-birthday-song"]) {
    assert.ok(read("app/" + slug + "/page.tsx").includes("GiftPage"));
    assert.ok(read("app/sitemap.ts").includes("/" + slug + "/"));
  }
  const guides = routes.filter(r => r.guideFor);
  assert.ok(guides.length >= 15 && registry.includes("ToolGuide"));
  for (const g of guides) assert.ok(JSON.parse(read("content/" + g.contentKey + ".json")).sections.length >= 3);
  assert.ok(statSync("public/sounds/demo-mix-6s.mp3").size > 50000);
  assert.ok(read("backend/api.mjs").includes('"upload_accepted"'));
  assert.ok(read("backend/pay.mjs").includes('"checkout_refunded"'));
});

// Shipsite builds can use a source archive with no .git metadata.
// Inspect the tree being built, even when its branch name looks correct.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = file => readFileSync(file, "utf8");

test("production build retains the recorder, preflight, mix recovery and gift entry", () => {
  const tool = read("components/native/VoiceToSongTool.tsx");
  for (const key of ["mic_waiting", "mic_cancelled", "stageRechecking", "backing_download",
    "backing_decode", "mix_upload", "song_play_ended", "/api/gifts/offer", "/music-gift/#song="]) {
    assert.ok(tool.includes(key), "Missing homepage behavior: " + key);
  }
  const cases = read("checks/voice-flow.cjs");
  for (const scenario of ["micCancel", "probeRetry", "mixDrop", "mixLostReply"]) {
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
  for (const key of ["<VoiceNote", "setMemory", "setEdits", "<ShareCard", "hashchange"]) {
    assert.ok(editor.includes(key), "Missing gift flow: " + key);
  }
  for (const key of ["QRCodeSVG", 'call("share"', 'call("revoke"', "gift_play_ended"]) {
    assert.ok(delivery.includes(key), "Missing gift delivery: " + key);
  }
  assert.ok(read("package.json").includes("checks/gift-sharing.test.mjs"));
});

test("gift sandbox uses a separate database, a one-time SKU and a closed live checkout",()=>{
  const config=read("wrangler.toml");
  const [preview,production]=["preview","production"].map(name=>config.split("[[env."+name+".d1_databases]]")[1].split("[")[0].match(/database_id = "([^"]+)"/)[1]);
  assert.notEqual(preview,production);
  for(const name of ["preview","production"]){
    const settings=config.split("[env."+name+".vars]")[1].split("[")[0];
    const sku=name==="preview"?"PROD_4LZWNEsjKdURv6Eh6MYTq8":"PROD_3jacVr7aGnwmYK8WRmrFL5";
    assert.ok(settings.includes('GIFT_PRODUCT_ID = "'+sku+'"'));
    assert.ok(settings.includes('GIFT_CHECKOUT_ENABLED = "'+(name==="preview")+'"'));
  }
});

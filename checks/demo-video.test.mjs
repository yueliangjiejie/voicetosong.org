import assert from "node:assert/strict";
import test from "node:test";
import worker from "../worker.mjs";

test("demo playback can seek when the static asset ignores Range", async () => {
  const env = {ASSETS:{fetch:async () => new Response("0123456789", {headers:{"Content-Type":"video/mp4"}})}};
  for (const [range, status, header, body] of [
    ["bytes=0-1",206,"bytes 0-1/10","01"], ["bytes=7-",206,"bytes 7-9/10","789"],
    ["bytes=-3",206,"bytes 7-9/10","789"], ["bytes=10-",416,"bytes */10",""],
  ]) {
    const res = await worker.fetch(new Request("https://voicetosong.org/demos/music-gift.mp4", {headers:{range}}),env);
    assert.equal(res.status,status);
    assert.equal(res.headers.get("Content-Range"),header);
    assert.equal(await res.text(),body);
  }
});

import { test } from "node:test";
import assert from "node:assert/strict";
import { generateMagentaBacking, bridgeDuration, bridgeJobId, bridgeRequestBody, bridgeUrl, bridgeSource } from "../backend/magenta.mjs";

const env = { MAGENTA_BACKING_URL: "https://backing.example.test", MAGENTA_BRIDGE_TOKEN: "private-token-0123456789abcdef" };
const args = { jobId: "abcdef123456", style: "pop", duration: 8, source: bridgeSource(new Uint8Array([1, 2, 3])) };
// Real MPEG-1 Layer III frame header (0xFF 0xFB) plus filler: what the bridge's
// 128k MP3 really starts with, past any ID3 tag.
const mp3Bytes = () => {
  const bytes = new Uint8Array(2048);
  bytes.set([0xff, 0xfb, 0x90, 0x00]);
  return bytes;
};
const mp3 = () => new Response(mp3Bytes(), { headers: { "Content-Type": "audio/mpeg" } });

test("an 8 s take asks the bridge for its own length and gets real MP3 bytes", async () => {
  let calls = 0;
  const fetcher = async (url, init) => {
    assert.equal(url.href, "https://backing.example.test/v1/backing");
    assert.equal(init.headers.Authorization, `Bearer ${env.MAGENTA_BRIDGE_TOKEN}`);
    assert.match(init.headers["Content-Type"], /application\/json/);
    const raw = init.body;
    assert.equal(new TextEncoder().encode(raw).length <= 256, true);
    const body = JSON.parse(raw);
    assert.match(body.id, /^[a-f0-9]{8,32}$/);
    assert.equal(body.id.length, 16);
    assert.deepEqual({ ...body, id: undefined }, { id: undefined, style: "pop", duration: 8, source: bridgeSource(new Uint8Array([1, 2, 3])) });
    calls += 1;
    return calls === 1 ? new Response(null, { status: 202 }) : mp3();
  };
  await assert.rejects(generateMagentaBacking(env, args, fetcher), (err) => err.message === "magenta_bridge_queued" && err.waiting === true);
  const bytes = await generateMagentaBacking(env, args, fetcher);
  assert.deepEqual(new Uint8Array(bytes), mp3Bytes());
});

test("a 503 from the bridge is a kept wait, retried until real bytes arrive; never audio to play", async () => {
  const answers = [503, 503, 200];
  const fetcher = async () => {
    const status = answers.shift();
    return status === 200 ? mp3() : new Response("full", { status, headers: { "Retry-After": "20" } });
  };
  for (let i = 0; i < 2; i += 1) {
    await assert.rejects(generateMagentaBacking(env, args, fetcher), (err) => err.message === "magenta_bridge_busy" && err.waiting === true && err.retryAfter === 20);
  }
  assert.deepEqual(new Uint8Array(await generateMagentaBacking(env, args, fetcher)), mp3Bytes());
});

test("Magenta bridge rejects wrong content and unsafe configuration", async () => {
  await assert.rejects(generateMagentaBacking(env, args, async () => new Response("broken", { status: 500 })), /magenta_http_500/);
  await assert.rejects(generateMagentaBacking(env, args, async () => new Response("not MP3")), /magenta_http_200/);
  // An http:// base is not a usable bridge: refused before any request is sent.
  await assert.rejects(generateMagentaBacking({ ...env, MAGENTA_BACKING_URL: "http://example.test" }, args), /magenta_not_configured/);
  await assert.rejects(generateMagentaBacking(env, args, async () => new Response("{}", { status: 400 })), /magenta_http_400/);
  await assert.rejects(generateMagentaBacking(env, { ...args, duration: 31 }), /magenta_duration_limit/);
});

// The body the bridge's own validation accepts: 8 s take -> int 8, in 5..30.
test("the request body satisfies scripts/magenta-backing-server.py's checks", async () => {
  assert.equal(bridgeDuration(8), 8);
  assert.equal(bridgeDuration("8"), 8);
  assert.equal(bridgeDuration(8.4), 8);
  assert.equal(bridgeDuration(8.6), 9);
  const id = await bridgeJobId("YTQxYz-UUID_mixed+Case");
  const body = JSON.parse(bridgeRequestBody({ id, style: "pop", duration: 8, source: bridgeSource(new Uint8Array([1, 2, 3])) }));
  assert.equal(body.source, "AQID");
  assert.notEqual(await bridgeJobId("a", 0), await bridgeJobId("a", 1));
  assert.equal(Number.isInteger(body.duration), true);
  assert.equal(Object.keys(body).sort().join(","), "duration,id,source,style");
  assert.equal(bridgeUrl("https://tunnel.example.test/backing/").href, "https://tunnel.example.test/backing/v1/backing");
});

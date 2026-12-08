import { test } from "node:test";
import assert from "node:assert/strict";
import { generateMagentaBacking } from "../backend/magenta.mjs";

const env = { MAGENTA_BACKING_URL: "https://backing.example.test", MAGENTA_BRIDGE_TOKEN: "private-token" };
const args = { jobId: "abcdef123456", style: "pop", duration: 12 };
const mp3 = () => new Response(new Uint8Array([0x49, 0x44, 0x33]), { headers: { "Content-Type": "audio/mpeg" } });

test("a queued Magenta job stays pending until the bridge returns real MP3 bytes", async () => {
  let calls = 0;
  const fetcher = async (url, init) => {
    assert.equal(url.href, "https://backing.example.test/v1/backing");
    assert.equal(init.headers.Authorization, "Bearer private-token");
    assert.deepEqual(JSON.parse(init.body), { id: args.jobId, style: "pop", duration: 12 });
    calls += 1;
    return calls === 1 ? new Response(null, { status: 202 }) : mp3();
  };
  await assert.rejects(generateMagentaBacking(env, args, fetcher), (err) => err.message === "magenta_bridge_queued" && err.waiting === true);
  assert.deepEqual(new Uint8Array(await generateMagentaBacking(env, args, fetcher)), new Uint8Array([0x49, 0x44, 0x33]));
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
  assert.deepEqual(new Uint8Array(await generateMagentaBacking(env, args, fetcher)), new Uint8Array([0x49, 0x44, 0x33]));
});

test("Magenta bridge rejects wrong content and unsafe configuration", async () => {
  await assert.rejects(generateMagentaBacking(env, args, async () => new Response("broken", { status: 500 })), /magenta_http_500/);
  await assert.rejects(generateMagentaBacking(env, args, async () => new Response("not MP3")), /magenta_http_200/);
  await assert.rejects(generateMagentaBacking({ ...env, MAGENTA_BACKING_URL: "http://example.test" }, args), /magenta_https_required/);
  await assert.rejects(generateMagentaBacking(env, { ...args, duration: 31 }), /magenta_duration_limit/);
});

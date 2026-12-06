import { test } from "node:test";
import assert from "node:assert/strict";
import { generateMagentaBacking } from "../backend/magenta.mjs";

const env = { MAGENTA_BACKING_URL: "https://backing.example.test", MAGENTA_BRIDGE_TOKEN: "private-token" };

test("queued Magenta generation remains pending, then returns real MP3 bytes", async () => {
  const args = { jobId: "abcdef123456", style: "pop", duration: 12 };
  let calls = 0;
  const fetcher = async (url, init) => {
    assert.equal(url.href, "https://backing.example.test/v1/backing");
    assert.equal(init.headers.Authorization, "Bearer private-token");
    assert.deepEqual(JSON.parse(init.body), { id: args.jobId, style: "pop", duration: 12 });
    return ++calls === 1 ? new Response(null, { status: 202 }) : new Response(new Uint8Array([0x49, 0x44, 0x33]), { headers: { "Content-Type": "audio/mpeg" } });
  };
  assert.equal(await generateMagentaBacking(env, args, fetcher), null);
  assert.deepEqual(new Uint8Array(await generateMagentaBacking(env, args, fetcher)), new Uint8Array([0x49, 0x44, 0x33]));
});

test("Magenta bridge rejects wrong content and unsafe configuration", async () => {
  const args = { jobId: "abcdef123456", style: "pop", duration: 12 };
  await assert.rejects(generateMagentaBacking(env, args, async () => new Response("failed", { status: 503 })), /magenta_http_503/);
  await assert.rejects(generateMagentaBacking(env, args, async () => new Response("not MP3")), /magenta_http_200/);
  await assert.rejects(generateMagentaBacking({ ...env, MAGENTA_BACKING_URL: "http://example.test" }, args), /magenta_https_required/);
  await assert.rejects(generateMagentaBacking(env, { ...args, duration: 31 }), /magenta_duration_limit/);
});

import assert from "node:assert/strict";
import test from "node:test";
import { handleApi } from "../backend/api.mjs";

const id = "1234567890abcdef12345678";
const cookie = "1".repeat(32);
const call = (env, path, init) => {
  const url = new URL("/api/generate" + path, "https://vts.test");
  return handleApi(new Request(url, init), env, url);
};

test("only the authenticated non-rendering bridge probe can mark the studio ready", async t => {
  const responses = [204, 301, 400, 403, 503];
  const probe = t.mock.method(globalThis, "fetch", async (url, init) => {
    assert.equal(url.pathname, "/v1/backing");
    // workerd supports only manual and follow. Never forward the bridge token.
    assert.equal(init.redirect, "manual");
    assert.equal(init.headers.Authorization, "Bearer fixture");
    assert.deepEqual(JSON.parse(init.body), { probe: true });
    return new Response(null, { status: responses.shift() });
  });
  for (const expected of [true, false, false, false, false]) {
    const env = { MAGENTA_BACKING_URL: "https://bridge.test", MAGENTA_BRIDGE_TOKEN: "fixture" };
    for (let i = 0; i < 2; i++) assert.equal((await (await call(env, "/status")).json()).ready, expected);
  }
  assert.equal(probe.mock.calls.length, 5);
});

test("an unreachable bridge blocks a new job without touching stored takes or allowance", async t => {
  const env = { MAGENTA_BACKING_URL: "https://bridge.test", MAGENTA_BRIDGE_TOKEN: "fixture" };
  t.mock.method(globalThis, "fetch", async () => new Response("error code: 1033", { status: 530 }));
  const status = await (await call(env, "/status")).json();
  assert.equal(status.ready, false);
  assert.equal(status.max_audio_seconds, 28);
  const start = await call(env, "", { method: "POST" });
  assert.equal(start.status, 503);
  assert.equal((await start.json()).error, "bridge_offline");
});

test("recovery serves only the current owner's unfinished take and forbids caching", async () => {
  const job = { status: "working", stage: "awaiting_mix", owner_key: "anon:" + cookie, shared: 1,
    voice_key: "jobs/test/voice", created_at: new Date().toISOString() };
  const env = { DB: { prepare(sql) {
    return {
      bind() { return this; },
      async first() { return sql.includes("audio_meta") ? { size: 2, content_type: "audio/wav" } : job; },
      async all() { return { results: [{ idx: 0, data: new Uint8Array([4, 2]) }] }; }
    };
  } } };
  const get = (key = cookie) => call(env, "/" + id + "/audio?stem=take", { headers: { Cookie: "vts_anon=" + key } });
  const res = await get();
  assert.equal(res.status, 200);
  assert.match(res.headers.get("Cache-Control"), /no-store/);
  assert.deepEqual([...new Uint8Array(await res.arrayBuffer())], [4, 2]);
  assert.equal((await get("2".repeat(32))).status, 404);
  job.stage = "backing_pending";
  assert.equal((await get()).status, 404);
  job.stage = "awaiting_mix";
  job.created_at = new Date(Date.now() - 3600000).toISOString();
  assert.equal((await get()).status, 404);
  job.status = "done";
  job.created_at = new Date().toISOString();
  assert.equal((await get()).status, 404);
});

import test from "node:test";
import assert from "node:assert/strict";
import { fixture, job, origin, song } from "./gift-fixture.mjs";
import { sweepExpiredJobs } from "../backend/health.mjs";

test("a finished backing has its own bounded mobile recovery window", async () => {
  const { api, db, env } = await fixture();
  const ago = minutes => new Date(Date.now() - minutes * 60000).toISOString();
  db.prepare("UPDATE jobs SET status='working',stage='awaiting_mix',voice_key='song',created_at=?,step_started_at=? WHERE id=?")
    .run(ago(17), ago(10), job);
  const get = (suffix = "", user = "alice") => api(new Request(origin + "/api/generate/" + job + suffix, {
    headers: { Cookie: "shipsite_session=" + user },
  }));
  assert.equal(await sweepExpiredJobs(env), 0);
  assert.equal((await (await get()).json()).status, "working");
  assert.equal((await get("/audio?stem=take", "bob")).status, 404);
  assert.equal((await get("/audio?stem=take")).status, 200);
  db.prepare("UPDATE jobs SET step_started_at=? WHERE id=?").run(ago(16), job);
  assert.equal((await get("/audio?stem=take")).status, 404);
  assert.equal(await sweepExpiredJobs(env), 1);
  assert.equal((await (await get()).json()).error, "generation_timed_out");
  db.prepare("UPDATE jobs SET status='working',stage='backing_pending',created_at=?,step_started_at=? WHERE id=?")
    .run(ago(10), ago(1), job);
  assert.equal(await sweepExpiredJobs(env), 1);
  db.close();
});

test("saved mixes report their tool page once and identify automated playback checks", async () => {
  const { api, db } = await fixture();
  const { readFileSync } = await import("node:fs");
  db.prepare("UPDATE jobs SET status='working', stage='awaiting_mix', duration_seconds=8 WHERE id=?").run(job);
  const form = new FormData();
  form.append("mix", new Blob([readFileSync("public/sounds/sample-voice-8s.wav")], {type:"audio/wav"}), "sample.wav");
  db.prepare("INSERT INTO shipsite_events (id,name,path,props) VALUES (?,?,?,?)")
    .run("evt_upload_" + job, "upload_accepted", "/speech-to-song/", JSON.stringify({job_id:job, probe:1}));
  // A restored job may be mixed from a different page with no client flags.
  form.append("entry", "/");
  const send = () => api(new Request(origin + "/api/generate/" + job + "/mix", {
    method:"POST", headers:{Cookie:"shipsite_session=alice"}, body:form,
  }));
  assert.equal((await send()).status, 200);
  assert.equal((await send()).status, 409);
  const results = db.prepare("SELECT path,props FROM shipsite_events WHERE name='task_complete'").all();
  assert.equal(results.length, 1);
  assert.equal(results[0].path, "/speech-to-song/");
  assert.equal(JSON.parse(results[0].props).probe, 1);
  const engine = db.prepare("SELECT path,props FROM shipsite_events WHERE name='generation_succeeded'").get();
  assert.equal(engine.path, "/speech-to-song/");
  assert.equal(JSON.parse(engine.props).probe, 1);
  db.close();
});

test("a lost queue acknowledgement recovers the same backing without resending audio", async t => {
  const { api, db, env } = await fixture();
  t.after(() => db.close());
  Object.assign(env, { MAGENTA_BACKING_URL: "https://bridge.test", MAGENTA_BRIDGE_TOKEN: "fixture" });
  // The Mac accepted 28s, but the Worker stopped before saving the 202.
  db.prepare("UPDATE jobs SET status='working',stage='backing_pending',voice_key='song',duration_seconds=28,created_at=? WHERE id=?")
    .run(new Date(Date.now() - 95000).toISOString(), job);
  const calls = [];
  t.mock.method(globalThis, "fetch", async (_, init) => {
    calls.push(JSON.parse(init.body));
    return calls.length === 1 ? new Response(null, { status: 202 }) : new Response(song);
  });
  const poll = (user = "alice") => api(new Request(origin + "/api/generate/" + job, {
    headers: { Cookie: "shipsite_session=" + user },
  })).then(res => res.json());
  assert.equal((await poll("bob")).error, "not_found");
  await Promise.all([poll(), poll()]);
  assert.equal(calls.length, 1);
  assert.deepEqual(Object.keys(calls[0]), ["id"]);
  assert.equal((await poll()).waiting.reason, "bridge_rendering");
  assert.equal(calls.length, 1);
  db.prepare("UPDATE jobs SET next_retry_at=NULL WHERE id=?").run(job);
  assert.equal((await poll()).stage, "awaiting_mix");
  assert.deepEqual(calls[1], calls[0]);
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM jobs").get().n, 1);
});

test("only an evicted render is resubmitted from storage with the original attempt id", async t => {
  const { api, db, env } = await fixture();
  t.after(() => db.close());
  Object.assign(env, { MAGENTA_BACKING_URL: "https://bridge.test", MAGENTA_BRIDGE_TOKEN: "fixture" });
  db.prepare("UPDATE jobs SET status='working',stage='backing_pending',voice_key='song',duration_seconds=28,bridge_state='magenta_bridge_queued',bridge_attempt=2,created_at=? WHERE id=?").run(new Date().toISOString(), job);
  const calls = [];
  t.mock.method(globalThis, "fetch", async (_, init) => {
    calls.push(JSON.parse(init.body));
    return new Response(null, { status: calls.length === 1 ? 410 : 202 });
  });
  const res = await api(new Request(origin + "/api/generate/" + job, { headers: { Cookie: "shipsite_session=alice" } }));
  assert.equal((await res.json()).waiting.reason, "bridge_rendering");
  assert.equal(calls.length, 2);
  assert.deepEqual(calls[0], { id: calls[1].id });
  assert.ok(calls[1].source);
  assert.equal(calls[1].duration, 29);
});

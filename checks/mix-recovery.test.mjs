import test from "node:test";
import assert from "node:assert/strict";
import { fixture, job, origin } from "./gift-fixture.mjs";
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

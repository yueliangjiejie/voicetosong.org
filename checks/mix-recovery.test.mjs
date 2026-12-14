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

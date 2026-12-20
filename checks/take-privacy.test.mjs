import { sweepExpiredJobs } from "../backend/health.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import { fixture, job, origin, song } from "./gift-fixture.mjs";
import { putAudio, allowanceFor } from "../backend/store.mjs";

for (const guest of [true, false]) test("remove source or whole song as " + (guest ? "guest" : "member"), async t => {
  const { api, env, db } = await fixture();
  t.after(() => db.close());
  const token = "a".repeat(32);
  const ownerKey = guest ? "anon:" + token : "user:alice";
  const cookie = guest ? "vts_anon=" + token : "shipsite_session=alice";
  const used = async () => (await allowanceFor(env, { ownerKey, plan: guest ? "anonymous" : "free" })).used;
  await putAudio(env, "voice", song, "audio/mpeg");
  db.prepare("UPDATE jobs SET owner_key=?,voice_key='voice',shared=1,created_at=? WHERE id=?").run(ownerKey, new Date().toISOString(), job);
  const url = origin + "/api/generate/" + job;
  const remove = (scope, Cookie = cookie, Origin = origin) => api(new Request(url + "/delete?scope=" + scope, {
    method:"POST", headers:{Cookie, Origin},
  }));
  const listen = () => api(new Request(url + "/audio?stem=song"));
  assert.equal(await used(), 1);
  assert.equal((await remove("song","shipsite_session=bob")).status, 404);
  assert.equal((await remove("song","")).status, 404);
  assert.equal((await remove("song",cookie,"https://other.test")).status, 403);
  assert.equal((await remove("other")).status, 400);
  assert.equal((await remove("take")).status, 200);
  assert.equal(db.prepare("SELECT voice_key FROM jobs").get().voice_key, null);
  assert.equal((await listen()).status, 200);
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM audio_chunks WHERE key='voice'").get().n,0);
  assert.equal((await remove("song")).status, 200);
  assert.equal((await listen()).status, 404);
  assert.equal((await api(new Request(url))).status, 404);
  for (const table of ["audio_chunks","audio_meta"]) assert.equal(db.prepare("SELECT count(*) n FROM "+table).get().n,0);
  assert.equal(await used(), 1);
});

test("cleanup respects 30 days for ISO timestamps and clears all audio", async t => {
  const { db, env } = await fixture();
  t.after(() => db.close());
  const age = days => db.prepare("UPDATE jobs SET created_at=? WHERE id=?")
    .run(new Date(Date.now()-days*86400000).toISOString(),job);
  age(29);
  await sweepExpiredJobs(env);
  assert.ok(db.prepare("SELECT 1 FROM jobs WHERE id=?").get(job));
  age(30.001);
  await sweepExpiredJobs(env);
  for (const table of ["jobs","audio_chunks","audio_meta"]) assert.equal(db.prepare("SELECT count(*) n FROM "+table).get().n,0);
});

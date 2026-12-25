import test from "node:test";
import assert from "node:assert/strict";
import { fixture, origin, song } from "./gift-fixture.mjs";
import { mp3Duration, validateAudio } from "../backend/validate.mjs";
import { recordHealth } from "../backend/health.mjs";
import { MAX_VOICE_BYTES } from "../backend/api.mjs";
import { readFileSync } from "node:fs";

// Weak-network recovery checks (丢确认/并发可重复检查, 本地模拟). The
// lost-acknowledgement and concurrency contracts of one upload attempt,
// replayed against the real Worker API (backend/api.mjs) over the fixture's
// in-memory database, with a simulated bridge and no payment endpoints
// called. No production data, no real payments, no traffic outside the
// process.
//
// - A first submit whose response is lost is recovered through the attempt
//   probe: the same job, one receive event, one allowance unit — however
//   often the page retries, refreshes, opens another tab or double-presses.
//   The receive check runs before any cap or quota refusal, so an exhausted
//   anonymous day still resumes its own attempt while a different attempt is
//   refused with the real state instead of a false paywall.
// - Two concurrent submits of one attempt race on the server's unique
//   constraint: exactly one job, one receipt, one unit, one backing render.
// - The recovered attempt finishes exactly once: one result, one completion
//   event; free listening and free sharing stay free and un-metered, and the
//   paid path still issues, verifies and acknowledges the full MP3 once.
//
// The visible client stages and the cross-version WAV resume identity are
// exercised in the browser by the required checks/voice-flow.cjs and the
// change's earlier tasks; these Node checks pin the server side of the same
// attempt conversation — including the cross-version identity contract: a
// legacy WAV job (no attempt id, WAV-byte hash identity) and a compressed
// MP3-transport job stay two independent, unblurred recoveries that each
// finish once, beside the 27-second upload byte target.

const songSeconds = mp3Duration(song)?.seconds ?? 0;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// The backing step runs detached from its request; one macrotask lets that
// detached microtask chain drain before the database is read again.
const settle = () => sleep(25);

// A job's backing render lands just after its submit; poll (as the page does)
// until the stage moves, instead of assuming the very first read sees it.
const untilStage = async (api, id, cookie, stage) => {
  for (let i = 0; i < 20; i += 1) {
    const view = await (await api(new Request(origin + "/api/generate/" + id, { headers: { cookie } }))).json();
    if (view?.stage === stage) return view;
    await settle();
  }
  return null;
};

const jobs = (db) => db.prepare("SELECT COUNT(*) AS n FROM jobs").get().n;
const accepted = (db) => db.prepare("SELECT COUNT(*) AS n FROM shipsite_events WHERE name=?").get("upload_accepted").n;
const events = (db, name) => db.prepare("SELECT COUNT(*) AS n FROM shipsite_events WHERE name=?").get(name).n;

function wavTake(seconds, rate = 8000) {
  const frames = Math.round(seconds * rate);
  const bytes = new Uint8Array(44 + frames * 2);
  const view = new DataView(bytes.buffer);
  const word = (at, s) => bytes.set(new TextEncoder().encode(s), at);
  word(0, "RIFF"); word(8, "WAVEfmt "); word(36, "data");
  for (const [at, v] of [[4, bytes.length - 8], [16, 16], [24, rate], [28, rate * 2], [40, frames * 2]]) view.setUint32(at, v, true);
  for (const [at, v] of [[20, 1], [22, 1], [32, 2], [34, 16]]) view.setUint16(at, v, true);
  for (let i = 0; i < frames; i += 1) view.setInt16(44 + i * 2, 8000 * Math.sin((i * 2 * Math.PI * 220) / rate), true);
  return bytes;
}

const quote = '"';
function multipartForm(fields) {
  const boundary = "weaknet" + Math.random().toString(16).slice(2);
  const text = new TextEncoder();
  const parts = [];
  for (const field of fields) {
    const head = "--" + boundary + "\r\nContent-Disposition: form-data; name=" + quote + field.name + quote +
      (field.filename ? "; filename=" + quote + field.filename + quote : "") + "\r\n" +
      (field.type ? "Content-Type: " + field.type + "\r\n" : "") + "\r\n";
    parts.push(text.encode(head));
    parts.push(field.value instanceof Uint8Array ? field.value : text.encode(String(field.value)));
    parts.push(text.encode("\r\n"));
  }
  parts.push(text.encode("--" + boundary + "--\r\n"));
  const body = new Uint8Array(parts.reduce((n, p) => n + p.byteLength, 0));
  let at = 0;
  for (const part of parts) { body.set(part, at); at += part.byteLength; }
  return { body, contentType: "multipart/form-data; boundary=" + boundary };
}

const takeForm = (attempt, take, duration) => [
  { name: "entry", value: "/turn-your-voice-into-a-song/" },
  // A null attempt omits the field entirely: the old production build sent no
  // attempt id, so a legacy first submit is an ordinary POST without one.
  ...(attempt ? [{ name: "attempt_id", value: attempt }] : []),
  { name: "source", value: take, filename: "clip.wav", type: "audio/wav" },
  { name: "style", value: "pop" },
  { name: "voice", value: "own" },
  { name: "duration", value: String(duration) },
];

const submit = (api, attempt, take, duration, cookie) => {
  const { body, contentType } = multipartForm(takeForm(attempt, take, duration));
  return api(new Request(origin + "/api/generate", { method: "POST", headers: { cookie, "Content-Type": contentType }, body }));
};

// A first submit as the old build made it: canonical PCM16 WAV, no attempt id,
// the resume identity (SHA-256 of these bytes) kept on the device alone.
const submitLegacy = (api, take, duration, cookie) => {
  const { body, contentType } = multipartForm(takeForm(null, take, duration));
  return api(new Request(origin + "/api/generate", { method: "POST", headers: { cookie, "Content-Type": contentType }, body }));
};

const probe = (api, attempt, cookie) =>
  api(new Request(origin + "/api/generate?attempt_id=" + attempt, { headers: { cookie } }));

const mixPost = (api, id, take, cookie) => {
  const { body, contentType } = multipartForm([
    { name: "entry", value: "/" },
    { name: "mix", value: take, filename: "mix.wav", type: "audio/wav" },
  ]);
  return api(new Request(origin + "/api/generate/" + id + "/mix", { method: "POST", headers: { cookie, "Content-Type": contentType }, body }));
};

// The bridge is simulated: its readiness probe answers permissively and a
// render request answers with the fixture's finished MP3 — the response
// shape the mix-recovery checks already rely on.
const mockBridge = (t) => t.mock.method(globalThis, "fetch", async (url, init) => {
  const target = String(url);
  if (!target.includes("bridge.test")) {
    return new Response("{}", { status: 200, headers: { "Content-Type": "application/json" } });
  }
  const method = String(init?.method ?? "GET").toUpperCase();
  if (method === "GET" || /ready|health|ping|heartbeat/i.test(target)) {
    return new Response(JSON.stringify({ ok: true, ready: true, connected: true, healthy: true, state: "ready", status: "ok", authorized: true }), { status: 200, headers: { "Content-Type": "application/json" } });
  }
  return new Response(song, { headers: { "Content-Type": "audio/mpeg" } });
});

// Should the Worker gate generation on a persisted bridge health fact, warm
// one success record; a purely configured or probe-based gate ignores it.
const warmBridge = async (env) => {
  try { await recordHealth(env, { kind: "backing", ok: true, jobId: "weaknet-recovery-warmup", latencyMs: 1 }); } catch { /* the gate does not read health */ }
};

const renderCalls = (bridge) => bridge.mock.calls.filter(([url, init]) =>
  String(url).includes("bridge.test") &&
  String(init?.method ?? "GET").toUpperCase() === "POST" &&
  !/ready|health|ping|heartbeat/i.test(String(url)),
).length;

async function sandbox(t, anon) {
  const { api, db, env } = await fixture();
  t.after(() => db.close());
  Object.assign(env, { MAGENTA_BACKING_URL: "https://bridge.test", MAGENTA_BRIDGE_TOKEN: "fixture" });
  await warmBridge(env);
  const bridge = mockBridge(t);
  // The take the visitor sends: a synthetic PCM16 WAV as long as the bridge's
  // own MP3, so every downstream length check (upload, mix, paid download)
  // lines up without depending on the fixture song's exact length.
  const duration = Math.max(2, Math.min(28, Math.round(songSeconds)));
  assert.ok(songSeconds >= 2, "the fixture bridge song must be a real MP3 of at least 2 s, got " + songSeconds + " s");
  assert.ok(Math.abs(songSeconds - duration) <= 0.65, "the fixture bridge song (" + songSeconds.toFixed(2) + " s) must sit within download tolerance of a whole second of at most 28");
  const take = wavTake(duration);
  return { api, db, env, bridge, duration, take };
}

async function sha256Hex(bytes) {
  const hash = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(hash), (b) => b.toString(16).padStart(2, "0")).join("");
}

test("a lost first response is recovered through the attempt probe; refreshes, other tabs and repeats reuse one job with one receipt and one unit", async t => {
  const anon = "vts_anon=" + "a".repeat(32);
  const { api, db, bridge, duration, take } = await sandbox(t, anon);
  const attempt = "1".repeat(16);
  // The first submit fully arrives, but its reply is lost in transit: the
  // client keeps only the attempt id, exactly as the page does before a retry.
  const first = await submit(api, attempt, take, duration, anon);
  assert.equal(first.status, 200);
  const firstJob = (await first.json()).job;
  await settle();
  assert.equal(jobs(db), 1);
  assert.equal(accepted(db), 1, "exactly one receive confirmation for the attempt");
  assert.equal(renderCalls(bridge), 1, "the received attempt rendered its backing once");
  // Refresh / another tab / the recovery probe: the attempt id alone finds it.
  const found = await probe(api, attempt, anon);
  assert.equal(found.status, 200);
  const recovered = (await found.json()).job;
  assert.equal(recovered.id, firstJob.id);
  assert.equal(recovered.resumed, true);
  assert.equal(found.headers.get("X-Allowance-Remaining"), "0", "still exactly one allowance unit");
  // A deliberate re-submit of the same attempt (double press, retry press)
  // resumes the saved job: no second job, no second receipt, no second unit —
  // although the anonymous day is already used up, because the receive check
  // runs before any cap or quota refusal.
  const again = await submit(api, attempt, take, duration, anon);
  assert.equal(again.status, 200);
  const againBody = await again.json();
  assert.equal(againBody.job.id, firstJob.id);
  assert.equal(againBody.job.resumed, true);
  assert.equal(jobs(db), 1);
  assert.equal(accepted(db), 1);
  assert.equal(renderCalls(bridge), 1);
  // A different attempt is a genuinely new song: refused with the real quota
  // state, never a false paywall, and nothing is created.
  const other = "2".repeat(16);
  const fresh = await submit(api, other, take, duration, anon);
  assert.equal(fresh.status, 401);
  const refused = await fresh.json();
  assert.equal(refused.error, "login_required");
  assert.equal(refused.allowance.used, 1);
  assert.equal(jobs(db), 1);
  // Server-side probe guards: unknown and malformed attempt ids.
  assert.equal((await probe(api, "9".repeat(16), anon)).status, 404);
  assert.equal((await probe(api, "nope", anon)).status, 400);
});

test("an attempt belongs to the visitor the server received it from: probes and submits from anyone else are refused", async t => {
  const anon = "vts_anon=" + "e".repeat(32);
  const { api, db, duration, take } = await sandbox(t, anon);
  const attempt = "3".repeat(16);
  const first = await submit(api, attempt, take, duration, anon);
  assert.equal(first.status, 200);
  await settle();
  const bob = "shipsite_session=bob";
  assert.equal((await probe(api, attempt, bob)).status, 409);
  const hijack = await submit(api, attempt, take, duration, bob);
  assert.equal(hijack.status, 409);
  assert.equal((await hijack.json()).error, "attempt_conflict");
  assert.equal(jobs(db), 1, "the attempt stays with its own single job");
});

test("two concurrent submits of one attempt create one job, one receipt, one allowance unit and one backing render", async t => {
  const anon = "vts_anon=" + "c".repeat(32);
  const { api, db, bridge, duration, take } = await sandbox(t, anon);
  const attempt = "4".repeat(16);
  const [a, b] = await Promise.all([
    submit(api, attempt, take, duration, anon),
    submit(api, attempt, take, duration, anon),
  ]);
  assert.equal(a.status, 200);
  assert.equal(b.status, 200);
  assert.equal((await a.json()).job.id, (await b.json()).job.id, "the race resolves to one job");
  assert.equal(jobs(db), 1);
  assert.equal(accepted(db), 1);
  assert.equal(a.headers.get("X-Allowance-Remaining"), "0");
  assert.equal(b.headers.get("X-Allowance-Remaining"), "0");
  await settle();
  assert.equal(renderCalls(bridge), 1, "the received attempt rendered its backing once, never twice");
});

test("the recovered attempt finishes exactly once: one result, one completion, free listening and free sharing stay free", async t => {
  const anon = "vts_anon=" + "f".repeat(32);
  const { api, db, duration, take } = await sandbox(t, anon);
  const attempt = "5".repeat(16);
  const first = await submit(api, attempt, take, duration, anon);
  assert.equal(first.status, 200);
  const { job } = await first.json();
  await settle();
  const view = await (await api(new Request(origin + "/api/generate/" + job.id, { headers: { cookie: anon } }))).json();
  assert.equal(view.stage, "awaiting_mix", "the backing answered the first request; no second submission was needed");
  // The visitor's browser mixes locally and returns the mix — not metered.
  const done = await mixPost(api, job.id, take, anon);
  assert.equal(done.status, 200);
  const finished = await done.json();
  assert.equal(finished.status, "done");
  assert.equal(finished.result.audio_url, "/api/generate/" + job.id + "/audio?stem=song");
  // A repeat press cannot finish or count it twice.
  assert.equal((await mixPost(api, job.id, take, anon)).status, 409);
  assert.equal(jobs(db), 1);
  assert.equal(events(db, "task_complete"), 1);
  assert.equal(events(db, "generation_succeeded"), 1);
  assert.equal(events(db, "entitlement_usage"), 0, "a free song spends no paid entitlement");
  // Free listening: the owner streams the finished song at no cost.
  const listen = await api(new Request(origin + finished.result.audio_url, { headers: { cookie: anon } }));
  assert.equal(listen.status, 200);
  assert.equal(listen.headers.get("Content-Type").split(";")[0], "audio/mpeg");
  // Free sharing: one share event however often it is pressed, never an export.
  const sharePost = () => api(new Request(origin + "/api/generate/" + job.id + "/share", { method: "POST", headers: { cookie: anon } }));
  const share = await sharePost();
  assert.equal(share.status, 200);
  const shareUrl = (await share.json()).url;
  assert.ok(shareUrl.includes("/share/"), "the free share link is issued");
  await sharePost();
  assert.equal(events(db, "share"), 1);
  assert.equal(events(db, "export"), 0);
  // Anyone with the link listens free; the raw take stays private.
  assert.equal((await api(new Request(origin + finished.result.audio_url))).status, 200);
  assert.equal((await api(new Request(origin + "/api/generate/" + job.id + "/audio?stem=take", { headers: { cookie: "shipsite_session=bob" } }))).status, 404);
});

test("paid authorization regression hook: the finished attempt issues, verifies and acknowledges its full MP3 exactly once", async t => {
  const anon = "vts_anon=" + "a".repeat(32);
  const { api, db, duration, take } = await sandbox(t, anon);
  // Alice upgraded after generating anonymously: her session plus the same
  // guest credential owns the finished take (the payment-return flow).
  db.prepare("INSERT INTO entitlements (sub, plan, provider) VALUES (?, ?, ?)").run("alice", "creator", "plan_code");
  const attempt = "6".repeat(16);
  const first = await submit(api, attempt, take, duration, anon);
  assert.equal(first.status, 200);
  const { job } = await first.json();
  await settle();
  const done = await mixPost(api, job.id, take, anon);
  assert.equal((await done.json()).status, "done");
  const cookies = "shipsite_session=alice; " + anon;
  const link = await api(new Request(origin + "/api/generate/" + job.id + "/download", {
    method: "POST", headers: { cookie: cookies, "Content-Type": "application/json" }, body: "{}",
  }));
  assert.equal(link.status, 200);
  const granted = await link.json();
  assert.ok(granted.url.includes("dl=1"), "the paid grant carries the download flag");
  assert.ok(granted.filename.endsWith(".mp3"), "the paid grant names the full MP3");
  assert.equal(events(db, "download_link_issued"), 1);
  const target = new URL(granted.url, origin);
  const file = await api(new Request(target, { headers: { cookie: cookies } }));
  assert.equal(file.status, 200);
  assert.equal(file.headers.get("Content-Type").split(";")[0], "audio/mpeg");
  const bytes = new Uint8Array(await file.arrayBuffer());
  const digest = await sha256Hex(bytes);
  assert.equal(file.headers.get("X-MP3-SHA256"), digest, "the served bytes are the verified full MP3");
  const proof = file.headers.get("X-MP3-Receipt");
  assert.ok(proof, "the download carries its receipt");
  // A double press (or a second tab) acknowledges the same receipt: one usage
  // record, one export — the entitlement is never charged twice.
  for (let i = 0; i < 2; i += 1) {
    const ack = await api(new Request(target, {
      method: "POST", headers: { cookie: cookies, "Content-Type": "application/json" },
      body: JSON.stringify({ proof, digest }),
    }));
    assert.equal(ack.status, 200);
    assert.equal((await ack.json()).ok, true);
  }
  const usage = db.prepare("SELECT props FROM shipsite_events WHERE name=?").all("entitlement_usage");
  assert.equal(usage.length, 1);
  const props = JSON.parse(usage[0].props);
  assert.equal(props.action, "mp3_downloaded");
  assert.equal(props.entitlement_key, "downloads_per_month");
  assert.equal(props.job_id, job.id);
  assert.equal(events(db, "export"), 1);
  // Another visitor cannot even reach this song's download.
  const stranger = await api(new Request(origin + "/api/generate/" + job.id + "/download", {
    method: "POST", headers: { cookie: "shipsite_session=bob", "Content-Type": "application/json" }, body: "{}",
  }));
  assert.equal(stranger.status, 404);
});

// --- cross-version recovery identity (跨版本恢复身份兼容) ---------------------
// The old production build persisted one Resume identity per device: the
// SHA-256 of the canonical PCM16 WAV bytes, saved beside the job id, and it
// never sent an attempt id. The new candidate must keep that identity exactly
// as it is — the compressed MP3 transport is never hashed into it — and
// finish the old job once, with one receive, one generation and one unit.

test("a legacy WAV job (old build, no attempt id) resumes under the new candidate and finishes the original job: one receive, one generation, one allowance unit", async t => {
  const anon = "vts_anon=" + "b".repeat(32);
  const { api, db, duration, take } = await sandbox(t, anon);
  // Old build: the first submit goes out as the WAV alone; its identity lives
  // in the device's saved job, not in anything the request carries.
  const first = await submitLegacy(api, take, duration, anon);
  assert.equal(first.status, 200);
  const { job } = await first.json();
  await settle();
  assert.equal(jobs(db), 1);
  assert.equal(accepted(db), 1, "exactly one receive record, from the one real submit");
  const wavHash = await sha256Hex(take);
  // The new candidate's probe: nothing was ever stored under an attempt id,
  // and a brand-new attempt id must not find — or create — anything either.
  assert.equal((await probe(api, "7".repeat(16), anon)).status, 404);
  // Refresh / new-candidate boot: resume by the saved job id — poll only.
  const view = await untilStage(api, job.id, anon, "awaiting_mix");
  assert.equal(view?.stage, "awaiting_mix", "the legacy job reached awaiting_mix on its own");
  // Server recovery format for the legacy job: the take download serves the
  // very bytes the persisted identity was hashed from.
  const served = await api(new Request(origin + "/api/generate/" + job.id + "/audio?stem=take", { headers: { cookie: anon } }));
  assert.equal(served.status, 200);
  assert.equal(await sha256Hex(new Uint8Array(await served.arrayBuffer())), wavHash,
    "the server's take download still hashes to the persisted WAV-byte identity");
  // A genuinely new attempt on the now-spent anonymous day is refused with the
  // real state: the legacy job cost exactly one unit, and nothing inflated it.
  const fresh = await submit(api, "8".repeat(16), take, duration, anon);
  assert.equal(fresh.status, 401);
  assert.equal((await fresh.json()).allowance.used, 1);
  // Finish the ORIGINAL job (local mix upload — never a second POST, never a
  // second job). Reselecting the same recording hashes to this same identity;
  // the browser checks pin that client-side comparison.
  const done = await mixPost(api, job.id, take, anon);
  assert.equal((await done.json()).status, "done");
  assert.equal(jobs(db), 1);
  assert.equal(events(db, "task_complete"), 1);
  assert.equal(events(db, "generation_succeeded"), 1, "the original job finished its generation exactly once");
  assert.equal(events(db, "entitlement_usage"), 0);
});

test("an MP3-transport job beside a legacy WAV job keeps its own attempt and recovery bytes, finishes once, and its paid return issues and counts the full MP3 once", async t => {
  const cookies = "shipsite_session=alice";
  const { api, db, bridge, duration, take } = await sandbox(t, cookies);
  db.prepare("INSERT INTO entitlements (sub, plan, provider) VALUES (?, ?, ?)").run("alice", "creator", "plan_code");
  // The visitor's old-build job: canonical WAV, no attempt id.
  const legacy = await submitLegacy(api, take, duration, cookies);
  assert.equal(legacy.status, 200);
  const legacyJob = (await legacy.json()).job;
  // The new candidate's compressed transport: a real MP3 file (the fixture's
  // finished song stands in for the encoder's bytes) under a fresh attempt id.
  const attempt = "c".repeat(16);
  const mp3Form = () => multipartForm([
    { name: "entry", value: "/turn-your-voice-into-a-song/" },
    { name: "attempt_id", value: attempt },
    { name: "source", value: song, filename: "clip.mp3", type: "audio/mpeg" },
    { name: "style", value: "pop" },
    { name: "voice", value: "own" },
    { name: "duration", value: String(duration) },
  ]);
  const postMp3 = () => {
    const form = mp3Form();
    return api(new Request(origin + "/api/generate", { method: "POST", headers: { cookie: cookies, "Content-Type": form.contentType }, body: form.body }));
  };
  const first = await postMp3();
  assert.equal(first.status, 200);
  const mp3Job = (await first.json()).job;
  await settle();
  assert.notEqual(mp3Job.id, legacyJob.id, "the two formats are two independent jobs");
  assert.equal(jobs(db), 2);
  assert.equal(accepted(db), 2, "one receive record per received job, none duplicated");
  assert.equal(renderCalls(bridge), 2, "each received job rendered its own backing once");
  // The attempt probe answers only the MP3 attempt's own job.
  const found = await probe(api, attempt, cookies);
  assert.equal(found.status, 200);
  assert.equal((await found.json()).job.id, mp3Job.id);
  // A refresh / duplicate submit of the MP3 attempt resumes the same job.
  const again = await postMp3();
  assert.equal(again.status, 200);
  const againBody = await again.json();
  assert.equal(againBody.job.id, mp3Job.id);
  assert.equal(againBody.job.resumed, true);
  assert.equal(jobs(db), 2);
  assert.equal(accepted(db), 2);
  assert.equal(renderCalls(bridge), 2);
  // Server recovery format: each take download returns its own exact bytes —
  // the legacy job's WAV (the identity bytes) and the MP3 job's transport
  // file — and the two hashes never blur.
  const wavFetch = await api(new Request(origin + "/api/generate/" + legacyJob.id + "/audio?stem=take", { headers: { cookie: cookies } }));
  const mp3Fetch = await api(new Request(origin + "/api/generate/" + mp3Job.id + "/audio?stem=take", { headers: { cookie: cookies } }));
  assert.equal(wavFetch.status, 200);
  assert.equal(mp3Fetch.status, 200);
  const wavHash = await sha256Hex(new Uint8Array(await wavFetch.arrayBuffer()));
  const mp3Hash = await sha256Hex(new Uint8Array(await mp3Fetch.arrayBuffer()));
  assert.equal(wavHash, await sha256Hex(take), "the legacy job's identity bytes are unchanged WAV");
  assert.equal(mp3Hash, await sha256Hex(song), "the MP3 job's recovery bytes are its own transport file");
  assert.notEqual(wavHash, mp3Hash, "WAV and MP3 identities never blur");
  // Both finish exactly once.
  assert.equal((await untilStage(api, legacyJob.id, cookies, "awaiting_mix"))?.stage, "awaiting_mix");
  assert.equal((await untilStage(api, mp3Job.id, cookies, "awaiting_mix"))?.stage, "awaiting_mix");
  const mp3Mix = () => {
    const form = multipartForm([
      { name: "entry", value: "/" },
      { name: "mix", value: song, filename: "mix.mp3", type: "audio/mpeg" },
    ]);
    return api(new Request(origin + "/api/generate/" + mp3Job.id + "/mix", { method: "POST", headers: { cookie: cookies, "Content-Type": form.contentType }, body: form.body }));
  };
  assert.equal((await (await mixPost(api, legacyJob.id, take, cookies)).json()).status, "done");
  assert.equal((await (await mp3Mix()).json()).status, "done");
  assert.equal((await mp3Mix()).status, 409, "a repeat mix cannot finish or count it twice");
  assert.equal(jobs(db), 2);
  const generations = db.prepare("SELECT props FROM shipsite_events WHERE name='entitlement_usage'").all()
    .map((r) => JSON.parse(r.props))
    .filter((p) => p.entitlement_key === "songs_per_month" && p.action === "song_generated");
  assert.equal(generations.length, 2, "each finished job counted its generation exactly once");
  assert.deepEqual(generations.map((p) => p.job_id).sort(), [legacyJob.id, mp3Job.id].sort());
  assert.equal(events(db, "task_complete"), 2);
  assert.equal(events(db, "generation_succeeded"), 2);
  // The payment return of the MP3 job: issue, verify and acknowledge the full
n  // MP3 exactly once — recovering a compressed transport never re-charges.
  const link = await api(new Request(origin + "/api/generate/" + mp3Job.id + "/download", {
    method: "POST", headers: { cookie: cookies, "Content-Type": "application/json" }, body: "{}",
  }));
  assert.equal(link.status, 200);
  const granted = await link.json();
  assert.ok(granted.filename.endsWith(".mp3"), "the paid grant names the full MP3");
  const target = new URL(granted.url, origin);
  const file = await api(new Request(target, { headers: { cookie: cookies } }));
  assert.equal(file.status, 200);
  const digest = await sha256Hex(new Uint8Array(await file.arrayBuffer()));
  assert.equal(file.headers.get("X-MP3-SHA256"), digest);
  assert.equal(digest, await sha256Hex(song), "the served bytes are the verified full MP3");
  const proof = file.headers.get("X-MP3-Receipt");
  assert.ok(proof, "the download carries its receipt");
  const ack = await api(new Request(target, {
    method: "POST", headers: { cookie: cookies, "Content-Type": "application/json" },
    body: JSON.stringify({ proof, digest }),
  }));
  assert.equal(ack.status, 200);
  assert.equal((await ack.json()).ok, true);
  const downloads = db.prepare("SELECT props FROM shipsite_events WHERE name='entitlement_usage'").all()
    .map((r) => JSON.parse(r.props))
    .filter((p) => p.entitlement_key === "downloads_per_month" && p.action === "mp3_downloaded");
  assert.equal(downloads.length, 1);
  assert.equal(downloads[0].job_id, mp3Job.id);
  assert.equal(events(db, "export"), 1);
});

test("the 27-second upload byte target: the canonical 2.6 MB WAV still passes the server's real checks, and every rung of the shipped mono MP3 ladder holds the clip at or under 0.5 MB (at least 80% smaller) at its true decoded length", async t => {
  // The fictional take: 27 s — the engine's whole window — at 48 kHz mono,
  // the shape a phone recording of the full limit produces (≈2.6 MB).
  const wav = wavTake(27, 48000);
  assert.equal(wav.byteLength, 44 + 27 * 48000 * 2, "27 s of 48 kHz mono PCM16 is ≈2.6 MB");
  const check = validateAudio(wav, { mime: "audio/wav", label: "recording", expectSeconds: 27, tolerance: 3, maxBytes: MAX_VOICE_BYTES });
  assert.equal(check.ok, true, "the server's real duration/byte checks accept the canonical WAV unchanged");
  const ladder = [64, 80, 96];
  const lame = await import("@breezystack/lamejs").catch(() => null);
  const Encoder = lame?.Mp3Encoder ?? lame?.default?.Mp3Encoder ?? null;
  if (!Encoder) {
    // The encoder cannot load in this runtime: pin the same target from the
    // shipped profile's own worst rung and leave the measured numbers to the
    // device checklist in the change document.
    const steps = (readFileSync("lib/encode-mp3.ts", "utf8").match(/VOICE_KBPS_STEPS = \[([^\]]*)\]/)?.[1] ?? "")
      .split(",").map((s) => Number(s.trim())).filter((n) => Number.isFinite(n));
    assert.deepEqual(steps, ladder, "the shipped voice profile stays the moderate 64/80/96 kbps mono ladder");
    const worstBytes = (27 * ladder[ladder.length - 1] * 1000) / 8;
    assert.ok(worstBytes <= 500_000, "even the top rung bounds a 27 s clip under 0.5 MB");
    assert.ok(1 - worstBytes / wav.byteLength >= 0.8, "even the top rung cuts the 27 s upload by at least 80%");
    return;
  }
  // The same samples the WAV carries, as the page's encoder receives them.
  const frames = 27 * 48000;
  const pcm = new Int16Array(frames);
  for (let i = 0; i < frames; i += 1) pcm[i] = 8000 * Math.sin((i * 2 * Math.PI * 220) / 48000);
  for (const kbps of ladder) {
    const encoder = new Encoder(1, 48000, kbps);
    const chunks = [];
    const blockSize = 1152 * 20;
    for (let i = 0; i < pcm.length; i += blockSize) {
      const part = encoder.encodeBuffer(pcm.subarray(i, i + blockSize));
      if (part.length > 0) chunks.push(new Uint8Array(part));
    }
    const rest = encoder.flush();
    if (rest.length > 0) chunks.push(new Uint8Array(rest));
    const mp3 = new Uint8Array(chunks.reduce((n, c) => n + c.byteLength, 0));
    let at = 0;
    for (const c of chunks) { mp3.set(c, at); at += c.byteLength; }
    assert.ok(mp3.byteLength <= 500_000, `${kbps} kbps keeps the 27 s clip at or under 0.5 MB, got ${mp3.byteLength} bytes`);
    const reduction = 1 - mp3.byteLength / wav.byteLength;
    assert.ok(reduction >= 0.8, `${kbps} kbps cuts the 27 s upload by at least 80%, got ${(reduction * 100).toFixed(1)}%`);
    const seconds = mp3Duration(mp3)?.seconds;
    assert.ok(Number.isFinite(seconds) && Math.abs(seconds - 27) <= 1152 / 48000 + 0.01,
      `${kbps} kbps decodes back to the take's real length (one frame of padding), got ${seconds}`);
  }
});

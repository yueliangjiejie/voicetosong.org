import test from "node:test";
import assert from "node:assert/strict";
import { fixture, origin, song } from "./gift-fixture.mjs";
import { mp3Duration } from "../backend/validate.mjs";
import { recordHealth } from "../backend/health.mjs";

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
// attempt conversation.

const songSeconds = mp3Duration(song)?.seconds ?? 0;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// The backing step runs detached from its request; one macrotask lets that
// detached microtask chain drain before the database is read again.
const settle = () => sleep(25);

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
  { name: "attempt_id", value: attempt },
  { name: "source", value: take, filename: "clip.wav", type: "audio/wav" },
  { name: "style", value: "pop" },
  { name: "voice", value: "own" },
  { name: "duration", value: String(duration) },
];

const submit = (api, attempt, take, duration, cookie) => {
  const { body, contentType } = multipartForm(takeForm(attempt, take, duration));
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

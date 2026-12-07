import { audioStore } from "./audio.mjs";
// Every /api route the pages call. Execution runs on the site's own Worker:
// metering, provider calls, storage and plan checks all happen here, never in
// the visitor's browser. Provider file_urls die after ~1h, so every artifact
// lands in R2 as soon as it exists.
import tiers from "./tiers.json";
import { musicfyConfigured, musicfyKeyState, generateBacking, convertVoice, fetchAudio, listVoices } from "./musicfy.mjs";
import { STYLES } from "./styles.mjs";
import { MAGENTA_TRIAL_MAX_SECONDS, generateMagentaBacking, magentaConfigured } from "./magenta.mjs";
import {
  json,
  html,
  randomToken,
  ownerContext,
  anonCookie,
  allowanceFor,
  allowanceHeaders,
  periodWindow,
  putAudio,
  recordEvent,
  signDownload,
  verifyDownload,
  sha256Hex,
} from "./store.mjs";
import * as auth from "./auth.mjs";
import * as pay from "./pay.mjs";

// Whole-site daily cap on free generations (cost guard). Generous; the point
// is an abuse stop, not a ration.
const SITE_DAILY_CAP = Number(200);

// Provider calls run detached from the request that started them (their fetch
// keeps running inside this isolate). A poll restarts a job whose isolate died.
const inflight = new Map();

function upgradeInfo(tierId) {
  const t = tiers[tierId];
  if (!t) return null;
  return {
    tier: t.id,
    name: t.name,
    price_usd: t.price_usd ?? null,
    limit: t.limits?.songs_per_month ?? null,
    period: "month",
  };
}

function bestUpgrade(plan) {
  return plan === "studio" ? "studio" : "creator";
}

async function getJob(env, id) {
  if (!/^[a-f0-9]{8,32}$/.test(id)) return null;
  return env.DB.prepare(
    "SELECT * FROM jobs WHERE id = ?",
  )
    .bind(id)
    .first();
}

function utcDayStart() {
  const now = new Date();
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate())).toISOString();
}

// --- generation -------------------------------------------------------------

const STALE_MS = 9 * 60 * 1000; // under the client's 10-minute wait
const MAX_RESTARTS = 4; // relaunches of a dead step before the deadline
const HOLD_MS = 90 * 1000; // how long a status request keeps a running step alive
// A step nobody finished within STALE_MS is dead.
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function startBacking(env, job) {
  const key = `backing:${job.id}`;
  if (inflight.has(key)) return inflight.get(key);
  const p = (async () => {
    const backingSeconds = Math.max(10, Math.ceil((job.voiceDuration ?? 30) + 2));
    // Trial backing behind an authenticated bridge. Only short takes qualify;
    // anything longer, or any take when the bridge is not configured, uses the
    // provider exactly as before. A bridge that fails or accepts without
    // delivering bytes fails closed: no artifact, job error, nothing to play.
    let bytes;
    if (magentaConfigured(env) && backingSeconds <= MAGENTA_TRIAL_MAX_SECONDS) {
      bytes = await generateMagentaBacking(env, { jobId: job.id, style: job.style, duration: backingSeconds });
      if (!bytes) throw new Error("backing_unavailable");
    } else {
      const url = await generateBacking(env, { style: job.style, duration: backingSeconds });
      bytes = await fetchAudio(url);
    }
    await putAudio(env, `jobs/${job.id}/backing.mp3`, bytes, "audio/mpeg");
    await env.DB.prepare("UPDATE jobs SET stage = 'awaiting_mix', backing_key = ? WHERE id = ? AND stage = 'backing_pending'")
      .bind(`jobs/${job.id}/backing.mp3`, job.id)
      .run();
  })()
    .catch(async (err) => {
      console.error("backing_failed", job.id, err?.message ?? err);
      await recordEvent(env, "task_error", "/", { job_id: job.id, reason: String(err?.message ?? "generation_failed").slice(0, 80), operation: "backing" });
      await env.DB.prepare("UPDATE jobs SET status = 'error', error = ? WHERE id = ? AND stage = 'backing_pending'")
        .bind(String(err?.message ?? "generation_failed").slice(0, 200), job.id)
        .run();
    })
    .finally(() => inflight.delete(key));
  inflight.set(key, p);
  return p;
}

async function startConvert(env, job) {
  const key = `convert:${job.id}`;
  if (inflight.has(key)) return inflight.get(key);
  const p = (async () => {
    const obj = await audioStore(env).get(`jobs/${job.id}/mix.mp3`);
    if (!obj) throw new Error("mix_missing");
    const blob = new Blob([await obj.arrayBuffer()], { type: "audio/mpeg" });
    const url = await convertVoice(env, { audio: blob, filename: `voicetosong-${job.id}.mp3`, voiceId: job.voiceId });
    const bytes = await fetchAudio(url);
    await putAudio(env, `jobs/${job.id}/song.mp3`, bytes, "audio/mpeg");
    await env.DB.prepare("UPDATE jobs SET stage = 'done', status = 'done', song_key = ?, completed_at = ? WHERE id = ? AND stage = 'converting_pending'")
      .bind(`jobs/${job.id}/song.mp3`, new Date().toISOString(), job.id)
      .run();
    await recordEvent(env, "task_complete", "/", { job_id: job.id, style: job.style, voice: "library" });
  })()
    .catch(async (err) => {
      console.error("convert_failed", job.id, err?.message ?? err);
      await recordEvent(env, "task_error", "/", { job_id: job.id, reason: String(err?.message ?? "generation_failed").slice(0, 80), operation: "convert" });
      await env.DB.prepare("UPDATE jobs SET status = 'error', error = ? WHERE id = ? AND stage = 'converting_pending'")
        .bind(String(err?.message ?? "generation_failed").slice(0, 200), job.id)
        .run();
    })
    .finally(() => inflight.delete(key));
  inflight.set(key, p);
  return p;
}

// A step is kept alive by the Worker after the response answers; without this
// the isolate could drop it between polls, which left jobs stuck.
function keepAlive(execCtx, step) {
  if (step && typeof step.catch === "function") execCtx?.waitUntil?.(step.catch(() => {}));
}

async function generate(request, env, url, execCtx) {
  if (!musicfyConfigured(env) && !magentaConfigured(env)) return json({ error: "api_key_missing" }, 503);
  const ctx = await ownerContext(env, request);
  const newAnon = ctx.kind === "anon" && !ctx.anonId;
  if (newAnon) {
    ctx.anonId = randomToken(16);
    ctx.ownerKey = `anon:${ctx.anonId}`;
  }
  const newCookieHeader = newAnon ? anonCookie(ctx.anonId) : null;

  const capRow = await env.DB.prepare("SELECT COUNT(*) AS n FROM jobs WHERE created_at >= ?")
    .bind(utcDayStart())
    .first()
    .catch(() => null);
  if (capRow && capRow.n >= SITE_DAILY_CAP) {
    const win = periodWindow("anonymous");
    return json(
      { error: "site_daily_cap", resets_at: win.resetsAt, upgrade: pay.salesOpen() ? upgradeInfo("creator") : null },
      429,
      newCookieHeader ? { "Set-Cookie": newCookieHeader } : {},
    );
  }

  const allowance = await allowanceFor(env, ctx);
  if (!allowance) return json({ error: "quota_unavailable" }, 503, newCookieHeader ? { "Set-Cookie": newCookieHeader } : {});
  if (allowance.remaining <= 0) {
    if (ctx.kind === "anon") {
      return json(
        { error: "login_required", allowance, sign_in: { tier: "signed_in", limit: 30, period: "month" } },
        401,
        { "Set-Cookie": anonCookie(ctx.anonId) },
      );
    }
    return json({ error: "quota_exhausted", allowance, upgrade: pay.salesOpen() ? upgradeInfo(bestUpgrade(ctx.plan)) : null }, 402);
  }

  let form;
  try {
    form = await request.formData();
  } catch {
    return json({ error: "bad_request" }, 400);
  }
  const file = form.get("source");
  const style = String(form.get("style") ?? "");
  const voice = String(form.get("voice") ?? "own");
  const planCode = String(form.get("plan_code") ?? "").trim().slice(0, 80);
  const duration = Math.min(480, Math.max(1, Number(form.get("duration")) || 0));
  if (!(file instanceof File) || file.size === 0) return json({ error: "missing_voice" }, 400);
  if (!STYLES.includes(style)) return json({ error: "bad_style" }, 400);
  if (!duration) return json({ error: "missing_duration" }, 400);
  if (!["own", "library"].includes(voice)) return json({ error: "bad_voice" }, 400);

  const uploadLimit = (tiers[ctx.plan] ?? tiers.free).limits.upload_length_seconds ?? 180;
  const songDuration = Math.min(duration, uploadLimit);
  // Without the provider key only the short trial path could make a song; a
  // longer take is refused here instead of failing later as a half-made job.
  if (!musicfyConfigured(env) && songDuration + 2 > MAGENTA_TRIAL_MAX_SECONDS) {
    return json({ error: "magenta_trial_duration_limit" }, 400, newCookieHeader ? { "Set-Cookie": newCookieHeader } : {});
  }
  const id = randomToken(12);
  const voiceKey = `jobs/${id}/voice`;
  await putAudio(env, voiceKey, await file.arrayBuffer(), file.type || "application/octet-stream");
  await env.DB.prepare(
    "INSERT INTO jobs (id, owner_key, email, style, voice, plan_code, status, stage, voice_key, voice_mime, voice_bytes, voice_duration, duration_seconds, created_at) VALUES (?, ?, ?, ?, ?, ?, 'working', 'backing_pending', ?, ?, ?, ?, ?, ?)",
  )
    .bind(id, ctx.ownerKey, ctx.email ?? null, style, voice, planCode || null, voiceKey, file.type || null, file.size, duration, songDuration, new Date().toISOString())
    .run();

  keepAlive(execCtx, startBacking(env, { id, style, voiceDuration: songDuration }));
  const fresh = await allowanceFor(env, ctx);
  const headers = {};
  if (newCookieHeader) headers["Set-Cookie"] = newCookieHeader;
  Object.assign(headers, allowanceHeaders(fresh ?? allowance, ctx.plan));
  return json({ job: { id, status: "working", stage: "backing_pending" } }, 200, headers);
}

// --- poll -------------------------------------------------------------------

async function restartIfNeeded(env, job, execCtx) {
  if (job.status !== "working") return job;
  const running = inflight.get(`backing:${job.id}`) ?? inflight.get(`convert:${job.id}`);
  // A step already running is attached to THIS request as well: the Worker
  // keeps a step alive only while a request is waiting on it.
  if (running) {
    await Promise.race([running, sleep(HOLD_MS)]);
    return getJob(env, job.id);
  }
  const ageMs = Date.now() - Date.parse(job.created_at);
  // A short backing on the trial bridge is polled again sooner than a provider
  // job; every other stage keeps its own timing.
  const shortMagentaBacking = magentaConfigured(env) && job.stage === "backing_pending" && (job.duration_seconds ?? 30) + 2 <= MAGENTA_TRIAL_MAX_SECONDS;
  const stale = job.stage === "backing_pending" ? ageMs > (shortMagentaBacking ? 5000 : 45000) : job.stage === "converting_pending" ? ageMs > 45000 : false;
  // The whole job has a wall-clock deadline: after it the visitor gets a
  // plain error to retry from, never a silent stall.
  if (ageMs > STALE_MS) {
    await env.DB.prepare("UPDATE jobs SET status = 'error', error = 'generation_timed_out' WHERE id = ? AND status = 'working'").bind(job.id).run();
    await recordEvent(env, "task_error", "/", { job_id: job.id, reason: "generation_timed_out", operation: job.stage });
    return getJob(env, job.id);
  }
  // After MAX_RESTARTS relaunches the deadline decides, so a step running in
  // another isolate is never started twice more.
  if (!stale || job.attempts >= MAX_RESTARTS) return job;
  const upd = await env.DB.prepare("UPDATE jobs SET attempts = attempts + 1 WHERE id = ? AND attempts = ? AND status = 'working'")
    .bind(job.id, job.attempts)
    .run();
  if (upd.meta.changes !== 1) return job;
  const next = { ...job, attempts: job.attempts + 1 };
  // The step is driven to completion inside THIS request: a Worker drops
  // detached work when the isolate recycles, which is what left jobs stuck.
  let step;
  if (job.stage === "backing_pending") {
    step = startBacking(env, { id: job.id, style: job.style, voiceDuration: job.duration_seconds ?? 30 });
  } else if (job.stage === "converting_pending") {
    step = startConvert(env, { id: job.id, style: job.style, voiceId: job.voice?.startsWith("lib:") ? job.voice.slice(4) : "" });
  }
  if (step) {
    keepAlive(execCtx, step);
    await Promise.race([step, sleep(HOLD_MS)]).catch(() => {});
    return getJob(env, job.id);
  }
  return next;
}

const PUBLIC_VOICE_LABELS = {
  own: "My own voice",
  cartoon: "Cartoon",
  monster: "Monster",
  crooner: "Crooner",
};

function publicVoiceLabel(voice) {
  const id = String(voice || "own").replace(/^lib:/, "");
  return PUBLIC_VOICE_LABELS[id] ?? "A library voice";
}

async function jobStatus(request, env, url, id, execCtx) {
  let job = await getJob(env, id);
  if (!job) return json({ error: "not_found" }, 404);
  const ctx = await ownerContext(env, request);
  const mine = ctx.ownerKey === job.owner_key;
  if (!mine && !job.shared) return json({ error: "not_found" }, 404);
  if (mine) job = await restartIfNeeded(env, job, execCtx);
  const result =
    job.status === "done"
      ? { style: job.style, duration_seconds: job.duration_seconds, audio_url: `/api/generate/${id}/audio?stem=song` }
      : null;
  // The shared page names the voice, the style, the length and the date, so the
  // public payload carries the same four facts (nothing about the uploader).
  const facts = { voice: publicVoiceLabel(job.voice), created_at: job.created_at ?? null };
  const payload = mine
    ? { id, status: job.status, stage: job.stage, error: job.error ?? null, result, ...facts }
    : { id, status: job.status, shared: true, result, ...facts };
  const headers = {};
  if (mine) {
    const a = await allowanceFor(env, ctx);
    if (a) Object.assign(headers, allowanceHeaders(a, ctx.plan));
  }
  return json(payload, 200, headers);
}

// --- mix upload (the browser returns its mix; not metered) -------------------

async function mix(request, env, url, id, execCtx) {
  const job = await getJob(env, id);
  if (!job) return json({ error: "not_found" }, 404);
  const ctx = await ownerContext(env, request);
  if (ctx.ownerKey !== job.owner_key) return json({ error: "not_found" }, 404);
  if (job.status !== "working" || !["awaiting_mix", "converting_pending"].includes(job.stage)) {
    return json({ error: "bad_stage", stage: job.stage }, 409);
  }
  let form;
  try {
    form = await request.formData();
  } catch {
    return json({ error: "bad_request" }, 400);
  }
  const file = form.get("mix");
  if (!(file instanceof File) || file.size === 0) return json({ error: "missing_mix" }, 400);
  const duration = Math.min(480, Math.max(1, Number(form.get("duration")) || job.duration_seconds || 0));
  const mixKey = `jobs/${id}/mix.mp3`;
  await putAudio(env, mixKey, await file.arrayBuffer(), "audio/mpeg");
  if (job.voice === "own") {
    await env.DB.prepare("UPDATE jobs SET stage = 'done', status = 'done', mix_key = ?, song_key = ?, duration_seconds = ?, completed_at = ? WHERE id = ?")
      .bind(mixKey, mixKey, duration, new Date().toISOString(), id)
      .run();
    await recordEvent(env, "task_complete", "/", { job_id: id, style: job.style, voice: "own" });
    return json({
      status: "done",
      stage: "done",
      result: { style: job.style, duration_seconds: duration, audio_url: `/api/generate/${id}/audio?stem=song` },
    });
  }
  await env.DB.prepare("UPDATE jobs SET stage = 'converting_pending', mix_key = ?, duration_seconds = ? WHERE id = ?")
    .bind(mixKey, duration, id)
    .run();
  keepAlive(execCtx, startConvert(env, { id, style: job.style, voiceId: job.voice?.startsWith("lib:") ? job.voice.slice(4) : "" }));
  return json({ status: "working", stage: "converting_pending" });
}

// --- audio streaming ---------------------------------------------------------

function parseRange(header, size) {
  const m = /^bytes=(\d*)-(\d*)$/.exec(header ?? "");
  if (!m) return null;
  let start = m[1] === "" ? null : Number(m[1]);
  let end = m[2] === "" ? null : Number(m[2]);
  if (start === null && end !== null) {
    start = Math.max(0, size - end);
    end = size - 1;
  } else if (start === null) {
    return null;
  } else if (end === null || end >= size) {
    end = size - 1;
  }
  if (start > end || start >= size) return null;
  return { offset: start, length: end - start + 1 };
}

async function audio(request, env, url, id) {
  const stem = url.searchParams.get("stem") ?? "song";
  if (!["backing", "song", "mix"].includes(stem)) return json({ error: "bad_stem" }, 400);
  const job = await getJob(env, id);
  if (!job) return json({ error: "not_found" }, 404);
  const exp = url.searchParams.get("exp");
  const sig = url.searchParams.get("sig");
  const dl = url.searchParams.get("dl") === "1";
  const ctx = await ownerContext(env, request);
  const mine = ctx.ownerKey === job.owner_key;
  const signedOk = exp ? await verifyDownload(env, id, exp, sig, dl) : false;
  const publicListen = job.shared === 1 && stem === "song" && !dl;
  if (!mine && !signedOk && !publicListen) return json({ error: "not_found" }, 404);
  const key = { backing: job.backing_key, mix: job.mix_key, song: job.song_key ?? job.mix_key }[stem];
  if (!key) return json({ error: "not_ready" }, 409);
  const obj = await audioStore(env).get(key);
  if (!obj) return json({ error: "not_found" }, 404);
  const headers = {
    "Content-Type": obj.httpMetadata?.contentType ?? "audio/mpeg",
    "Cache-Control": "private, no-store",
    "Accept-Ranges": "bytes",
  };
  if (dl) headers["Content-Disposition"] = `attachment; filename="voicetosong-${job.style}-${id}.mp3"`;
  const range = parseRange(request.headers.get("range"), obj.size);
  if (range) {
    const slice = await audioStore(env).get(key, { range });
    if (!slice) return new Response(obj.body, { status: 200, headers });
    headers["Content-Range"] = `bytes ${range.offset}-${range.offset + range.length - 1}/${obj.size}`;
    headers["Content-Length"] = String(range.length);
    return new Response(slice.body, { status: 206, headers });
  }
  headers["Content-Length"] = String(obj.size);
  return new Response(obj.body, { status: 200, headers });
}

// --- download (plan-verified, short-lived signed link) -----------------------

async function download(request, env, url, id) {
  if (typeof env.DOWNLOAD_SIGNING_KEY !== "string" || env.DOWNLOAD_SIGNING_KEY.length < 32) {
    return json({ error: "download_unavailable", message: "MP3 downloads are temporarily unavailable. Please try again later." }, 503);
  }
  const job = await getJob(env, id);
  if (!job) return json({ error: "not_found" }, 404);
  const ctx = await ownerContext(env, request);
  if (ctx.ownerKey !== job.owner_key) return json({ error: "not_found" }, 404);
  if (job.status !== "done" || !job.song_key) return json({ error: "not_ready" }, 409);
  let body = {};
  try {
    body = await request.json();
  } catch {
    body = {};
  }
  const code = typeof body?.code === "string" ? body.code.trim().slice(0, 80) : "";
  if (code) {
    const row = await env.DB.prepare("SELECT tier FROM plan_codes WHERE code = ? AND redeemed_by IS NULL").bind(code).first();
    if (row) {
      const now = new Date().toISOString();
      await env.DB.prepare("UPDATE plan_codes SET redeemed_by = ?, redeemed_at = ? WHERE code = ?").bind(ctx.ownerKey, now, code).run();
      await env.DB.prepare(
        "INSERT INTO entitlements (sub, email, plan, provider, updated_at) VALUES (?, ?, ?, 'plan_code', ?) ON CONFLICT(sub) DO UPDATE SET plan = excluded.plan, updated_at = excluded.updated_at",
      )
        .bind(ctx.ownerKey, ctx.email ?? null, row.tier, now)
        .run();
      ctx.plan = row.tier;
    } else {
      return json(
        {
          error: "download_requires_plan",
          message: "That plan code isn't recognised — the MP3 stays locked. Downloads unlock on a verified plan.",
          upgrade: pay.salesOpen() ? upgradeInfo("creator") : null,
        },
        402,
      );
    }
  }
  const paid = ctx.plan === "creator" || ctx.plan === "studio";
  if (!paid) {
    const allowance = await allowanceFor(env, ctx);
    if (ctx.kind === "anon") {
      return json(
        {
          error: "download_requires_plan",
          allowance,
          sign_in: { tier: "signed_in", limit: 30, period: "month" },
          upgrade: pay.salesOpen() ? upgradeInfo("creator") : null,
        },
        401,
      );
    }
    return json(
      { error: "download_requires_plan", allowance, upgrade: pay.salesOpen() ? upgradeInfo(bestUpgrade(ctx.plan)) : null },
      402,
    );
  }
  const exp = Math.floor(Date.now() / 1000) + 600;
  const sig = await signDownload(env, id, exp, true);
  await recordEvent(env, "export", "/", { job_id: id, plan: ctx.plan });
  return json({
    url: `/api/generate/${id}/audio?stem=song&exp=${exp}&sig=${sig}&dl=1`,
    expires_at: new Date(exp * 1000).toISOString(),
    filename: `voicetosong-${job.style}-${id}.mp3`,
  });
}

async function share(request, env, url, id) {
  const job = await getJob(env, id);
  if (!job) return json({ error: "not_found" }, 404);
  const ctx = await ownerContext(env, request);
  if (ctx.ownerKey !== job.owner_key) return json({ error: "not_found" }, 404);
  if (job.status !== "done") return json({ error: "not_ready" }, 409);
  if (!job.shared) {
    await env.DB.prepare("UPDATE jobs SET shared = 1 WHERE id = ?").bind(id).run();
    await recordEvent(env, "share", "/", { job_id: id });
  }
  return json({ url: `/share/${id}/` });
}

// --- contact and events -------------------------------------------------------

// Contact submissions land in shipsite_contact_messages, the table the owner's
// Studio inbox reads (owner-accounts.md): id "msg_" + 16 lowercase hex, path
// the page it was sent from, payload JSON with name/email/message, created_at
// ISO. The answer is ok only once the row is read back from D1; any failure is
// a 502 the form shows as a real error, never a false "thanks".
async function contact(request, env, url) {
  let body;
  try {
    body = await request.json();
  } catch {
    return json({ error: "bad_request" }, 400);
  }
  const email = String(body?.email ?? "").trim().slice(0, 320);
  const message = String(body?.message ?? "").trim().slice(0, 4000);
  const name = String(body?.name ?? "").trim().slice(0, 120);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return json({ error: "invalid_email" }, 400);
  if (message.length < 2) return json({ error: "invalid_message" }, 400);

  let path = "/contact/";
  if (typeof body?.path === "string" && body.path.startsWith("/")) path = body.path.slice(0, 200);
  else if (url?.pathname) path = url.pathname;

  // A light guard so one address cannot flood the inbox: ten messages an hour.
  const recent = await env.DB.prepare(
    "SELECT COUNT(*) AS n FROM shipsite_contact_messages WHERE created_at >= ? AND json_extract(payload, '$.email') = ?",
  )
    .bind(new Date(Date.now() - 3600_000).toISOString(), email)
    .first()
    .catch(() => null);
  if (recent && Number(recent.n) >= 10) return json({ error: "too_many_messages" }, 429);

  const payload = { email, message };
  if (name) payload.name = name;
  const id = `msg_${randomToken(8)}`;
  const createdAt = new Date().toISOString();
  try {
    await env.DB.prepare(
      "INSERT INTO shipsite_contact_messages (id, path, payload, created_at) VALUES (?, ?, ?, ?)",
    )
      .bind(id, path, JSON.stringify(payload), createdAt)
      .run();
    const stored = await env.DB.prepare("SELECT id FROM shipsite_contact_messages WHERE id = ?")
      .bind(id)
      .first();
    if (!stored) throw new Error("row_missing_after_insert");
  } catch (err) {
    console.error("contact_store_failed", err?.message ?? err);
    return json({ error: "store_failed" }, 502);
  }
  return json({ ok: true, id });
}

// The owner reads what visitors sent without a new secret: the same Worker
// secret that signs downloads authorises the read.
async function contactInbox(request, env) {
  const key = env.DOWNLOAD_SIGNING_KEY;
  if (!key) return json({ error: "inbox_not_configured" }, 503);
  const header = request.headers.get("authorization") ?? "";
  const token = header.startsWith("Bearer ") ? header.slice(7).trim() : "";
  if (!token || token !== key) return json({ error: "unauthorized" }, 401);
  const rows = await env.DB.prepare(
    "SELECT id, path, payload, created_at FROM shipsite_contact_messages ORDER BY created_at DESC LIMIT 100",
  ).all();
  return json({ messages: rows.results ?? [] });
}

async function events(request, env) {
  let body;
  try {
    body = await request.json();
  } catch {
    return json({ error: "bad_request" }, 400);
  }
  const name = String(body?.name ?? "");
  if (!/^[a-z][a-z0-9_]{0,39}$/.test(name)) return json({ error: "invalid_event" }, 400);
  const id = await recordEvent(env, name, String(body?.path ?? "").slice(0, 200) || null, body?.props ?? null);
  return json({ ok: true, id });
}

// GET /generate/voices — the built-in voice styles plus the engine provider's
// catalogue, for the voice picker (plan mw-2, parity T14). With no engine key the library is honestly
// empty: the page keeps its "unlock when the engine key is connected" hint.
// A provider hiccup answers the same empty list rather than an error, so the
// picker never blocks the core task (own-voice needs no library entry).
// The site's own catalogue, served as data whether or not the engine key is
// connected: the voice picker and /voices/ rows read these entries. The three
// built-in voices are synthetic styles of unspecified, non-real characters (no
// impersonation); source and licence here are the site's own catalogue labels,
// not a third-party licence record. The visitor's own recording is the default
// and needs no library entry.
// Catalogue voices below carry NO source or licence evidence of their own: the
// engine returns only id and name. The picker shows them as subject to the
// provider's stated terms and never as a rights guarantee (P25).
const BUILTIN_VOICES = [
  {
    id: "cartoon",
    name: "Cartoon",
    source: "Voicetosong built-in synthetic voice style",
    licence: "covered by the Voicetosong terms",
    note: "A squeaky cartoon-character synth: high, rubbery and comic.",
  },
  {
    id: "monster",
    name: "Monster",
    source: "Voicetosong built-in synthetic voice style",
    licence: "covered by the Voicetosong terms",
    note: "A growling monster synth: low, gravelly and slow.",
  },
  {
    id: "crooner",
    name: "Crooner",
    source: "Voicetosong built-in synthetic voice style",
    licence: "covered by the Voicetosong terms",
    note: "A crooning synth in the old lounge style: smooth, wide vibrato and a wink.",
  },
];

async function voices(request, env) {
  if (!musicfyConfigured(env)) return json({ voices: BUILTIN_VOICES });
  try {
    const list = await listVoices(env);
    const mapped = list
      .map((v) => ({
        id: String(v?.voice_id ?? v?.id ?? v?.uuid ?? ""),
        name: String(v?.name ?? v?.title ?? v?.display_name ?? ""),
      }))
      .filter((v) => v.id && v.name)
      .map((v) => ({
        ...v,
        source: "Engine provider's voice catalogue",
        licence: "catalogue voice · subject to the provider's stated terms",
        note: "Read from the provider catalogue at request time.",
      }));
    return json({ voices: [...BUILTIN_VOICES, ...mapped] });
  } catch (err) {
    console.error("voices_failed", err?.message ?? err);
    return json({ voices: BUILTIN_VOICES });
  }
}

// --- router -------------------------------------------------------------------

export async function handleApi(request, env, url, execCtx) {
  if (url.pathname === "/api/_site/events") {
    if (request.method !== "POST") return json({ error: "method_not_allowed" }, 405);
    let body = null;
    try {
      body = await request.json();
    } catch {
      return json({ error: "bad_request" }, 400);
    }
    const name = typeof body?.name === "string" ? body.name.slice(0, 48) : "";
    if (!name) return json({ error: "bad_request" }, 400);
    const path = typeof body?.path === "string" ? body.path.slice(0, 200) : null;
    const props = body?.props && typeof body.props === "object" ? body.props : {};
    if (body?.entrance === true) props.entrance = true;
    const id = await recordEvent(env, name, path, props);
    return json({ ok: true, id });
  }

  const seg = url.pathname.split("/").filter(Boolean).slice(1);
  try {
    if (seg[0] === "generate") {
      if (seg.length === 1 && request.method === "POST") return generate(request, env, url, execCtx);
      if (seg.length === 2 && seg[1] === "voices" && request.method === "GET") return voices(request, env);
      // Whether the song engine is connected (the owner's API key is in place),
      // so the tool says so before a visitor records rather than after a run.
      if (seg.length === 2 && seg[1] === "status" && request.method === "GET") {
        // "connected" only says a key is bound; "keyState" says whether the
        // engine accepted it, so a bound-but-rejected key is never reported
        // as a working song engine.
        const engine = magentaConfigured(env)
          ? "magenta"
          : musicfyConfigured(env)
            ? "musicfy"
            : null;
        const keyState = engine === "musicfy" ? await musicfyKeyState(env) : engine === "magenta" ? "accepted" : "missing";
        return json({
          connected: Boolean(engine),
          engine,
          keyState,
          ready: keyState === "accepted",
        });
      }
      if (seg.length === 2 && request.method === "GET") return jobStatus(request, env, url, seg[1], execCtx);
      if (seg.length === 3 && seg[2] === "audio" && request.method === "GET") return audio(request, env, url, seg[1]);
      if (seg.length === 3 && seg[2] === "mix" && request.method === "POST") return mix(request, env, url, seg[1], execCtx);
      if (seg.length === 3 && seg[2] === "download" && request.method === "POST") return download(request, env, url, seg[1]);
      if (seg.length === 3 && seg[2] === "share" && request.method === "POST") return share(request, env, url, seg[1]);
      return json({ error: "not_found" }, 404);
    }
    if (seg[0] === "auth") {
      if (seg[1] === "google" && seg[2] === "start") return auth.googleStart(request, env, url);
      if (seg[1] === "google" && seg[2] === "callback") return auth.googleCallback(request, env, url);
      if (seg[1] === "me" && request.method === "GET") return auth.authMe(request, env);
      if (seg[1] === "logout" && request.method === "POST") return auth.authLogout(request, env);
    }
    if (seg[0] === "pay") {
      if (seg[1] === "plan") return pay.planPayload(request, env);
      if (seg[1] === "checkout") return pay.checkout(request, env, url);
      if (seg[1] === "return") return pay.payReturn(request, env, url);
      if (seg[1] === "webhook" && request.method === "POST") return pay.webhook(request, env);
      if (seg[1] === "portal") return pay.portal(request, env);
    }
    if (seg[0] === "_site") {
      if (seg[1] === "contact" && request.method === "POST") return contact(request, env, url);
      if (seg[1] === "contact" && request.method === "GET") return contactInbox(request, env);
      if (seg[1] === "events" && request.method === "POST") return events(request, env);
    }
    return json({ error: "not_found" }, 404);
  } catch (err) {
    console.error("api_error", url.pathname, err?.message ?? err);
    return json({ error: "server_error" }, 500);
  }
}

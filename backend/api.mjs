import { audioStore } from "./audio.mjs";
// Every /api route the pages call. Execution runs on the site's own Worker:
// metering, provider calls, storage and plan checks all happen here, never in
// the visitor's browser. Provider file_urls die after ~1h, so every artifact
// lands in R2 as soon as it exists.
import tiers from "./tiers.json" with { type: "json" };
import { STYLES } from "./styles.mjs";
import { ANSWER_MAX_CHARS, MAGENTA_TRIAL_MAX_SECONDS, generateMagentaBacking, magentaConfigured, bridgeReady, bridgeSource, bridgeSecondsFor } from "./magenta.mjs";
import {
  json,
  html,
  randomToken,
  ownerContext,
  parseCookies,
  anonCookie,
  allowanceFor,
  allowanceHeaders,
  markFulfillmentUsed,
  periodWindow,
  putAudio,
  deleteAudio,
  recordEvent,
  signDownload,
  verifyDownload,
  sha256Hex,
} from "./store.mjs";
import * as auth from "./auth.mjs";
import * as pay from "./pay.mjs";
import { gifts, giftsEnabled } from "./gifts.mjs";
import { recordHealth, healthSummary, reasonClass, sweepExpiredJobs, jobExpired } from "./health.mjs";
import { MAX_AUDIO_BYTES, mp3Duration, validateAudio } from "./validate.mjs";

// Whole-site daily cap on free generations (cost guard). Generous; the point
// is an abuse stop, not a ration.
const SITE_DAILY_CAP = Number(200);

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

// Success/failure funnel: one event per finished generation, with the class of
// the failure reason so the two outcomes are counted apart.
// Contract: the short-window engine keeps 2 s in reserve of a 30 s window, so
// a solo voice take is at most 28 s and 20 MiB once decoded.
export const MAX_VOICE_SECONDS = 28;
export const MAX_VOICE_BYTES = 20 * 1024 * 1024;
export const MAX_VOICE_BYTES_BASE64 = 28.5 * 1024 * 1024; // the Mac bridge request body cap, base64 of the 20 MiB take

export function maxAudioSeconds(env) {
  return MAX_VOICE_SECONDS;
}

// Carry the server-accepted source through retries without scanning the event log.
async function recordGeneration(env, jobId, reason, operation, form) {
  let entry;
  try {
    entry = await env.DB.prepare("SELECT path, json_extract(props, '$.probe') AS probe FROM shipsite_events WHERE id=? AND name='upload_accepted'")
      .bind("evt_upload_" + jobId).first();
  } catch { /* Older jobs can finish without attribution. */ }
  const path = entry?.path ?? (form ? songEntry(form) : "/");
  const probe = entry?.probe ?? Number(form?.get("probe") === "1");
  const props = { job_id: jobId, probe };
  const ok = !reason;
  await recordEvent(env, ok ? "generation_succeeded" : "generation_failed", path, {
    ...props, ok, reason_class: ok ? "success" : reasonClass(reason), reason: reason || null,
  });
  if (!ok) await recordEvent(env, "task_error", path, { ...props, reason, operation });
  return { path, probe };
}

// Post-purchase entitlement usage: one entitlement_usage event (the same
// shipsite_events table the platform's reader windows by occurred_at) each
// time a sold entitlement is actually consumed, so the fulfillment ledger can
// reconcile every promise of an order as used or unused per user. Only a
// currently valid paid plan emits — the free and anonymous lanes keep their
// exact behavior and cost (no extra read, no write, no event). An entitlement
// whose key never appears in these events is unused: the ledger row alone
// decides. A failed lookup or write drops the usage fact quietly (recordEvent
// already does): usage bookkeeping never blocks the visitor's action.
export async function recordEntitlementUsage(env, userId, jobId, entitlementKey, action) {
  if (!userId) return;
  try {
    const row = await env.DB.prepare("SELECT plan, valid_until, provider_order_id FROM entitlements WHERE sub = ?")
      .bind(userId)
      .first();
    const plan = String(row?.plan ?? "");
    // An expired period is the free plan (planFor's rule): it consumes nothing.
    if ((plan !== "creator" && plan !== "studio") || (row?.valid_until && Date.parse(row.valid_until) <= Date.now())) return;
    await recordEvent(env, "entitlement_usage", "/api/generate", {
      user_id: userId,
      order_id: row.provider_order_id ?? null,
      entitlement_key: entitlementKey,
      action,
      job_id: jobId ?? null,
      plan,
    });
    // The stream answers "was it used"; the ledger row of this order is what
    // the fulfillment report reads, so write the same fact onto it (status,
    // used_count, last_used_at). The order's untouched rows stay 'pending' —
    // the visible "paid but never used". Failures are logged inside
    // markFulfillmentUsed and never block this event or the visitor's action.
    await markFulfillmentUsed(env, { sub: userId, orderId: row.provider_order_id ?? null, entitlementKey });
  } catch (err) {
    console.warn("entitlement_usage_event_failed", err?.message ?? err);
  }
}

// One voice as the picker needs it: whether it can be used right now, and a
// plain reason when it cannot.
function voiceAvailability(v) {
  const raw = [v?.available, v?.is_available, v?.enabled, v?.active, v?.status, v?.state, v?.availability].find((x) => x !== undefined && x !== null && x !== "");
  if (raw === undefined) return { available: true, unavailable_reason: null };
  const text = String(raw).toLowerCase();
  const off = raw === false || /^(0|false|no|n|unavailable|disabled|inactive|offline|hidden|deleted|archived|error|failed|suspended)$/.test(text);
  return { available: !off, unavailable_reason: off ? "This voice is not available from the engine right now." : null };
}

async function getJob(env, id) {
  if (!/^[a-f0-9]{8,32}$/.test(id)) return null;
  return env.DB.prepare(
    "SELECT * FROM jobs WHERE id = ? AND status != 'deleted'",
  )
    .bind(id)
    .first();
}

// The bridge's exact answer, as stored on a job and its health record: the
// HTTP status and the first characters of the body.
export function bridgeAnswerText(err) {
  if (!err || (err.status == null && !err.body)) return "";
  return `bridge ${err.status ?? "no response"}: ${String(err.body ?? "").slice(0, ANSWER_MAX_CHARS)}\n`;
}

function utcDayStart() {
  const now = new Date();
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate())).toISOString();
}

// --- generation -------------------------------------------------------------

// Weak-network idempotent receive. The page generates a random 16-hex attempt
// id before its first submit and repeats it on every retry of the same take.
// The server stores it on the job it created, so a repeat submit — a lost
// response, a retry after a timeout, a concurrent double press — resolves to
// that same job instead of a second one and a second allowance unit. An
// attempt the server never received is simply absent: the retry is an
// ordinary first submit. A request the edge cancels mid-flight (499) records
// nothing on its own.

const ATTEMPT_ID_RE = /^[a-f0-9]{16}$/;

async function jobForAttempt(env, attemptId) {
  return env.DB.prepare("SELECT id, owner_key, status, stage FROM jobs WHERE attempt_id = ? AND status != 'deleted'")
    .bind(attemptId)
    .first()
    .catch(() => null);
}

// The received attempt's job, or why it cannot resume: null when the server
// never received it, { conflict: true } when it belongs to another visitor —
// the current anonymous cookie or signed-in account decides, so a client
// passed id never attaches (or confirms) someone else's job.
async function receivedAttempt(env, ctx, attemptId) {
  const job = await jobForAttempt(env, attemptId);
  if (!job) return null;
  return job.owner_key === ctx.ownerKey ? { job } : { conflict: true };
}

// The answer to a repeat submit of a received attempt, and to the GET probe:
// where that job stands now. The page polls /api/generate/:id from here, the
// same job it would have polled after the first response; no new bridge work
// is started and nothing is counted again.
async function receivedAttemptResponse(env, ctx, job, newCookieHeader) {
  const fresh = await allowanceFor(env, ctx);
  const headers = {};
  if (newCookieHeader) headers["Set-Cookie"] = newCookieHeader;
  if (fresh) Object.assign(headers, allowanceHeaders(fresh, ctx.plan));
  return json({ job: { id: job.id, status: job.status, stage: job.stage, resumed: true } }, 200, headers);
}

// GET /api/generate?attempt_id=<16 hex> — the weak-network probe. Answers the
// received job (same owner only) without any upload; 404 says the server has
// nothing under this attempt, so the page can submit once, knowingly. A probe
// creates, starts and counts nothing.
async function attemptStatus(request, env, url) {
  const attemptId = url.searchParams.get("attempt_id") ?? "";
  if (!ATTEMPT_ID_RE.test(attemptId)) return json({ error: "bad_request" }, 400);
  const ctx = await ownerContext(env, request);
  const seen = await receivedAttempt(env, ctx, attemptId);
  if (!seen) return json({ error: "not_found" }, 404);
  if (seen.conflict) return json({ error: "attempt_conflict" }, 409);
  return receivedAttemptResponse(env, ctx, seen.job, null);
}

// A cancelled Worker must leave a recoverable job, never an in-memory
// promise that another request can get stuck awaiting.
const backingLease = () => new Date(Date.now() + 35_000).toISOString();

// Tasks the Mac bridge may hold at once (its own table size). The Worker
// counts its own open bridge jobs against it; finished ones are not counted.
const BRIDGE_TASK_CAP = 20;
async function bridgeLoad(env) {
  const row = await env.DB.prepare(
    "SELECT COUNT(*) AS open FROM jobs WHERE status = 'working' AND stage = 'backing_pending'",
  )
    .first()
    .catch(() => null);
  return { open: Number(row?.open) || 0 };
}

// What the page needs to show a wait: why the job is queued, since when, how
// many tries, and when the next one is due.
function waitingFacts(job) {
  if (job.status !== "working" || job.stage !== "backing_pending" || !job.bridge_state) return null;
  const since = job.bridge_since ?? job.created_at;
  const next = job.next_retry_at ? Date.parse(job.next_retry_at) : null;
  return {
    reason: job.bridge_state === "bridge_full" ? "bridge_busy" : job.bridge_state === "magenta_bridge_queued" ? "bridge_rendering" : "bridge_offline",
    since,
    waited_ms: Math.max(0, Date.now() - Date.parse(since)),
    tries: Number(job.bridge_tries) || 0,
    next_retry_at: job.next_retry_at ?? null,
    retry_now: next == null || next <= Date.now(),
    message:
      job.bridge_state === "bridge_full"
        ? "Your song is queued: the studio is working on 20 songs at once. It starts as soon as a place frees up."
        : "The song studio is busy or offline right now. Your song keeps its place and we try again by itself.",
  };
}

async function startBacking(env, job, initialAudio) {
  try {
    const takeSeconds = Number(job.duration_seconds ?? job.voice_duration ?? 5);
    // The song engine is the authenticated ACE-Step bridge. Only short takes
    // qualify; anything longer is refused before the job is created. A bridge that fails or accepts without
    // delivering bytes fails closed: no artifact, job error, nothing to play.
    const t0 = Date.now();
    let bytes;
    try {
      if (magentaConfigured(env) && takeSeconds <= MAGENTA_TRIAL_MAX_SECONDS) {
        const args = { jobId: job.id, style: job.style, duration: bridgeSecondsFor(takeSeconds), attempt: job.bridge_attempt };
        // Even if the first 202 never reached D1, the bridge may have the MP3.
        if (!initialAudio) bytes = await generateMagentaBacking(env, { ...args, lookup: true });
        if (!bytes) {
          const audio = initialAudio ?? (await audioStore(env).get(job.voice_key))?.body;
          if (!audio?.length) throw new Error("voice_missing");
          bytes = await generateMagentaBacking(env, { ...args, source: bridgeSource(audio) });
        }
      } else {
        const err = new Error("engine_unavailable");
        err.hard = true;
        throw err;
      }
    } catch (err) {
      const reason = String(err?.message ?? "generation_failed");
      // Only a hard, final reason (a refused contract, a bad token, a provider
      // failure) fails the job. A bridge that is queued, full, answering 400 or
      // any other status, or cut off by the isolate being recycled, keeps the
      // job waiting: the next status poll retries it.
      const waiting = err?.waiting || !err?.hard;
      const tries = Number(job.bridge_tries) || 0;
      // A bridge that is not answering at all (offline, or every try cut off) is not a queue: after
      // 10 minutes of tries it ends the job with a reason the page can show beside a Try again. The take is kept.
      const silent = (err?.offline || !err?.status) && (job.bridge_state == null || job.bridge_state === "magenta_unreachable" || job.bridge_state === "bridge_unreachable" || String(job.bridge_state).startsWith("magenta_http_5"));
      const sinceMs = Date.parse(job.bridge_since ?? job.created_at ?? new Date().toISOString());
      if (silent && (tries >= 8 || Date.now() - sinceMs > 10 * 60 * 1000)) {
        const offline = new Error("bridge_offline");
        offline.hard = true;
        offline.detail = bridgeAnswerText(err) || undefined;
        throw offline;
      }
      if (waiting) {
        const delay = err?.retryAfter ?? (err?.waiting ? 15 : 5);
        const waitReason = err?.waiting ? reason : err?.status ? `bridge_http_${err.status}` : "bridge_unreachable";
        const answer = bridgeAnswerText(err);
        // Persist the next check before logging. A lost diagnostic must not
        // prevent another Worker from collecting the backing.
        await env.DB.prepare(
          "UPDATE jobs SET bridge_state = ?, bridge_tries = bridge_tries + 1, bridge_since = COALESCE(bridge_since, ?), next_retry_at = ?, step_started_at = ?, last_error_status = ?, last_error_body = ?, bridge_attempt = COALESCE(bridge_attempt, 0) + ? WHERE id = ? AND attempts = ? AND status = 'working' AND stage = 'backing_pending'",
        ).bind(waitReason, new Date().toISOString(), new Date(Date.now() + delay * 1000).toISOString(), new Date().toISOString(), err?.status ?? null, err?.body ?? null, err?.newAttempt ? 1 : 0, job.id, job.attempts).run();
        await recordHealth(env, { kind: err?.message?.includes?.("busy") ? "moderation_or_bridge_wait" : "bridge_wait", ok: false, reason: waitReason, jobId: job.id, latencyMs: Date.now() - t0, detail: `${answer}retry in ${delay}s` });
        console.warn(`backing wait ${job.id} attempt=${job.bridge_attempt ?? 0} ${waitReason} status=${err?.status ?? "-"} answer=${String(answer || "").replace(/\s+/g, " ").slice(0, 200)}`);
        return;
      }
      throw err;
    }
    await putAudio(env, `jobs/${job.id}/backing.mp3`, bytes, "audio/mpeg");
    await env.DB.prepare("UPDATE jobs SET stage = 'awaiting_mix', backing_key = ?, step_started_at = ?, bridge_state = NULL, next_retry_at = NULL, last_error_status = NULL, last_error_body = NULL WHERE id = ? AND stage = 'backing_pending' AND status = 'working'")
      .bind(`jobs/${job.id}/backing.mp3`, new Date().toISOString(), job.id)
      .run();
    await recordHealth(env, { kind: "backing", ok: true, jobId: job.id, latencyMs: Date.now() - t0 });
  } catch (err) {
    console.error("backing_failed", job.id, err?.message ?? err);
    // A failed storage operation can be retried from the same bridge id.
    if (!err?.hard) return;
    const reason = String(err?.message ?? "generation_failed").slice(0, 80);
    const closed = await env.DB.prepare("UPDATE jobs SET status = 'error', error = ?, completed_at = ?, last_error_status = ?, last_error_body = ? WHERE id = ? AND attempts = ? AND status = 'working' AND stage = 'backing_pending'")
      .bind(reason, new Date().toISOString(), err?.status ?? null, err?.body ?? null, job.id, job.attempts)
      .run();
    if (!closed.meta.changes) return;
    await recordGeneration(env, job.id, reason, "backing");
    await recordHealth(env, { kind: "generation", ok: false, reason, jobId: job.id, detail: bridgeAnswerText(err) || undefined });
  }
}

// A step is kept alive by the Worker after the response answers; without this
// the isolate could drop it between polls, which left jobs stuck.
function keepAlive(execCtx, step) {
  if (step && typeof step.catch === "function") execCtx?.waitUntil?.(step.catch(() => {}));
}

function songEntry(form) {
  const entry = form.get("entry");
  return ["/turn-your-voice-into-a-song/", "/voice-to-music/", "/speech-to-song/", "/humming-to-song/"].includes(entry) ? entry : "/";
}

async function generate(request, env, url, execCtx) {
  if (!magentaConfigured(env)) return json({ error: "api_key_missing" }, 503);
  if (!(await bridgeReady(env))) return json({ error: "bridge_offline" }, 503, { "Retry-After": "5" });
  const ctx = await ownerContext(env, request);
  const newAnon = ctx.kind === "anon" && !ctx.anonId;
  if (newAnon) {
    ctx.anonId = randomToken(16);
    ctx.ownerKey = `anon:${ctx.anonId}`;
  }
  const newCookieHeader = newAnon ? anonCookie(ctx.anonId) : null;

  let form;
  try {
    form = await request.formData();
  } catch {
    return json({ error: "bad_request" }, 400);
  }
  const attemptRaw = form.get("attempt_id");
  const attemptId = ATTEMPT_ID_RE.test(String(attemptRaw ?? "")) ? String(attemptRaw) : null;

  // A repeat submit of an attempt the server already received resumes that
  // job — checked before any cap or allowance is enforced against it, so a
  // lost first response never becomes quota_exhausted or a second job. The
  // page marks a switched take or style with a fresh attempt id.
  if (attemptId) {
    const seen = await receivedAttempt(env, ctx, attemptId);
    if (seen?.conflict) {
      return json(
        { error: "attempt_conflict", message: "This upload was already received in another session. Start a new recording." },
        409,
        newCookieHeader ? { "Set-Cookie": newCookieHeader } : {},
      );
    }
    if (seen) return receivedAttemptResponse(env, ctx, seen.job, newCookieHeader);
  }

  // Reclaim jobs past the deadline, then enforce the studio's cap: a song
  // asked for while 20 songs wait is refused with a plain reason, not queued
  // into a bridge that will turn it away.
  const swept = await sweepExpiredJobs(env);
  if (swept > 0) await recordHealth(env, { kind: "generation", ok: true, detail: `reclaimed ${swept} expired jobs` });
  const load = await bridgeLoad(env);
  if (load.open >= BRIDGE_TASK_CAP) {
    await recordHealth(env, { kind: "bridge_wait", ok: false, reason: "bridge_full", detail: `${load.open} waiting` });
    return json({ error: "bridge_full", retry_after: 30, message: "The song studio is working on 20 songs right now. Try again in about half a minute." }, 503);
  }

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

  const file = form.get("source");
  const style = String(form.get("style") ?? "");
  const voice = String(form.get("voice") ?? "own");
  const planCode = String(form.get("plan_code") ?? "").trim().slice(0, 80);
  const duration = Math.min(480, Math.max(1, Number(form.get("duration")) || 0));
  if (!(file instanceof File) || file.size === 0) return json({ error: "missing_voice" }, 400);
  if (!STYLES.includes(style)) return json({ error: "bad_style" }, 400);
  if (!duration) return json({ error: "missing_duration" }, 400);
  if (!["own", "library"].includes(voice)) return json({ error: "bad_voice" }, 400);
  if (voice === "library" || /^lib:/.test(String(form.get("voiceId") ?? form.get("voice_id") ?? ""))) {
    const availability = await libraryVoiceAvailability(env, String(form.get("voiceId") ?? form.get("voice_id") ?? "built-in"));
    return json({ error: "voice_unavailable", message: availability.unavailable_reason, retry_with: "own" }, 409);
  }
  if (file.size > MAX_VOICE_BYTES) {
    return json({ error: "too_large", message: "The recording is larger than 20 MB." }, 413, newCookieHeader ? { "Set-Cookie": newCookieHeader } : {});
  }
  // The take's length is measured from the decoded audio, never taken from
  // the page: a file longer than the plan allows is refused before a job exists.
  const audio = await file.arrayBuffer();
  const uploaded = validateAudio(audio, { mime: file.type, label: "recording", expectSeconds: duration, tolerance: 3, maxBytes: MAX_VOICE_BYTES });
  // The take's length is read from the decoded audio. On the short-window
  // engine (a 30 s window with 2 s kept in reserve) a solo voice may be at
  // most MAX_VOICE_SECONDS; the same number is published by /api/generate/status.
  const audioMax = maxAudioSeconds(env);
  if (uploaded.ok && uploaded.info?.seconds != null && uploaded.info.seconds > audioMax) {
    return json({ error: "upload_too_long", message: `The recording plays for ${uploaded.info.seconds.toFixed(1)} seconds, over the ${audioMax} second limit.` }, 400, newCookieHeader ? { "Set-Cookie": newCookieHeader } : {});
  }
  if (!uploaded.ok) {
    if (uploaded.error === "audio_too_long") return json({ error: "upload_too_long", message: uploaded.message }, 400, newCookieHeader ? { "Set-Cookie": newCookieHeader } : {});
    // A take too short to sing over is refused on its own terms — it is never
    // waved through (a container misread as a tiny MP3 used to pass here).
    if (uploaded.error === "audio_too_short") return json({ error: "upload_too_short", message: uploaded.message }, 400, newCookieHeader ? { "Set-Cookie": newCookieHeader } : {});
    // Bytes the server cannot decode (WebM/Opus, MP4/AAC, a corrupt file) are
    // a broken upload, not a duration mismatch: each failure names itself.
    if (uploaded.error === "audio_undecodable") return json({ error: "upload_invalid", message: uploaded.message }, 400, newCookieHeader ? { "Set-Cookie": newCookieHeader } : {});
    return json({ error: "upload_duration_mismatch", message: uploaded.message }, 400, newCookieHeader ? { "Set-Cookie": newCookieHeader } : {});
  }

  // The strict limit wins: the shorter of the plan's upload length and the
  // engine window /api/generate/status publishes, never the plan's longer
  // 3 minutes that the engine would refuse anyway.
  const uploadLimit = Math.min(maxAudioSeconds(env), (tiers[ctx.plan] ?? tiers.free).limits.upload_length_seconds ?? maxAudioSeconds(env));
  const songDuration = Math.min(duration, uploadLimit);
  // The bridge renders short takes only: a longer one is refused here instead
  // of failing later as a half-made job.
  if (songDuration > MAGENTA_TRIAL_MAX_SECONDS) {
    return json({ error: "magenta_trial_duration_limit" }, 400, newCookieHeader ? { "Set-Cookie": newCookieHeader } : {});
  }
  const id = randomToken(12);
  const voiceKey = `jobs/${id}/voice`;
  await putAudio(env, voiceKey, audio, file.type || "application/octet-stream");
  // The unique index on attempt_id (migrations/0015) decides a concurrent
  // double submit atomically: the losing insert resumes the winner's job, so
  // one received attempt can never own two jobs or two allowance units.
  try {
    await env.DB.prepare(
      "INSERT INTO jobs (id, owner_key, email, style, voice, plan_code, status, stage, voice_key, voice_mime, voice_bytes, voice_duration, duration_seconds, created_at, next_retry_at, attempt_id) VALUES (?, ?, ?, ?, ?, ?, 'working', 'backing_pending', ?, ?, ?, ?, ?, ?, ?, ?)",
    )
      .bind(id, ctx.ownerKey, ctx.email ?? null, style, voice, planCode || null, voiceKey, file.type || null, file.size, duration, songDuration, new Date().toISOString(), backingLease(), attemptId)
      .run();
  } catch (err) {
    const winner = attemptId ? await jobForAttempt(env, attemptId) : null;
    if (!winner || winner.owner_key !== ctx.ownerKey) throw err;
    // The losing duplicate's staged bytes are dropped; the winner's copy is
    // the only audio this attempt keeps. Nothing was created or counted here.
    await deleteAudio(env, voiceKey).catch(() => {});
    return receivedAttemptResponse(env, ctx, winner, newCookieHeader);
  }

  // Received means received: this event is written only after the job row
  // exists. A request the edge cancels mid-flight (499) never gets one.
  await recordEvent(env, "upload_accepted", songEntry(form), {
    attempt_id: attemptId,
    job_id: id, probe: form.get("probe") === "1" ? 1 : 0,
  }, "evt_upload_" + id);
  keepAlive(execCtx, startBacking(env, { id, style, duration_seconds: songDuration, attempts: 0 }, new Uint8Array(audio)));
  const fresh = await allowanceFor(env, ctx);
  const headers = {};
  if (newCookieHeader) headers["Set-Cookie"] = newCookieHeader;
  Object.assign(headers, allowanceHeaders(fresh ?? allowance, ctx.plan));
  return json({ job: { id, status: "working", stage: "backing_pending" } }, 200, headers);
}

// --- poll -------------------------------------------------------------------

async function restartIfNeeded(env, job, execCtx, manual = false) {
  if (job.status !== "working") return job;
  const wait = waitingFacts(job);
  // Only close the stage we checked. The backing can finish during this poll.
  if (jobExpired(job)) {
    const closed = await env.DB.prepare("UPDATE jobs SET status = 'error', error = 'generation_timed_out' WHERE id = ? AND status = 'working' AND stage = ?").bind(job.id, job.stage).run();
    if (!closed.meta.changes) return getJob(env, job.id);
    await recordGeneration(env, job.id, "generation_timed_out", job.stage);
    await recordHealth(env, { kind: "generation", ok: false, reason: "generation_timed_out", jobId: job.id, detail: wait ? `after ${wait.tries} bridge tries` : job.stage });
    return getJob(env, job.id);
  }
  if (job.stage !== "backing_pending") return job;
  // Manual retry can skip a queue delay, but never another request's lease.
  if (Date.parse(job.next_retry_at) > Date.now() && !(manual && wait)) return job;
  const claim = await env.DB.prepare(
    "UPDATE jobs SET attempts = attempts + 1, next_retry_at = ?, bridge_state = NULL WHERE id = ? AND status = 'working' AND stage = 'backing_pending' AND attempts = ? AND next_retry_at IS ?",
  ).bind(backingLease(), job.id, job.attempts, job.next_retry_at).run();
  if (!claim.meta.changes) return getJob(env, job.id);
  const step = startBacking(env, { ...job, attempts: job.attempts + 1 });
  keepAlive(execCtx, step);
  // Return status promptly even on a slow tunnel. Only this request owns the I/O.
  let timer;
  try {
    await Promise.race([step, new Promise(resolve => { timer = setTimeout(resolve, 2000); })]);
  } finally {
    clearTimeout(timer);
  }
  return getJob(env, job.id);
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

// Signing in leaves the same HttpOnly guest credential in this browser.
// Recognize it for the finished song only. Do not move the quota or grant
// access to stems, in-progress work or the other account's private jobs.
function ownsFinishedTake(request, ctx, job) {
  if (ctx.ownerKey === job.owner_key) return true;
  if (ctx.kind !== "user" || job.status !== "done") return false;
  const token = parseCookies(request).vts_anon;
  return !!token && /^[a-f0-9]{32}$/.test(token) && job.owner_key === `anon:${token}`;
}

async function jobStatus(request, env, url, id, execCtx) {
  let job = await getJob(env, id);
  if (!job) return json({ error: "not_found" }, 404);
  const ctx = await ownerContext(env, request);
  const mine = ownsFinishedTake(request, ctx, job);
  if (!mine && !job.shared) return json({ error: "not_found" }, 404);
  if (mine) job = await restartIfNeeded(env, job, execCtx);
  const result =
    job.status === "done"
      ? { style: job.style, duration_seconds: job.duration_seconds, audio_url: `/api/generate/${id}/audio?stem=song` }
      : null;
  // The shared page names the voice, the style, the length and the date, so the
  // public payload carries the same four facts (nothing about the uploader).
  const facts = { voice: publicVoiceLabel(job.voice), created_at: job.created_at ?? null };
  const wait = waitingFacts(job);
  const payload = mine
    ? {
        id,
        job_id: id,
        status: job.status,
        stage: job.stage,
        error: job.error ?? null,
        result,
        // What can be checked from outside: when it started and finished, and
        // the accompaniment service's own last answer (status and text) while
        // the song waits on it.
        started_at: job.created_at ?? null,
        duration_seconds: job.duration_seconds,
        finished_at: job.completed_at ?? null,
        accompaniment: {
          service: "magenta_bridge",
          state: job.bridge_state ?? null,
          attempt: Number(job.bridge_attempt) || 0,
          last_error_status: job.last_error_status ?? null,
          last_error_text: job.last_error_body ?? null,
        },
        output_url: job.status === "done" ? `/api/generate/${id}/audio?stem=song` : null,
        ...facts,
        style: job.style ?? null,
        // What the song was made from: the voice and style named plainly.
        used: job.status === "done" ? { voice: publicVoiceLabel(job.voice), style: job.style, voice_source: String(job.voice || "own").startsWith("lib:") ? "voice library" : "your recording" } : null,
        waiting: wait,
        // Whether a failed song can be started again from the recording kept.
        can_retry: job.status === "error" && Boolean(job.voice_key || job.backing_key),
      }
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
  // A library voice the engine has withdrawn is refused here with a plain
  // reason, so nobody waits on a conversion that cannot run.
  const voiceId = job.voice?.startsWith("lib:") ? job.voice.slice(4) : "";
  if (voiceId) {
    const availability = await libraryVoiceAvailability(env, voiceId);
    if (!availability.available) {
      await env.DB.prepare("UPDATE jobs SET status = 'error', error = 'voice_unavailable' WHERE id = ? AND status = 'working'").bind(id).run();
      return json({ error: "voice_unavailable", message: availability.unavailable_reason, status: "error" }, 409);
    }
  }
  const mixBytes = await file.arrayBuffer();
  const check = validateAudio(mixBytes, { mime: file.type, label: "Your mix", minSeconds: 0.5, maxSeconds: 485 });
  if (!check.ok) return json({ error: check.error, message: check.message }, 400);
  if (check.info.seconds != null && job.duration_seconds && Math.abs(check.info.seconds - job.duration_seconds) > 6) {
    return json({ error: "audio_duration_mismatch", message: `Your mix plays for ${check.info.seconds.toFixed(1)} seconds, not the ${job.duration_seconds} seconds the backing track lasts. Make the mix again.` }, 400);
  }
  const mixKey = `jobs/${id}/mix.mp3`;
  await putAudio(env, mixKey, mixBytes, "audio/mpeg");
  if (job.voice === "own") {
    const saved = await env.DB.prepare("UPDATE jobs SET stage = 'done', status = 'done', mix_key = ?, song_key = ?, duration_seconds = ?, completed_at = ? WHERE id = ? AND status = 'working'")
      .bind(mixKey, mixKey, duration, new Date().toISOString(), id)
      .run();
    if (!saved.meta.changes) return json({ error: "bad_stage" }, 409);
    const { path, probe } = await recordGeneration(env, id, null, "mix", form);
    await recordHealth(env, { kind: "generation", ok: true, jobId: id, latencyMs: Date.now() - Date.parse(job.created_at), detail: "own voice mix" });
    await recordEvent(env, "task_complete", path, { job_id: id, style: job.style, voice: "own", probe });
    // The song a paid plan promised is delivered: one usage event against the
    // sold songs_per_month entitlement (anon and free mixes emit none).
    await recordEntitlementUsage(env, ctx.kind === "user" ? ctx.sub : null, id, "songs_per_month", "song_generated");
    return json({
      status: "done",
      stage: "done",
      result: { style: job.style, duration_seconds: duration, audio_url: `/api/generate/${id}/audio?stem=song` },
    });
  }
  await env.DB.prepare("UPDATE jobs SET stage = 'converting_pending', mix_key = ?, duration_seconds = ? WHERE id = ?")
    .bind(mixKey, duration, id)
    .run();
  if (voiceId) {
    // A built-in voice has no engine now (see libraryVoiceAvailability): a job
    // that still asks for one ends with its reason instead of stalling.
    await env.DB.prepare("UPDATE jobs SET status = 'error', error = 'voice_unavailable' WHERE id = ? AND status = 'working'").bind(id).run();
    return json({ status: "error", error: "voice_unavailable", message: libraryVoiceAvailability().unavailable_reason, retry_with: "own" }, 409);
  }
}

// Whether a library voice can be used right now. The song's voice is the
// visitor's own take: the self-hosted ACE-Step bridge makes the backing
// (MAGENTA_BACKING_URL + MAGENTA_BRIDGE_TOKEN) and no voice-conversion
// engine is configured, so a built-in voice cannot be produced and is
// refused with a plain reason instead of a job that never ends in a song.
function libraryVoiceAvailability(_env, voiceId) {
  return Promise.resolve({
    available: false,
    unavailable_reason: `The ${voiceId} voice cannot be turned into a song right now. Choose your own voice and try again.`,
  });
}

async function deleteGeneration(request, env, id) {
  const url = new URL(request.url);
  if (request.headers.get("Origin") !== url.origin) return json({ error: "forbidden" }, 403);
  const scope = url.searchParams.get("scope");
  if (scope !== "take" && scope !== "song") return json({ error: "bad_request" }, 400);
  const job = await getJob(env, id);
  const ctx = await ownerContext(env, request);
  if (!job || !ownsFinishedTake(request, ctx, job)) return json({ error: "not_found" }, 404);
  if (job.status !== "done") return json({ error: "not_ready" }, 409);

  const keys = scope === "take" ? [job.voice_key] : [job.voice_key, job.backing_key, job.mix_key, job.song_key];
  const files = [...new Set(keys.filter(Boolean))];
  const statements = [];
  if (files.length) {
    const q = files.map(() => "?").join(",");
    statements.push(
      env.DB.prepare(`DELETE FROM audio_chunks WHERE key IN (${q})`).bind(...files),
      env.DB.prepare(`DELETE FROM audio_meta WHERE key IN (${q})`).bind(...files),
    );
  }
  // Keep the usage record until the existing retention sweep. Removing a song
  // must not refund its creation or allow another download via a shared link.
  const clear = "voice_key=NULL, voice_mime=NULL, voice_bytes=NULL, voice_duration=NULL";
  const fields = scope === "take" ? clear : clear +
    ", backing_key=NULL, mix_key=NULL, song_key=NULL, email=NULL, plan_code=NULL, shared=0, status='deleted', stage='deleted', attempt_id=NULL";
  statements.push(env.DB.prepare(`UPDATE jobs SET ${fields} WHERE id=?`).bind(id));
  await env.DB.batch(statements);
  return json({ ok: true, deleted: scope });
}

// Starts a failed song again from the recording the visitor already sent.
async function retryGeneration(request, env, url, id, execCtx) {
  if (request.method !== "POST") return json({ error: "method_not_allowed" }, 405);
  const job = await getJob(env, id);
  if (!job) return json({ error: "not_found" }, 404);
  const ctx = await ownerContext(env, request);
  if (ctx.ownerKey !== job.owner_key) return json({ error: "not_found" }, 404);
  // Retry the same job and respect an active lookup.
  if (job.status === "working" && job.stage === "backing_pending") {
    const next = await restartIfNeeded(env, job, execCtx, true);
    return json({ status: next.status, stage: next.stage, waiting: waitingFacts(next) });
  }
  if (job.status !== "error" || !job.voice_key) return json({ error: "not_retryable", message: "This song cannot be started again. Record a new take." }, 409);
  await env.DB.prepare(
    "UPDATE jobs SET status = 'working', stage = 'backing_pending', error = NULL, attempts = 0, bridge_state = NULL, bridge_tries = 0, bridge_since = NULL, next_retry_at = NULL, created_at = ?, backing_key = NULL, mix_key = NULL, song_key = NULL WHERE id = ? AND status = 'error'",
  )
    .bind(new Date().toISOString(), id)
    .run();
  await recordHealth(env, { kind: "generation", ok: true, jobId: id, detail: "restarted by visitor" });
  const next = await getJob(env, id);
  await restartIfNeeded(env, next, execCtx, true);
  return json({ status: "working", stage: "backing_pending" });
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

async function checkoutSong(env, ctx, receipt) {
  if (ctx.kind !== "user" || typeof receipt !== "string" || !/^[a-f0-9]{32}$/.test(receipt)) return null;
  const row = await env.DB.prepare(`SELECT c.job_id, c.order_id, c.tier, e.provider_order_id,
    EXISTS(SELECT 1 FROM webhook_events w WHERE w.order_id=c.order_id AND w.account=c.sub AND w.applied=1
      AND w.type IN ('order.completed','subscription.payment_succeeded')) confirmed
    FROM song_checkouts c LEFT JOIN entitlements e ON e.sub=c.sub AND e.provider='waffo'
    WHERE c.receipt=? AND c.sub=? AND c.expires_at>?`).bind(receipt, ctx.sub, Date.now()).first();
  if (!row) return null;
  const paid = row.confirmed && row.order_id === row.provider_order_id && ctx.plan === (tiers[row.tier]?.grants ?? row.tier);
  return { id: row.job_id, state: paid ? "paid" : row.order_id ? "unavailable" : "pending" };
}

// The signature binds a download to this buyer, order and finished mix.
// A listening URL never grants attachment rights.
async function downloadGrant(env, ctx) {
  const sub = ctx.sub ?? ctx.ownerKey;
  if (ctx.kind !== "user" && !ctx.anonId) return null;
  let row = await env.DB.prepare("SELECT plan, valid_until, provider, provider_order_id FROM entitlements WHERE sub = ?")
    .bind(sub).first();
  // Legacy redemption codes are keyed by ownerKey, separate from the subscription.
  if (ctx.kind === "user" && (!row || row.plan === "free" || Date.parse(row.valid_until) <= Date.now())) {
    row = await env.DB.prepare("SELECT plan, valid_until, provider, provider_order_id FROM entitlements WHERE sub = ? AND provider='plan_code'")
      .bind(ctx.ownerKey).first();
  }
  if (!row || (row.valid_until && !(Date.parse(row.valid_until) > Date.now()))) return null;
  const plan = tiers[row.plan]?.grants ?? row.plan;
  if (plan !== "creator" && plan !== "studio") return null;
  if (row.provider === "waffo") {
    if (!row.provider_order_id || !await env.DB.prepare(`SELECT 1 FROM webhook_events
      WHERE order_id=? AND account=? AND applied=1 AND type IN ('order.completed','subscription.payment_succeeded','subscription.renewed') LIMIT 1`)
      .bind(row.provider_order_id, sub).first()) return null;
  }
  return { sub, plan, order: row.provider_order_id ?? null };
}

async function acknowledge(request, env, job, grant, sig, exp) {
  const { proof, digest } = await request.json();
  if (typeof digest !== "string" || !/^[a-f0-9]{64}$/.test(digest) || !await verifyDownload(env, sig + ":" + digest, exp, proof, true)) {
    return json({error:"invalid_delivery"},403);
  }
  const {sub, plan, order} = grant;
  const id = "mp3_" + await sha256Hex(JSON.stringify([sub, order, job.id]));
  const at = new Date().toISOString();
  const event = (suffix, name, props) => env.DB.prepare(
    "INSERT OR IGNORE INTO shipsite_events (id,name,path,props,at,occurred_at) VALUES (?,?,?,?,?,?)"
  ).bind(id+suffix, name, "/api/generate", JSON.stringify({job_id:job.id, plan, ...props}), at, at);
  // D1 batches are transactional. The first acknowledgement consumes one use.
  await env.DB.batch([
    env.DB.prepare(`UPDATE fulfillment_ledger SET status='used', used_count=used_count+1, last_used_at=?, updated_at=?
      WHERE sub=? AND order_id IS ? AND entitlement_key='downloads_per_month'
      AND NOT EXISTS(SELECT 1 FROM shipsite_events WHERE id=?)`).bind(at,at,sub,order,id),
    event("", "entitlement_usage", {user_id:sub,order_id:order,entitlement_key:"downloads_per_month",action:"mp3_downloaded"}),
    event("_export","export",{format:"mp3"}),
  ]);
  return json({ok:true});
}

async function audio(request, env, url, id) {
  const stem = url.searchParams.get("stem") ?? "song";
  if (!["backing", "song", "mix", "take"].includes(stem)) return json({ error: "bad_stem" }, 400);
  const job = await getJob(env, id);
  if (!job) return json({ error: "not_found" }, 404);
  const exp = url.searchParams.get("exp");
  const sig = url.searchParams.get("sig");
  const dl = url.searchParams.get("dl") === "1";
  const ctx = await ownerContext(env, request);
  if (dl) {
    if (stem !== "song" || job.status !== "done" || !job.song_key || !ownsFinishedTake(request,ctx,job))
      return json({error:"download_unavailable"},403);
    const grant = await downloadGrant(env, ctx);
    if (!grant || !await verifyDownload(env, JSON.stringify([id, grant]), exp, sig, true))
      return json({error:"download_unavailable"},403);
    if (request.method === "POST") return acknowledge(request, env, job, grant, sig, exp);
    if (request.headers.has("range")) return json({error:"full_download_required"},416);
  }
  const mine = ctx.ownerKey === job.owner_key || (stem === "song" && ownsFinishedTake(request, ctx, job));
  // The original take is private even for shared songs and signed downloads.
  if (stem === "take" && (!mine || dl || job.status !== "working" || job.stage !== "awaiting_mix" ||
      jobExpired(job))) return json({ error: "not_found" }, 404);
  const signedOk = !dl && exp ? await verifyDownload(env, id, exp, sig, false) : false;
  const publicListen = job.shared === 1 && stem === "song" && !dl;
  if (!mine && !signedOk && !publicListen) return json({ error: "not_found" }, 404);
  const key = { take: job.voice_key, backing: job.backing_key, mix: job.mix_key, song: job.song_key ?? job.mix_key }[stem];
  if (!key) return json({ error: "not_ready" }, 409);
  const obj = await audioStore(env).get(key);
  if (!obj) return json({ error: "not_found" }, 404);
  const headers = {
    "Content-Type": stem === "take" ? "application/octet-stream" : obj.httpMetadata?.contentType ?? "audio/mpeg",
    "X-Content-Type-Options": "nosniff",
    "Cache-Control": "private, no-store",
    "Accept-Ranges": "bytes",
  };
  if (dl) {
    headers["Accept-Ranges"] = "none";
    const mp3 = obj.body.byteLength === obj.size && headers["Content-Type"].split(";")[0] === "audio/mpeg" && mp3Duration(obj.body);
    if (!mp3 || mp3.seconds < 0.5 || !job.duration_seconds || Math.abs(mp3.seconds - job.duration_seconds) > 0.65)
      return json({error:"incomplete_song"},502);
    const hash = await crypto.subtle.digest("SHA-256", obj.body);
    const digest = [...new Uint8Array(hash)].map(b=>b.toString(16).padStart(2,"0")).join("");
    headers["X-MP3-SHA256"] = digest;
    headers["X-MP3-Receipt"] = await signDownload(env, sig + ":" + digest, Number(exp), true);
    headers["Content-Disposition"] = `attachment; filename="voicetosong-${job.style}-${id}.mp3"`;
  }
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
  if (!ownsFinishedTake(request, ctx, job)) return json({ error: "not_found" }, 404);
  if (job.status !== "done" || !job.song_key) return json({ error: "not_ready" }, 409);
  let body = {};
  try {
    body = await request.json();
  } catch {
    body = {};
  }
  if (body?.receipt != null) {
    const linked = await checkoutSong(env, ctx, body.receipt);
    if (linked?.id !== id || linked.state !== "paid") return json({error:"checkout_not_confirmed"},402);
  }
  const code = typeof body?.code === "string" ? body.code.trim().slice(0, 80) : "";
  if (code && !(await downloadGrant(env, ctx))) {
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
  const grant = await downloadGrant(env, ctx);
  if (!grant) {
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
  const sig = await signDownload(env, JSON.stringify([id, grant]), exp, true);
  await recordEvent(env, "download_link_issued", "/", { job_id: id, plan: grant.plan });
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
  if (!ownsFinishedTake(request, ctx, job)) return json({ error: "not_found" }, 404);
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

// A browser can report intent and playback. Only the Worker can confirm
// checkout, billing, or a server render. Local audio editors finish in-browser.
function serverOutcome(name, path) {
  return /^(download_link_issued|google_signin_.*|checkout_session_missing|upload_accepted|checkout_(requested|started|start|opened|completed|refunded|login_required|error)|purchase|payment_succeeded|generation_.*|entitlement_usage|gift_checkout_.*|gift_paid|gift_refunded)$/.test(name)
    || (["task_complete", "tool_result", "result", "result_produced"].includes(name)
      && !/^\/(sped-up|nightcore|slowed-reverb|change-audio-speed|change-audio-pitch|audio-joiner|key-finder|song-key-changer)\/?$/.test(path));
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

async function voices() {
  return json({ voices: BUILTIN_VOICES.map((v) => ({ ...v, available: false })) });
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
    if (serverOutcome(name, path)) return json({ ok: true, ignored: true });
    if (body?.entrance === true) props.entrance = true;
    const id = await recordEvent(env, name, path, props);
    if (!id) return json({ error: "event_store_unavailable" }, 503);
    return json({ ok: true, id });
  }

  const seg = url.pathname.split("/").filter(Boolean).slice(1);
  try {
    // Service-health log for the owner's dashboard. With HEALTH_TOKEN set the
    // dashboard sends it as a bearer; without it the log reads aggregates only.
    if (url.pathname === "/api/_site/health" && request.method === "GET") {
      await sweepExpiredJobs(env);
      const full = env.HEALTH_TOKEN ? request.headers.get("Authorization") === `Bearer ${env.HEALTH_TOKEN}` : true;
      // The last 20 finished jobs, so a generation failure can be read here:
      // id, stage, reason (with the bridge's answer), how long it ran.
      const finished = full
        ? await env.DB.prepare(
            "SELECT id, status, stage, error, last_error_status, last_error_body, created_at, completed_at FROM jobs WHERE status != 'working' ORDER BY created_at DESC LIMIT 20",
          ).all().then((r) => ({
            recent_jobs: (r.results ?? []).map((row) => ({
              id: row.id,
              stage: row.stage,
              status: row.status,
              reason: row.error ?? null,
              bridge_status: row.last_error_status ?? null,
              bridge_body: row.last_error_body ?? null,
              duration_ms: row.completed_at ? Math.max(0, Date.parse(row.completed_at) - Date.parse(row.created_at)) : null,
              created_at: row.created_at,
            })),
          })).catch(() => ({}))
        : {};
      return json({ ok: true, scope: full ? "full" : "summary", ...(await healthSummary(env, full ? 200 : 0)), ...finished, now: new Date().toISOString() });
    }
    if (seg[0] === "gifts") {
      const enabled = giftsEnabled(env, pay.salesOpen(), pay.productMapFor(env));
      return await gifts(request, env, url, enabled, ownsFinishedTake);
    }
    if (seg[0] === "generate") {
      if (seg.length === 1 && request.method === "POST") return generate(request, env, url, execCtx);
      // Weak-network probe: has this attempt already been received?
      if (seg.length === 1 && request.method === "GET") return attemptStatus(request, env, url);
      if (seg.length === 2 && seg[1] === "voices" && request.method === "GET") return voices(request, env);
      if (seg.length === 3 && seg[2] === "retry" && request.method === "POST") return retryGeneration(request, env, url, seg[1], execCtx);
      // Owners can remove the source alone or the song and all associated audio.
      if (seg.length === 3 && seg[2] === "delete" && request.method === "POST") return deleteGeneration(request, env, seg[1]);
      // Whether the song engine is connected (the owner's API key is in place),
      // so the tool says so before a visitor records rather than after a run.
      if (seg.length === 2 && seg[1] === "status" && request.method === "GET") {
        // "connected" only says a key is bound; "keyState" says whether the
        // engine accepted it, so a bound-but-rejected key is never reported
        // The song engine is the self-hosted ACE-Step bridge.
        const engine = magentaConfigured(env)
          ? "magenta"
          : null;
        const ready = await bridgeReady(env);
        const keyState = !engine ? "missing" : ready ? "accepted" : "unverified";
        return json({
          connected: ready,
          engine,
          keyState,
          ready,
          max_audio_seconds: maxAudioSeconds(env),
          max_upload_bytes: MAX_VOICE_BYTES,
          max_audio_bytes: MAX_VOICE_BYTES,
        });
      }
      if (seg.length === 2 && request.method === "GET") return jobStatus(request, env, url, seg[1], execCtx);
      if (seg.length === 3 && seg[2] === "audio" && (request.method === "GET" || (request.method === "POST" && url.searchParams.get("dl") === "1"))) return audio(request, env, url, seg[1]);
      if (seg.length === 3 && seg[2] === "mix" && request.method === "POST") return mix(request, env, url, seg[1], execCtx);
      if (seg.length === 3 && seg[2] === "download" && request.method === "POST") return download(request, env, url, seg[1]);
      if (seg.length === 3 && seg[2] === "share" && request.method === "POST") return share(request, env, url, seg[1]);
      return json({ error: "not_found" }, 404);
    }
    if (seg[0] === "auth") {
      if (seg.length === 2 && seg[1] === "config") return auth.authConfig(env);
      if (seg[1] === "google" && seg[2] === "start") return auth.googleStart(request, env, url);
      if (seg[1] === "google" && seg[2] === "complete" && request.method === "GET") return auth.googleComplete(request, env);
      if (seg[1] === "google" && seg[2] === "callback") return auth.googleCallback(request, env, url);
      if (seg[1] === "me" && request.method === "GET") return auth.authMe(request, env);
      if (seg[1] === "logout" && request.method === "POST") return auth.authLogout(request, env);
    }
    if (seg[0] === "audio-pro" && seg[1] === "webhook" && request.method === "POST") return pay.audioProWebhook(request, env);
    if (seg[0] === "pay") {
      if (seg[1] === "status" && request.method === "GET") return pay.statusPayload(env);
      if (seg[1] === "plan") return pay.planPayload(request, env);
      if (seg[1] === "checkout") return pay.checkout(request, env, url, ownsFinishedTake);
      if (seg[1] === "song" && request.method === "POST") {
        const { receipt } = await request.json();
        const ctx = await ownerContext(env, request);
        const linked = await checkoutSong(env, ctx, receipt);
        if (!linked) return json({ error: "checkout_unavailable" }, 404);
        const job = await getJob(env, linked.id);
        if (!job || job.status !== "done" || !ownsFinishedTake(request, ctx, job)) return json({error:"song_unavailable"},404);
        return json(linked);
      }
      if (seg[1] === "return") return pay.payReturn(request, env, url);
      if (seg[1] === "webhook" && request.method === "POST") return pay.webhook(request, env);
      if (seg[1] === "portal") return pay.portal(request, env);
      if (seg[1] === "recover" && request.method === "GET") return pay.recover(request, env, ownsFinishedTake);
    }
    if (seg[0] === "_site") {
      if (seg[1] === "contact" && request.method === "POST") return contact(request, env, url);
      if (seg[1] === "contact" && request.method === "GET") return contactInbox(request, env);
    }
    return json({ error: "not_found" }, 404);
  } catch (err) {
    console.error("api_error", url.pathname, err?.message ?? err);
    return json({ error: "server_error" }, 500);
  }
}

import { audioStore } from "./audio.mjs";
// D1 + R2 data access shared by every /api route. Table shipsite_sessions and
// shipsite_events follow the platform contract (id, token_hash = SHA-256 hex,
// user_sub, user_email, expires_at / id, name, props, at) so QA rows land.
import tiers from "./tiers.json" with { type: "json" };

export function json(data, status = 200, headers = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store", ...headers },
  });
}

export function html(title, body, status = 200) {
  return new Response(
    `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title} — Voicetosong</title><style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#0e231f;color:#f2ede0;font:16px/1.6 system-ui,sans-serif}main{max-width:34rem;padding:2rem}h1{font-size:1.5rem}a{color:#f2c14e}</style></head><body><main><h1>${title}</h1><p>${body}</p><p><a href="/">Back to Voicetosong</a></p></main></body></html>`,
    { status, headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" } },
  );
}

export function randomToken(bytes = 32) {
  const b = new Uint8Array(bytes);
  crypto.getRandomValues(b);
  return [...b].map((x) => x.toString(16).padStart(2, "0")).join("");
}

export async function sha256Hex(input) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(input));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export function parseCookies(request) {
  const header = request.headers.get("cookie") ?? "";
  const out = {};
  for (const part of header.split(";")) {
    const i = part.indexOf("=");
    if (i > -1) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}

// --- sessions and identity ------------------------------------------------

export async function sessionFor(env, request) {
  const token = parseCookies(request).shipsite_session;
  if (!token) return null;
  const hash = await sha256Hex(token);
  const row = await env.DB.prepare(
    "SELECT id, token_hash, user_sub, user_email, expires_at FROM shipsite_sessions WHERE token_hash = ?",
  )
    .bind(hash)
    .first();
  if (!row) return null;
  if (row.expires_at && row.expires_at < new Date().toISOString()) return null;
  return row;
}

export async function planFor(env, sub) {
  const row = await env.DB.prepare("SELECT plan, valid_until FROM entitlements WHERE sub = ?").bind(sub).first();
  if (!row?.plan) return "free";
  // The plan lasts as long as it was paid for: an expired period is the free plan.
  if (row.valid_until && Date.parse(row.valid_until) <= Date.now()) return "free";
  return row.plan;
}

// The visitor's lane: a signed-in account rides its plan's entitlement, an
// unsigned visitor rides the anonymous daily lane (cookie vts_anon).
export async function ownerContext(env, request) {
  const session = await sessionFor(env, request);
  if (session) {
    const plan = await planFor(env, session.user_sub);
    const grantsTier = tiers[plan]?.grants;
    return {
      kind: "user",
      ownerKey: `user:${session.user_sub}`,
      email: session.user_email,
      sub: session.user_sub,
      plan: grantsTier ?? plan,
      session,
    };
  }
  const anon = parseCookies(request).vts_anon ?? null;
  return { kind: "anon", ownerKey: `anon:${anon ?? ""}`, plan: "anonymous", anonId: anon, session: null };
}

export function anonCookie(anonId) {
  return `vts_anon=${anonId}; HttpOnly; Secure; SameSite=Lax; Max-Age=31536000; Path=/`;
}

// --- allowance -------------------------------------------------------------

export function periodWindow(plan) {
  const now = new Date();
  if (plan === "anonymous") {
    const start = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
    return { since: new Date(start).toISOString(), resetsAt: new Date(start + 86400000).toISOString(), period: "day" };
  }
  const start = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1);
  const end = Date.UTC(
    now.getUTCMonth() === 11 ? now.getUTCFullYear() + 1 : now.getUTCFullYear(),
    (now.getUTCMonth() + 1) % 12,
    1,
  );
  return { since: new Date(start).toISOString(), resetsAt: new Date(end).toISOString(), period: "month" };
}

export function songLimitFor(plan) {
  const tier = tiers[plan] ?? tiers.free;
  return tier.limits.songs_per_month ?? tier.limits.songs_per_day ?? 1;
}

export function allowanceHeaders(allowance, plan) {
  return {
    "X-Allowance-Remaining": String(Math.max(0, allowance.limit - allowance.used)),
    "X-Allowance-Limit": String(allowance.limit),
    "X-Allowance-Period": allowance.period,
    "X-Allowance-Plan": plan,
  };
}

export async function allowanceFor(env, ctx) {
  const win = periodWindow(ctx.plan === "anonymous" ? "anonymous" : "month");
  let used = 0;
  try {
    const row = await env.DB.prepare(
      "SELECT COUNT(*) AS n FROM jobs WHERE owner_key = ? AND status IN ('working','done') AND created_at >= ?",
    )
      .bind(ctx.ownerKey, win.since)
      .first();
    used = row?.n ?? 0;
  } catch {
    return null; // quota_unavailable
  }
  const limit = songLimitFor(ctx.plan === "anonymous" ? "anonymous" : ctx.plan);
  return { used, limit, remaining: Math.max(0, limit - used), period: win.period, resets_at: win.resetsAt };
}

// --- signed short-lived download links -------------------------------------

export function signingKey(env) {
  const key = env.DOWNLOAD_SIGNING_KEY;
  return typeof key === "string" && key.length >= 32 ? key : null;
}

export async function signDownload(env, jobId, exp, dl) {
  const secret = signingKey(env);
  if (!secret) throw new Error("download_signing_key_missing_or_too_short");
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`${jobId}:${exp}:${dl ? 1 : 0}`));
  return [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export async function verifyDownload(env, jobId, exp, sig, dl) {
  const expNum = Number(exp);
  if (!signingKey(env) || !expNum || !sig || expNum * 1000 < Date.now()) return false;
  return (await signDownload(env, jobId, expNum, dl)) === sig;
}

// --- generated audio (D1-backed, see backend/audio.mjs) ---------------------

export async function putAudio(env, key, data, contentType) {
  await audioStore(env).put(key, data, { httpMetadata: { contentType } });
  return key;
}

export function getAudio(env, key, range) {
  const store = audioStore(env);
  return range ? store.get(key, { range }) : store.get(key);
}

// --- events -----------------------------------------------------------------

export async function recordEvent(env, name, path, props) {
  try {
    const id = `evt_${randomToken(8)}`;
    // occurred_at mirrors at (the row's creation time) for the platform's reader.
    const at = new Date().toISOString();
    await env.DB.prepare("INSERT INTO shipsite_events (id, name, path, props, at, occurred_at) VALUES (?, ?, ?, ?, ?, ?)")
      .bind(id, name, path ?? null, props ? JSON.stringify(props).slice(0, 2000) : null, at, at)
      .run();
    return id;
  } catch (err) {
    console.warn("event_store_failed", err?.message ?? err);
    return null;
  }
}

export function eventId() {
  return `evt_${randomToken(8)}`;
}

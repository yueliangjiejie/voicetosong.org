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

// --- funnel aggregation ------------------------------------------------------
// The owner's six-stage funnel: started -> listened -> checkout opened ->
// paid & first use -> delivered -> downloaded. Both funnels feed the same
// stages (the song tool reports through /api/_site/events, the gift backend
// records here), so every stage lists every event name its emitters use. A
// summary can never silently drop a recorded event: a returned name that
// matches no stage still comes back under "other", and the still-open
// abandoned checkouts are counted alongside the paid events so the gap
// between "opened checkout" and "paid" stays visible (the abandoned,
// delivery and download paths are all read, never filtered away).
export const FUNNEL_STAGES = [
  { stage: "started", names: ["task_start", "gift_checkout_requested", "gift_link_created"] },
  { stage: "listened", names: ["song_first_play", "shared_song_play", "gift_play_started", "gift_play_ended"] },
  { stage: "checkout_opened", names: ["checkout_started", "checkout_opened", "gift_checkout_opened"] },
  { stage: "paid_first_use", names: ["checkout_completed", "gift_paid"] },
  { stage: "delivered", names: ["gift_delivered"] },
  { stage: "downloaded", names: ["export", "gift_downloaded"] },
];

export async function funnelSummary(env, { since } = {}) {
  const sinceIso = typeof since === "string" && since ? since : new Date(Date.now() - 30 * 86400000).toISOString();
  const counts = {};
  try {
    const rows = await env.DB.prepare("SELECT name, COUNT(*) AS n FROM shipsite_events WHERE at >= ? GROUP BY name")
      .bind(sinceIso)
      .all();
    for (const row of rows?.results ?? []) if (row?.name) counts[row.name] = row.n;
  } catch (err) {
    console.warn("funnel_events_read_failed", err?.message ?? err);
  }
  let abandonedOpen = 0;
  try {
    const row = await env.DB.prepare("SELECT COUNT(*) AS n FROM abandoned_checkouts WHERE expires_at > ?")
      .bind(new Date().toISOString())
      .first();
    abandonedOpen = row?.n ?? 0;
  } catch (err) {
    console.warn("funnel_abandoned_read_failed", err?.message ?? err);
  }
  const stages = FUNNEL_STAGES.map(({ stage, names }) => ({
    stage,
    total: names.reduce((sum, name) => sum + (counts[name] ?? 0), 0),
    events: Object.fromEntries(names.map((name) => [name, counts[name] ?? 0])),
  }));
  const known = new Set(FUNNEL_STAGES.flatMap(({ names }) => names));
  const other = Object.fromEntries(Object.entries(counts).filter(([name]) => !known.has(name)));
  return { since: sinceIso, stages, abandoned_open: abandonedOpen, other };
}

// --- fulfillment ledger ------------------------------------------------------
// One row per sold promise: when a verified billing event grants a paid plan,
// each entitlement the bought tier promises (backend/tiers.json only —
// nothing invented) is written to fulfillment_ledger with the order id, the
// user's sub, the billing period's target date and a conservative cost
// estimate. Usage columns stay "pending"/0 until the post-purchase usage
// events mark them, so "paid but never used" stays visible.

// Static per-unit cost estimates (USD) for the ledger's cost field only: what
// one song generation (one self-hosted ACE-Step bridge call) and one MP3
// download (audio read back out of D1) are estimated to cost the site.
// Bookkeeping guesses — never a price, never charged to anyone.
export const FULFILLMENT_UNIT_COST_ESTIMATES = {
  song_generation_usd: 0.05,
  mp3_download_usd: 0.01,
};

const roundEstimate = (usd) => Math.round(usd * 100) / 100;

// The sold promises of a plan, read from tiers.json's own limits. A limit the
// contract does not carry produces no row, and free/anonymous plans have no
// ledger rows at all — only Creator and Studio buyers are owed something.
export function entitlementsForPlan(plan) {
  if (plan !== "creator" && plan !== "studio") return [];
  const limits = tiers[plan]?.limits ?? {};
  const items = [];
  const songs = limits.songs_per_month;
  if (Number.isFinite(songs) && songs > 0) {
    items.push({
      key: "songs_per_month",
      label: `${songs} finished songs per month`,
      quantity: songs,
      period: "month",
      cost_estimate_usd: roundEstimate(songs * FULFILLMENT_UNIT_COST_ESTIMATES.song_generation_usd),
    });
  }
  const downloads = limits.downloads_per_month;
  if (Number.isFinite(downloads) && downloads > 0) {
    items.push({
      key: "downloads_per_month",
      label: `${downloads} MP3 downloads per month`,
      quantity: downloads,
      period: "month",
      cost_estimate_usd: roundEstimate(downloads * FULFILLMENT_UNIT_COST_ESTIMATES.mp3_download_usd),
    });
  }
  if (limits.commercial_license === true) {
    items.push({ key: "commercial_license", label: "Commercial use license", quantity: 1, period: "period", cost_estimate_usd: 0 });
  }
  if (limits.queue === "priority") {
    items.push({ key: "priority_queue", label: "Priority generation queue", quantity: 1, period: "period", cost_estimate_usd: 0 });
  }
  return items;
}

// Write (or refresh) the ledger rows for one verified paid grant. One row per
// entitlement per order: a second notification for the same charge updates
// the target date instead of duplicating rows; a replayed event never gets
// here (webhook_events dedupes it first). A failed write is logged and never
// blocks the granted entitlement.
export async function recordFulfillment(env, { sub, orderId, tierId, plan, targetDate } = {}) {
  const items = entitlementsForPlan(plan);
  if (!items.length || !sub) return { written: 0, entitlements: items.length };
  const now = new Date().toISOString();
  let written = 0;
  for (const item of items) {
    try {
      const res = await env.DB.prepare(
        "INSERT INTO fulfillment_ledger (id, sub, order_id, tier_id, plan, entitlement_key, entitlement_label, quantity, period, cost_estimate_usd, target_date, status, used_count, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', 0, ?, ?) ON CONFLICT(order_id, tier_id, entitlement_key) DO UPDATE SET target_date = excluded.target_date, updated_at = excluded.updated_at",
      )
        .bind(`ful_${randomToken(8)}`, sub, orderId ?? null, tierId ?? plan, plan, item.key, item.label, item.quantity, item.period, item.cost_estimate_usd, targetDate ?? null, now, now)
        .run();
      if (res.meta?.changes) written += 1;
    } catch (err) {
      console.warn("fulfillment_ledger_write_failed", err?.message ?? err);
    }
  }
  return { written, entitlements: items.length };
}

// Post-purchase usage writes back onto the ledger: each usage event marks the
// sold promise it consumed as used (status 'used', used_count + 1,
// last_used_at now). The order id finds the row — the ledger's own uniqueness
// key; a grant that arrived without an order id is matched by the user's sub.
// Rows no event ever touches keep 'pending'/0, which is exactly the visible
// "paid but never used" state. Like every ledger write, a failure is logged
// and never blocks the visitor's action or the usage event itself.
export async function markFulfillmentUsed(env, { sub, orderId, entitlementKey, usedAt } = {}) {
  const key = String(entitlementKey ?? "").trim();
  const who = String(sub ?? "").trim();
  if (!key || !who) return { updated: 0 };
  const at = usedAt ?? new Date().toISOString();
  try {
    const res = await env.DB.prepare(
      "UPDATE fulfillment_ledger SET status = 'used', used_count = used_count + 1, last_used_at = ?, updated_at = ? WHERE entitlement_key = ? AND ((? IS NOT NULL AND order_id = ?) OR (? IS NULL AND sub = ? AND order_id IS NULL))",
    )
      .bind(at, at, key, orderId ?? null, orderId ?? null, orderId ?? null, who)
      .run();
    return { updated: res.meta?.changes ?? 0 };
  } catch (err) {
    console.warn("fulfillment_ledger_usage_write_failed", err?.message ?? err);
    return { updated: 0 };
  }
}

// The ledger rows of one order or one user, in write order — read side for QA
// and for the post-purchase usage statistics.
export async function fulfillmentRecords(env, { sub, orderId } = {}) {
  try {
    const rows = orderId
      ? await env.DB.prepare("SELECT * FROM fulfillment_ledger WHERE order_id = ? ORDER BY created_at").bind(orderId).all()
      : sub
        ? await env.DB.prepare("SELECT * FROM fulfillment_ledger WHERE sub = ? ORDER BY created_at").bind(sub).all()
        : [];
    return Array.isArray(rows) ? rows : rows?.results ?? [];
  } catch (err) {
    console.warn("fulfillment_ledger_read_failed", err?.message ?? err);
    return [];
  }
}

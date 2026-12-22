// Payment routes on the owner's payment provider (Waffo). While
// lib/site-config.json keeps publicSalesAllowed false, nothing is sold: the
// checkout, return, webhook and portal routes answer an honest "sales open at
// launch" state and no provider products, prices or webhooks are created.
import siteConfig from "../lib/site-config.json" with { type: "json" };
import tiers from "./tiers.json" with { type: "json" };
import { html, json, ownerContext, allowanceFor, sessionFor, recordEvent, parseCookies, randomToken, sha256Hex, anonCookie, recordFulfillment } from "./store.mjs";
import { WAFFO_WEBHOOK_PUBLIC_KEYS } from "./waffo-webhook-keys.mjs";
import productMap from "./product-map.json" with { type: "json" };
// Official SDK. Checkout sessions are created through WaffoPancake, whose RSA
// request signing works on Workers (wrangler.toml sets nodejs_compat).
import { retrySignIn, requestTraffic } from "./auth.mjs";
import { giftEvent } from "./gifts.mjs";
import { WaffoPancake } from "@waffo/pancake-ts";

export function salesOpen() {
  return siteConfig.publicSalesAllowed === true;
}

function wantsHtml(request) {
  return (request.headers.get("accept") ?? "").includes("text/html");
}

// GET /api/pay/plan — what the caller's lane allows, plus every tier's
// contract numbers. QA reads tier limits here and from tiers.json.
export async function planPayload(request, env) {
  const ctx = await ownerContext(env, request);
  const allowance = await allowanceFor(env, ctx);
  const planTiers = {};
  for (const id of ["free", "creator", "studio"]) {
    const t = tiers[id];
    planTiers[id] = {
      id: t.id,
      name: t.name,
      price_usd: t.price_usd,
      limits: t.limits,
      intro_offer: t.intro_offer ?? null,
      most_popular: Boolean(t.most_popular),
    };
  }
  return json({
    paid: ctx.plan === "creator" || ctx.plan === "studio",
    plan: ctx.plan,
    email: ctx.email ?? null,
    allowance: allowance ?? null,
    limits: (tiers[ctx.plan] ?? tiers.free).limits,
    plans: planTiers,
    offers: [],
    sales_open: salesOpen(),
  });
}

// GET /api/pay/status — how billing is wired on this Worker. Names only.
export function statusPayload(env) {
  const mode = webhookEnvironment(env) === "production" ? "live" : "test";
  const map = productMapFor(env);
  return json({
    provider: "waffo",
    keysBound: Boolean(env.PAYMENT_PRIVATE_KEY || env.PAYMENT_TEST_PRIVATE_KEY),
    mode,
    sales_open: salesOpen(),
    project: env.SHIPSITE_PROJECT_ID ?? null,
    products: Object.fromEntries(PURCHASABLE.filter((tier) => map[tier]).map((tier) => [tier, map[tier]])),
    webhook_configured: Boolean(waffoWebhookPublicKey(env)),
  });
}

const PURCHASABLE = ["creator", "creator-annual", "studio", "studio-annual"];

// Site tier id -> Waffo product id for the environment this Worker runs in.
// test (preview Worker) and production never share a product; null = no
// product exists for that tier, so its checkout is not configured and no
// price is invented. Audio PRO is not purchasable here: it has no product.
export function productMapFor(env) {
  const map = { ...(productMap[webhookEnvironment(env)] ?? {}) };
  // A per-environment override lets a deploy name its products without a code change.
  if (typeof env.WAFFO_PRODUCT_MAP === "string" && env.WAFFO_PRODUCT_MAP.trim()) {
    try {
      Object.assign(map, JSON.parse(env.WAFFO_PRODUCT_MAP));
    } catch {
      // A malformed override leaves the committed map in force.
    }
  }
  return map;
}

// --- abandoned checkouts (conversion recovery) -------------------------------
// Retain the signed-in buyer's tier and optional song only after a checkout
// session is issued. Verified payment clears the reminder.
const ABANDONED_TTL_MS = 14 * 86400000;

function checkoutIdentity(request, session) {
  if (session) return { ownerKey: `user:${session.user_sub}`, sub: session.user_sub, email: session.user_email ?? null, anonId: null };
  const anonId = parseCookies(request).vts_anon ?? null;
  return { ownerKey: `anon:${anonId ?? ""}`, sub: null, email: null, anonId };
}

async function saveAbandoned(env, plan, identity, song) {
  const now = new Date().toISOString();
  const expires = new Date(Date.now() + ABANDONED_TTL_MS).toISOString();
  try {
    await env.DB.prepare(
      "INSERT INTO abandoned_checkouts (owner_key, sub, email, anon_id, plan, tier_id, created_at, updated_at, expires_at, shown_at, job_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?) ON CONFLICT(owner_key) DO UPDATE SET job_id = excluded.job_id, plan = excluded.plan, tier_id = excluded.tier_id, updated_at = excluded.updated_at, expires_at = excluded.expires_at, shown_at = NULL",
    )
      .bind(identity.ownerKey, identity.sub, identity.email, identity.anonId, plan, plan, now, now, expires, song)
      .run();
  } catch (err) {
    console.warn("abandoned_checkout_save_failed", err?.message ?? err);
  }
}

export async function clearAbandoned(env, { sub, email } = {}) {
  try {
    if (sub) {
      await env.DB.prepare("DELETE FROM abandoned_checkouts WHERE sub = ? OR owner_key = ?").bind(String(sub), `user:${sub}`).run();
    } else if (email) {
      await env.DB.prepare("DELETE FROM abandoned_checkouts WHERE email = ?").bind(String(email)).run();
    }
  } catch (err) {
    console.warn("abandoned_checkout_clear_failed", err?.message ?? err);
  }
}

// Outbound recovery email: never sent on this release. It is prepared behind
// the owner's explicit consent flag only — no message leaves the site until
// the owner turns this flag on, and no code path here sends anything.
export function recoveryEmailConsented(env) {
  return env.RECOVERY_EMAIL_CONSENT === "1";
}

async function eligibleForIntro(env, plan, session) {
  return env.SHIPSITE_ENVIRONMENT === "production" && plan === "creator" && !await env.DB.prepare(
    "SELECT 1 AS paid FROM entitlements WHERE provider = 'waffo' AND (sub = ? OR email = ?) LIMIT 1",
  ).bind(session.user_sub, session.user_email ?? null).first();
}

// Scope the link and provider retry key to this specific reminder, including plan-only purchases.
async function reminderId(ownerKey, shownAt) {
  return (await sha256Hex(JSON.stringify([ownerKey, shownAt]))).slice(0, 32);
}

// GET /api/pay/recover — the returning visitor's reminder of the plan he left.
// One-time per abandonment (shown_at marks it), suppressed once a verified
// provider event grants the plan, answered with the tier's real stored price
// only. Never a countdown, never an invented price.
export async function recover(request, env, ownsFinishedTake) {
  const session = await sessionFor(env, request);
  if (!session || !salesOpen()) return json({ recover: null });
  const ownerKey = `user:${session.user_sub}`;
  let row = null;
  try {
    row = await env.DB.prepare("SELECT plan, tier_id, job_id, expires_at, shown_at FROM abandoned_checkouts WHERE owner_key = ?")
      .bind(ownerKey)
      .first();
  } catch {
    row = null;
  }
  if (!row) return json({ recover: null });
  if (row.expires_at && Date.parse(row.expires_at) <= Date.now()) {
    await clearAbandoned(env, { sub: session?.user_sub });
    return json({ recover: null });
  }
  // Shown once already: a quiet reminder does not nag.
  if (row.shown_at) return json({ recover: null });
  const ctx = await ownerContext(env, request);
  if (ctx.plan === "creator" || ctx.plan === "studio") {
    await clearAbandoned(env, { sub: session.user_sub });
    return json({ recover: null });
  }
  if (row.job_id) {
    const job = await env.DB.prepare("SELECT * FROM jobs WHERE id=?").bind(row.job_id).first();
    if (!job?.song_key || job.status !== "done" || !ownsFinishedTake(request, ctx, job)) return json({ recover: null });
  }
  const tier = tiers[row.tier_id] ?? null;
  if (!PURCHASABLE.includes(row.tier_id) || !tier || typeof tier.price_usd !== "number" || tier.price_usd <= 0) {
    await clearAbandoned(env, { sub: session?.user_sub });
    return json({ recover: null });
  }
  const intro = await eligibleForIntro(env, row.tier_id, session);
  const shownAt = new Date().toISOString();
  const shown = await env.DB.prepare("UPDATE abandoned_checkouts SET shown_at = ? WHERE owner_key = ? AND tier_id = ? AND job_id IS ? AND shown_at IS NULL")
    .bind(shownAt, ownerKey, row.tier_id, row.job_id).run();
  if (!shown.meta?.changes) return json({ recover: null });
  try {
    await recordEvent(env, "checkout_recovered_shown", "/api/pay/recover", { plan: row.plan, tier_id: row.tier_id });
  } catch {}
  const yearly = tier.period === "year";
  const price = intro
    ? `$${tier.intro_offer.price_usd.toFixed(2)} for your first month, then $${tier.price_usd.toFixed(2)}/month`
    : `$${tier.price_usd.toFixed(2)}/${yearly ? "year" : "month"}`;
  const params = new URLSearchParams({plan:row.tier_id, moment:"return", variant:"mp3", resume:"recovery", reminder:await reminderId(ownerKey, shownAt)});
  if (row.job_id) params.set("song", row.job_id);
  return json({
    recover: {
      plan: row.plan,
      tier_id: row.tier_id,
      tier_name: tier.name,
      has_song: Boolean(row.job_id),
      price_usd: tier.price_usd,
      period: yearly ? "year" : "month",
      message: `${tier.name} · ${price}. Renews until canceled.`,
      checkout_url: `/api/pay/checkout?${params}`,
    },
  });
}

// GET /api/pay/checkout?plan=<tier id> — the pricing page's buy links land
// here. Signed-out browser navigations go to sign-in first; scripts get JSON.
// A checkout link issued by the provider does not confirm a page view or payment.
export async function checkout(request, env, url, ownsFinishedTake) {
  const song = url.searchParams.get("song");
  if (song !== null && !/^[a-f0-9]{24}$/.test(song)) return json({error:"invalid_song"},400);
  const plan = url.searchParams.get("plan") ?? "";
  const badPlan = !PURCHASABLE.includes(plan);
  if (badPlan) return wantsHtml(request) ? html("Plan not found", "That plan link isn't valid — pick a plan on the pricing page.", 404) : json({ error: "unknown_plan" }, 404);
  const session = await sessionFor(env, request);
  // Preserve the visitor cookie across sign-in.
  const identity = checkoutIdentity(request, session);
  let mintedCookie = null;
  if (!session && !identity.anonId) {
    const anonId = randomToken(16);
    identity.anonId = anonId;
    identity.ownerKey = `anon:${anonId}`;
    mintedCookie = anonCookie(anonId);
  }
  const moment = ["result", "limit", "export", "return", "page"].find(m => m === url.searchParams.get("moment")) || "page";
  const ref = url.searchParams.get("sfr");
  const resuming = url.searchParams.get("resume") === "login";
  const recovering = url.searchParams.get("resume") === "recovery";
  const reminder = recovering ? url.searchParams.get("reminder") : null;
  if (recovering) {
    const saved = session && await env.DB.prepare(
      "SELECT shown_at FROM abandoned_checkouts WHERE owner_key=? AND tier_id=? AND job_id IS ? AND expires_at>? AND shown_at IS NOT NULL"
    ).bind(identity.ownerKey, plan, song, new Date().toISOString()).first();
    if (!saved || reminder !== await reminderId(identity.ownerKey, saved.shown_at)) return html("Check your subscription", 'This checkout reminder is no longer available. <a href="/api/pay/portal">Check billing</a> before placing a new order.', 409);
  }
  const traffic = requestTraffic(request);
  const attribution = {
    traffic, probe: Number(traffic === "automated"), resumed: resuming,
    provider: "waffo", test: webhookEnvironment(env) === "test",
    plan, plan_id: plan, offer_id: plan, moment, variant: url.searchParams.get("variant") === "mp3" ? "mp3" : "default",
    ...(/^[a-f0-9]{16}$/.test(ref ?? "") ? { ref } : {}),
  };
  if (!session && resuming && wantsHtml(request)) {
    await recordEvent(env, "checkout_session_missing", url.pathname, attribution);
    return html("Your sign-in didn’t carry over",
      `Allow cookies for Voicetosong and continue in the same browser. You haven’t been charged.</p><p>${retrySignIn(url.pathname + url.search)}`, 401);
  }
  const retrying = url.searchParams.get("resume") === "retry";
  if (!session || (!resuming && !retrying)) {
    try { await recordEvent(env, "checkout_requested", url.pathname, attribution); } catch {}
  }
  if (!salesOpen()) {
    try {
      await recordEvent(env, "checkout_error", url.pathname, { ...attribution, reason: "sales_closed" });
    } catch {}
    return wantsHtml(request)
      ? html(
          "Plans are not on sale yet",
          "Creator and Studio are listed with their planned prices on the pricing page. Checkout has not opened yet — nothing is charged before then, and the free song plays and shares in the meantime.",
          503,
        )
      : json({ error: "sales_closed" }, 503);
  }
  const params = new URLSearchParams({ plan, moment, variant: attribution.variant });
  if (song) params.set("song", song);
  if (attribution.ref) params.set("sfr", attribution.ref);
  if (!session) {
    params.set("resume", "login");
    const back = encodeURIComponent(`/api/pay/checkout?${params}`);
    try {
      await recordEvent(env, "checkout_login_required", url.pathname, attribution);
    } catch {}
    const cookieHeader = mintedCookie ? { "Set-Cookie": mintedCookie } : {};
    return wantsHtml(request)
      ? new Response(null, { status: 302, headers: { Location: `/api/auth/google/start?return=${back}`, "Cache-Control": "no-store", ...cookieHeader } })
      : json({ error: "login_required", sign_in: { url: `/api/auth/google/start?return=${back}` } }, 401, cookieHeader);
  }
  params.set("resume", recovering ? "recovery" : "retry");
  if (reminder) params.set("reminder", reminder);
  const retry = `<a href="/api/pay/checkout?${params.toString().replaceAll("&", "&amp;")}">Retry checkout</a>`;
  let receipt = null;
  const ctx = await ownerContext(env, request);
  if (song) {
    const job = await env.DB.prepare("SELECT * FROM jobs WHERE id=?").bind(song).first();
    if (!job?.song_key || job.status !== "done" || !ownsFinishedTake(request, ctx, job)) {
      return html("Song unavailable", "Return to your song in the browser you used to make it. No payment was started.", 404);
    }
    const now = Date.now();
    // A buyer revisiting the same checkout after payment should get their song back.
    const prior = await env.DB.prepare(`SELECT c.receipt FROM song_checkouts c
      JOIN entitlements e ON e.sub=c.sub AND e.provider_order_id=c.order_id
      WHERE c.sub=? AND c.job_id=? AND c.tier=? AND c.expires_at>? LIMIT 1`)
      .bind(session.user_sub, song, plan, now).first();
    if (prior && ctx.plan === (tiers[plan]?.grants ?? plan)) {
      return new Response(null, {status:302, headers:{Location:"/#mp3="+prior.receipt, "Cache-Control":"no-store"}});
    }
  }
  if (ctx.plan === "creator" || ctx.plan === "studio") {
    return html("You already have a subscription", 'You can download MP3s with your current plan. <a href="/api/pay/portal">Manage your subscription</a> or <a href="/#take">return to your song</a>.');
  }
  if (song) {
    const now = Date.now();
    await env.DB.prepare("DELETE FROM song_checkouts WHERE expires_at <= ?").bind(now).run();
    // Keep the link through the provider’s 24-hour session plus time for a delayed return.
    const expiry = now + 25 * 3600000;
    // A double tap or immediate network retry uses the same provider session.
    const recent = "SELECT receipt FROM song_checkouts WHERE sub=? AND job_id=? AND tier=? AND order_id IS NULL AND expires_at>? ORDER BY expires_at DESC LIMIT 1";
    const lookup = [session.user_sub, song, plan, expiry - 60000];
    const [, found] = await env.DB.batch([
      env.DB.prepare(`INSERT INTO song_checkouts(receipt,sub,job_id,tier,expires_at)
        SELECT ?,?,?,?,? WHERE NOT EXISTS (${recent})`)
        .bind(randomToken(16), session.user_sub, song, plan, expiry, ...lookup),
      env.DB.prepare(recent).bind(...lookup),
    ]);
    receipt = found.results[0].receipt;
  }
  const failCheckout = async (reason, extra = {}) => {
    try {
      await recordEvent(env, "checkout_error", url.pathname, { ...attribution, reason, ...extra });
    } catch {}
  };
  const productId = productMapFor(env)[plan];
  if (!productId) {
    await failCheckout("checkout_not_configured");
    return wantsHtml(request)
      ? html("Checkout isn't connected yet", "This plan has no product on the payment platform yet. Nothing is charged.", 503)
      : json({ error: "checkout_not_configured" }, 503);
  }
  if (!env.PAYMENT_MERCHANT_ID) {
    await failCheckout("checkout_not_configured");
    return wantsHtml(request)
      ? html("Checkout isn't connected yet", "The site owner still needs to connect the payment account. Nothing is chargeable yet.", 503)
      : json({ error: "checkout_not_configured" }, 503);
  }
  const isTest = env.SHIPSITE_ENVIRONMENT !== "production";
  const merchant = isTest ? env.PAYMENT_TEST_MERCHANT_ID : env.PAYMENT_MERCHANT_ID;
  const key = isTest ? env.PAYMENT_TEST_PRIVATE_KEY : env.PAYMENT_PRIVATE_KEY;
  let data;
  try {
    // Stored keys are single-line PEM: unwrap quoting and restore real newlines.
    const normalizedPem = String(key ?? "").trim().replace(/^"|"$/g, "").replace(/\\n/g, "\n");
    const waffo = new WaffoPancake({
      merchantId: merchant,
      privateKey: normalizedPem,
      environment: isTest ? "test" : "prod",
    });
    const origin = env.NEXT_PUBLIC_SITE_URL
      ? new URL(env.NEXT_PUBLIC_SITE_URL).origin
      : new URL(request.url).origin;
    // Expired and refunded subscriptions still have a Waffo entitlement row.
    const firstMonth = await eligibleForIntro(env, plan, session);
    const result = await waffo.checkout.authenticated.create({
      productId,
      promotionCode: firstMonth ? "FSAKQZSD" : undefined,
      currency: "USD",
      buyerIdentity: session.user_sub,
      buyerEmail: session.user_email ?? undefined,
      metadata: { tier: plan, account: session.user_sub, ...(receipt ? { receipt } : {}) },
      withTrial: false,
      successUrl: `${origin}/api/pay/return` + (receipt ? "?receipt=" + receipt : ""),
    }, receipt ? { idempotencyKey: "mp3-" + receipt }
      : reminder ? { idempotencyKey: "resume-" + reminder } : undefined);
    // The SDK also builds a URL when the provider omits the buyer token.
    data = { checkoutUrl: result?.token ? result.checkoutUrl : undefined };
  } catch (err) {
    const provider_status = typeof err?.status === "number" ? err.status : undefined;
    await failCheckout(provider_status !== undefined ? "provider_error" : "provider_fetch_failed",
      provider_status !== undefined ? { provider_status } : {});
    return wantsHtml(request)
      ? html("Checkout failed", `We couldn’t open checkout. Try again in a moment.</p><p>${retry}`, 502)
      : json({ error: "checkout_failed" }, 502);
  }
  const target = data?.checkoutUrl ?? data?.checkout_url ?? data?.url;
  if (typeof target !== "string" || !URL.canParse(target) || new URL(target).protocol !== "https:") {
    await failCheckout("missing_checkout_url");
    return wantsHtml(request)
      ? html("Checkout failed", `The payment provider did not return a checkout page. Try again in a moment.</p><p>${retry}`, 502)
      : json({ error: "checkout_failed" }, 502);
  }
  try {
    await recordEvent(env, "checkout_started", url.pathname, attribution);
    await recordEvent(env, "checkout_opened", url.pathname, { ...attribution, tier_id: plan, product_id: productId });
  } catch {}
  await saveAbandoned(env, plan, identity, song);
  return new Response(null, { status: 302, headers: { Location: target, "Cache-Control": "no-store" } });
}

// GET /api/pay/return — the buyer's way back from the provider. Confirmation
// comes from the webhook; this page only reports honestly.
export async function payReturn(request, env, url) {
  const ok = !["cancel", "cancelled", "canceled", "failed"].includes(url.searchParams.get("status"));
  const receipt = url.searchParams.get("receipt");
  if (receipt && /^[a-f0-9]{32}$/.test(receipt)) {
    return new Response(null, { status: 302, headers: {
      Location: "/#mp3=" + receipt + (ok ? "" : "&cancelled=1"), "Cache-Control": "no-store",
    }});
  }
  return new Response(null, {
    status: 302,
    headers: {
      Location: ok ? "/pricing/?welcome=1" : "/pricing/?cancelled=1",
      "Cache-Control": "no-store",
    },
  });
}

// Waffo's webhook signature (https://waffo.com/docs/en/developer-docs/webhook/signature-verification,
// @waffo/pancake-ts src/webhooks.ts): the X-Waffo-Signature header carries
// "t=<unix milliseconds>,v1=<base64>", v1 = RSA-SHA256 over `${t}.${rawBody}` with
// Waffo's PUBLIC key (a test key and a production key). A timestamp older than
// 45 minutes or more than 1 minute ahead is rejected.
export const WAFFO_TOLERANCE_MS = 45 * 60 * 1000;
export const WAFFO_FUTURE_TOLERANCE_MS = 60 * 1000;

export function webhookEnvironment(env) {
  return env.SHIPSITE_ENVIRONMENT === "production" ? "production" : "test";
}

export function waffoWebhookPublicKey(env) {
  const isProd = webhookEnvironment(env) === "production";
  const own = isProd ? env.WAFFO_WEBHOOK_PUBLIC_KEY : env.WAFFO_TEST_WEBHOOK_PUBLIC_KEY;
  const builtIn = WAFFO_WEBHOOK_PUBLIC_KEYS[isProd ? "production" : "test"] ?? "";
  const clean = (pem) => String(pem).trim().replace(/^"|"$/g, "").replace(/\\n/g, "\n");
  // The owner's bound key wins; otherwise Waffo's published key for this environment.
  return own ? clean(own) : builtIn ? clean(builtIn) : null;
}

export function parseWaffoSignature(header) {
  const parts = Object.fromEntries(
    String(header ?? "")
      .split(",")
      .map((p) => {
        const i = p.indexOf("=");
        return i < 0 ? [] : [p.slice(0, i), p.slice(i + 1)]; // v1 is Base64: its "=" padding stays in the value
      })
      .filter((p) => p.length === 2)
      .map(([k, ...v]) => [k.trim(), v.join("=").trim()]),
  );
  return { t: parts.t ?? "", v1: parts.v1 ?? "" };
}

export async function importRsaKey(pem) {
  const der = Uint8Array.from(atob(pem.replace(/-----[^-]+-----|\s/g, "")), (c) => c.charCodeAt(0));
  return crypto.subtle.importKey("spki", der, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["verify"]);
}

// True only for a well-formed, in-time, correctly signed payload.
export async function verifyWebhookSignature(raw, header, publicKeyPem, now = Date.now()) {
  const { t, v1 } = parseWaffoSignature(header);
  if (!t || !v1 || !publicKeyPem) return false;
  const timestampMs = Number(t); // Waffo's t is a millisecond timestamp (SDK: Number(t))
  if (!Number.isFinite(timestampMs)) return false;
  if (now - timestampMs > WAFFO_TOLERANCE_MS || timestampMs - now > WAFFO_FUTURE_TOLERANCE_MS) return false;
  try {
    const sig = Uint8Array.from(atob(v1), (c) => c.charCodeAt(0));
    const key = await importRsaKey(publicKeyPem);
    return await crypto.subtle.verify("RSASSA-PKCS1-v1_5", key, sig, new TextEncoder().encode(`${t}.${raw}`));
  } catch {
    return false;
  }
}

const GRANT_EVENTS = new Set([
  "order.completed",
  "subscription.activated",
  "subscription.payment_succeeded",
  "subscription.renewed",
  "subscription.recovered",
  "subscription.plan_changed",
  "subscription.uncanceled",
]);
// No paid plan after these: the subscription ended, the payment failed or the
// money went back.
const END_EVENTS = new Set(["subscription.canceled", "subscription.expired", "subscription.past_due", "refund.succeeded", "order.refunded"]);
// The buyer cancelled, but the period is paid for: the plan runs to currentPeriodEnd.
const CANCEL_AT_END_EVENTS = new Set(["subscription.canceling"]);
// Stored and acknowledged; nothing to grant or take away.
const IGNORED_EVENTS = new Set(["refund.failed", "checkout.completed", "checkout.expired"]);

const PERIOD_MS = { day: 86400000, week: 604800000, month: 30 * 86400000, year: 365 * 86400000 };

// What a Waffo event says, read from its real schema (WebhookEventData of
// @waffo/pancake-ts): orderId, buyerEmail, merchantProvidedBuyerIdentity,
// orderMetadata, productMetadata, billingPeriod, currentPeriodEnd.
export function readWaffoEvent(event) {
  const data = event?.data ?? {};
  const orderMeta = data.orderMetadata && typeof data.orderMetadata === "object" ? data.orderMetadata : {};
  const productMeta = data.productMetadata && typeof data.productMetadata === "object" ? data.productMetadata : {};
  const mode = String(event?.mode ?? "").trim().toLowerCase();
  const type = String(event?.eventType ?? "").trim();
  const amount = type.startsWith("refund.") ? data.refundedAmount ?? data.amount : data.chargedAmount ?? data.amount;
  const paymentId = String(data.paymentId ?? "").trim();
  const currency = String(data.currency ?? "").toUpperCase();
  return {
    // Waffo shares entity IDs across event types. A retry keeps the business event key.
    id: event?.eventId ? type + "|" + event.eventId :
      type === "subscription.payment_succeeded" && paymentId ? type + "|" + paymentId : String(event?.id ?? "").trim()
      || [data.orderId, type, data.currentPeriodEnd, data.orderStatus, data.paymentStatus, data.refundStatus].filter(Boolean).join("|"),
    type,
    mode: mode === "prod" ? "production" : mode,
    paymentId,
    orderId: String(data.orderId ?? "").trim(),
    email: String(data.buyerEmail ?? "").trim().toLowerCase(),
    account: String(orderMeta.account ?? data.merchantProvidedBuyerIdentity ?? "").trim(),
    productId: String(data.productId ?? orderMeta.productId ?? "").trim(),
    tier: String(productMeta.shipsite_tier_id ?? orderMeta.tier ?? "").trim(),
    billingPeriod: String(data.billingPeriod ?? "").trim().toLowerCase(),
    currentPeriodEnd: String(data.currentPeriodEnd ?? "").trim(),
    currency,
    amountUsd: currency === "USD" && /^\d+(\.\d+)?$/.test(String(amount)) ? Number(amount) : null,
  };
}

function validUntilFor(info) {
  const end = Date.parse(info.currentPeriodEnd);
  if (Number.isFinite(end)) return new Date(end).toISOString();
  // No period end in the event: one billing period from now.
  const annual = info.billingPeriod === "yearly" || tiers[info.tier]?.period === "year";
  return new Date(Date.now() + (annual ? PERIOD_MS.year : PERIOD_MS[info.billingPeriod] ?? PERIOD_MS.month)).toISOString();
}

function matchClause(info) {
  if (info.orderId) return "(provider_order_id = ? OR provider_subscription_id = ?)";
  if (info.account) return "sub = ?";
  return "email = ?";
}
function matchValues(info) {
  return info.orderId ? [info.orderId, info.orderId] : [info.account || info.email || null];
}

// One verified billing event against the entitlement table. Exported so the
// grant, cancel, refund, expiry and replay rules are tested without opening
// sales (checks/entitlement.test.mjs). Idempotent: an event id is stored
// once, and a replay changes nothing.
export async function applyBillingEvent(env, event, route = "/api/pay/webhook") {
  const info = readWaffoEvent(event);
  if (!info.tier && info.productId) {
    // No tier metadata on the product: resolve it through this environment's product map.
    const map = productMapFor(env);
    info.tier = Object.keys(map).find((tier) => map[tier] === info.productId) ?? "";
  }
  if (!info.id || !info.type) return { error: "invalid_event", status: 400 };
  if (info.tier === "music-gift" || event.data?.orderMetadata?.gift ||
      event.data?.orderMerchantExternalId?.startsWith("gift_") ||
      (info.productId && info.productId === env.GIFT_PRODUCT_ID)) {
    return { ok: true, ...await giftEvent(env, event, info) };
  }
  const receipt = event.data?.orderMetadata?.receipt;
  if (receipt && ["order.completed", "subscription.payment_succeeded"].includes(info.type)) {
    const row = await env.DB.prepare("SELECT sub, tier FROM song_checkouts WHERE receipt=?").bind(receipt).first();
    if (row && (row.sub !== info.account || row.tier !== info.tier ||
        (info.productId && productMapFor(env)[row.tier] !== info.productId))) {
      return {error:"checkout_mismatch", status:409};
    }
    // A matching order is necessary, but never sufficient: the return endpoint
    // also requires the applied payment webhook and the active entitlement.
    if (row && info.orderId) await env.DB.prepare("UPDATE song_checkouts SET order_id=? WHERE receipt=? AND order_id IS NULL")
      .bind(info.orderId, receipt).run();
  }
  const inserted = await env.DB.prepare(
    "INSERT OR IGNORE INTO webhook_events (id, route, type, mode, order_id, account, tier, applied, note, received_at) VALUES (?, ?, ?, ?, ?, ?, ?, 0, NULL, ?)",
  )
    .bind(info.id, route, info.type, info.mode || null, info.orderId || null, info.account || null, info.tier || null, new Date().toISOString())
    .run();
  if (!inserted.meta?.changes) return { ok: true, duplicate: true, applied: false };
  const note = await applyEventToEntitlements(env, info);
  await env.DB.prepare("UPDATE webhook_events SET applied = ?, note = ? WHERE id = ?")
    .bind(note.applied ? 1 : 0, note.note ?? null, info.id)
    .run();
  return { ok: true, ...note };
}

async function applyEventToEntitlements(env, info) {
  if (IGNORED_EVENTS.has(info.type)) return { applied: false, note: "nothing_to_apply" };
  // A known tier grants itself; only the annual tiers name the plan they grant.
  const grants = info.tier ? (tiers[info.tier] ? (tiers[info.tier].grants ?? info.tier) : null) : undefined;
  if (GRANT_EVENTS.has(info.type)) {
    if (!info.account && !info.email) return { applied: false, note: "no_account" };
    if (!grants) return { applied: false, note: "unmapped_product" };
    // A payment can arrive after its refund. Never restore that payment's access.
    if (info.orderId && await env.DB.prepare(
      `SELECT 1 FROM webhook_events w
       LEFT JOIN shipsite_events e ON e.name='checkout_refunded' AND json_valid(e.props)
         AND json_extract(e.props,'$.webhook_id')=w.id
       WHERE w.order_id=? AND w.mode=? AND w.type IN ('refund.succeeded','order.refunded')
         AND (?='' OR coalesce(json_extract(e.props,'$.payment_id'),?)=?) LIMIT 1`
    ).bind(info.orderId, info.mode, info.paymentId, info.paymentId, info.paymentId).first()) {
      return { applied: false, note: "already_refunded" };
    }
    const plan = grants;
    let validUntil = validUntilFor(info);
    if (info.orderId && !info.currentPeriodEnd && info.type === "subscription.payment_succeeded") {
      const existing = await env.DB.prepare("SELECT valid_until FROM entitlements WHERE provider_order_id = ?")
        .bind(info.orderId).first();
      if (Date.parse(existing?.valid_until) > Date.now()) validUntil = existing.valid_until;
    }
    await env.DB.prepare(
      "INSERT INTO entitlements (sub, email, plan, provider, provider_subscription_id, provider_order_id, valid_until, cancel_at_period_end, updated_at) VALUES (?, ?, ?, 'waffo', ?, ?, ?, 0, ?) ON CONFLICT(sub) DO UPDATE SET email = excluded.email, plan = excluded.plan, provider_subscription_id = excluded.provider_subscription_id, provider_order_id = excluded.provider_order_id, valid_until = excluded.valid_until, cancel_at_period_end = 0, updated_at = excluded.updated_at",
    )
      .bind(info.account || info.email, info.email || null, String(plan), info.orderId || null, info.orderId || null, validUntil, new Date().toISOString())
      .run();
    // Activation and payment notifications can both arrive for one charge.
    if (info.type === "order.completed" || info.type === "subscription.payment_succeeded") await recordEvent(env, "checkout_completed", "/api/pay/webhook", {
      provider: "waffo", test: webhookEnvironment(env) === "test",
      plan_id: String(plan), offer_id: info.tier || String(plan),
      plan: String(plan),
      tier: info.tier || String(plan),
      amount_usd: typeof info.amountUsd === "number" ? info.amountUsd : null,
      currency: info.currency || null,
      period: info.billingPeriod || null,
      event_type: info.type,
      order_id: info.orderId || null, payment_id: info.paymentId || null, webhook_id: info.id,
    });
    // The plan is paid: the abandonment reminder has done its job and is
    // cleared, so a returning buyer is never asked to recover a paid plan.
    await clearAbandoned(env, { sub: info.account || undefined, email: info.email || undefined });
    // Fulfillment ledger: one row per sold promise (backend/tiers.json limits
    // only) for this order, with the billing period's target date and a
    // conservative cost estimate. A replayed event stops earlier in
    // applyBillingEvent, and a second notification for the same order updates
    // its rows instead of duplicating them.
    await recordFulfillment(env, {
      sub: info.account || info.email,
      orderId: info.orderId || null,
      tierId: info.tier || null,
      plan: String(plan),
      targetDate: validUntil,
    });
    return { applied: true, plan: String(plan), valid_until: validUntil };
  }
  if (END_EVENTS.has(info.type)) {
    const ended = await endPlan(env, info);
    if (info.type === "refund.succeeded" || info.type === "order.refunded") {
      await recordEvent(env, "checkout_refunded", "/api/pay/webhook", {
        provider: "waffo", test: webhookEnvironment(env) === "test",
        order_id: info.orderId || null, payment_id: info.paymentId || null, webhook_id: info.id,
        amount_usd: info.amountUsd, currency: info.currency || null, entitlement_matched: ended,
      });
    }
    return ended ? { applied: true, plan: "free" } : { applied: false, note: "no_matching_entitlement" };
  }
  if (CANCEL_AT_END_EVENTS.has(info.type)) {
    // Cancel-at-period-end: the plan stays until the period that was paid for ends.
    const until = Number.isFinite(Date.parse(info.currentPeriodEnd)) ? new Date(info.currentPeriodEnd).toISOString() : null;
    const res = await env.DB.prepare(
      "UPDATE entitlements SET cancel_at_period_end = 1, valid_until = COALESCE(?, valid_until), updated_at = ? WHERE " + matchClause(info),
    )
      .bind(until, new Date().toISOString(), ...matchValues(info))
      .run();
    return { applied: true, plan: "kept_until_period_end", valid_until: until, matched: Boolean(res.meta?.changes) };
  }
  return { applied: false, note: "unknown_event_type" };
}

async function endPlan(env, info) {
  const res = await env.DB.prepare(
    "UPDATE entitlements SET plan = 'free', valid_until = NULL, cancel_at_period_end = 0, updated_at = ? WHERE " + matchClause(info) + " AND plan != 'free'",
  )
    .bind(new Date().toISOString(), ...matchValues(info))
    .run();
  return Boolean(res.meta?.changes);
}

async function readVerifiedEvent(request, env) {
  const raw = await request.text();
  const key = waffoWebhookPublicKey(env);
  if (!key) return { response: json({ error: "webhook_not_configured" }, 503) };
  // A missing, stale, malformed or wrong signature is refused before anything is written.
  if (!(await verifyWebhookSignature(raw, request.headers.get("x-waffo-signature") ?? "", key))) {
    return { response: json({ error: "invalid_signature" }, 401) };
  }
  try {
    const event = JSON.parse(raw || "null");
    const info = readWaffoEvent(event);
    // Test events belong to the preview Worker, live events to production; neither is applied on the other.
    const expected = webhookEnvironment(env);
    if (info.mode !== expected) return { response: json({ error: "mode_mismatch" }, 400) };
    if (env.WAFFO_STORE_ID && event.storeId !== env.WAFFO_STORE_ID) return { response: json({ error: "store_mismatch" }, 400) };
    return { event, info };
  } catch {
    return { response: json({ error: "invalid_json" }, 400) };
  }
}

// POST /api/pay/webhook — Creator and Studio subscription events from Waffo.
// Signed events are verified and recorded even while sales are closed: a
// sandbox purchase made while the site is being built is real evidence.
export async function webhook(request, env) {
  const read = await readVerifiedEvent(request, env);
  if (read.response) return read.response;
  const outcome = await applyBillingEvent(env, read.event, "/api/pay/webhook");
  return json(outcome, outcome.status ?? 200);
}

// POST /api/audio-pro/webhook — Audio Tools PRO events. Audio PRO is its own
// Waffo product (never a Studio product, never an invented price). No product
// exists for it yet (backend/product-map.json), so a signed event is
// verified and recorded but grants nothing.
export async function audioProWebhook(request, env) {
  const read = await readVerifiedEvent(request, env);
  if (read.response) return read.response;
  if (read.info.tier !== "audio-pro") return json({ error: "not_audio_pro_product" }, 409);
  if (!productMapFor(env)["audio-pro"]) return json({ ok: true, applied: false, reason: "audio_pro_product_not_mapped" });
  const outcome = await applyBillingEvent(env, read.event, "/api/audio-pro/webhook");
  return json(outcome, outcome.status ?? 200);
}

// GET /api/pay/portal — manage or cancel an existing subscription.
export async function portal(request, env) {
  if (!salesOpen()) {
    return wantsHtml(request)
      ? html("Billing opens at launch", "There are no subscriptions to manage yet — checkout opens when the site launches.", 503)
      : json({ error: "sales_closed" }, 503);
  }
  const session = await sessionFor(env, request);
  if (!session) {
    const back = encodeURIComponent("/api/pay/portal");
    return wantsHtml(request)
      ? new Response(null, { status: 302, headers: { Location: `/api/auth/google/start?return=${back}`, "Cache-Control": "no-store" } })
      : json({ error: "login_required", sign_in: { url: `/api/auth/google/start?return=${back}` } }, 401);
  }
  const isTest = env.SHIPSITE_ENVIRONMENT !== "production";
  const merchantId = isTest ? env.PAYMENT_TEST_MERCHANT_ID : env.PAYMENT_MERCHANT_ID;
  const key = isTest ? env.PAYMENT_TEST_PRIVATE_KEY : env.PAYMENT_PRIVATE_KEY;
  const storeId = env.WAFFO_STORE_ID;
  if (!merchantId || !key || !storeId) {
    return wantsHtml(request)
      ? html("Billing isn't connected yet", "Open the Buyer Portal link in your Waffo order confirmation email to manage your subscription.", 503)
      : json({ error: "billing_not_configured" }, 503);
  }
  try {
    const waffo = new WaffoPancake({
      merchantId,
      privateKey: String(key).trim().replace(/^"|"$/g, "").replace(/\\n/g, "\n"),
      environment: isTest ? "test" : "prod",
    });
    // Use the same buyer identity as checkout. The SDK adds the portal token in the fragment.
    const { portalUrl } = await waffo.auth.createCustomerPortalLink({ storeId, buyerIdentity: session.user_sub });
    const target = new URL(portalUrl);
    if (target.protocol !== "https:" || target.username || target.password ||
        !/(^|\.)waffo\.(ai|com)$/.test(target.hostname) || !target.hash.startsWith("#token=")) {
      throw new Error("invalid_portal_link");
    }
    return new Response(null, { status: 302, headers: {
      Location: target.href, "Cache-Control": "no-store", "Referrer-Policy": "no-referrer",
    } });
  } catch {
    return wantsHtml(request)
      ? html("Billing is unavailable", 'Try again or open the Buyer Portal link in your Waffo order confirmation email. For help, <a href="/contact/#write">contact us</a>.', 502)
      : json({ error: "billing_unavailable" }, 502);
  }
}

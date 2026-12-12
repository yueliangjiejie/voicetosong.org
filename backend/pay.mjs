// Payment routes on the owner's payment provider (Waffo). While
// lib/site-config.json keeps publicSalesAllowed false, nothing is sold: the
// checkout, return, webhook and portal routes answer an honest "sales open at
// launch" state and no provider products, prices or webhooks are created.
import siteConfig from "../lib/site-config.json" with { type: "json" };
import tiers from "./tiers.json" with { type: "json" };
import { html, json, ownerContext, allowanceFor, sessionFor, recordEvent } from "./store.mjs";
import { WAFFO_WEBHOOK_PUBLIC_KEYS } from "./waffo-webhook-keys.mjs";
import productMap from "./product-map.json" with { type: "json" };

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

// GET /api/pay/checkout?plan=<tier id> — the pricing page's buy links land
// here. Signed-out browser navigations go to sign-in first; scripts get JSON.
export async function checkout(request, env, url) {
  const plan = url.searchParams.get("plan") ?? "";
  const badPlan = !PURCHASABLE.includes(plan);
  if (badPlan) return wantsHtml(request) ? html("Plan not found", "That plan link isn't valid — pick a plan on the pricing page.", 404) : json({ error: "unknown_plan" }, 404);
  // A valid buy click is a checkout event, whoever clicked it and wherever it
  // then goes (sign-in, sales-closed, the provider). Recording never breaks
  // the checkout itself.
  try {
    await recordEvent(env, "checkout", url.pathname, { plan });
  } catch {}
  if (!salesOpen()) {
    return wantsHtml(request)
      ? html(
          "Plans are not on sale yet",
          "Creator and Studio are listed with their planned prices on the pricing page. Checkout has not opened yet — nothing is charged before then, and the free song plays and shares in the meantime.",
          503,
        )
      : json({ error: "sales_closed" }, 503);
  }
  const session = await sessionFor(env, request);
  if (!session) {
    const back = encodeURIComponent(`/api/pay/checkout?plan=${plan}`);
    return wantsHtml(request)
      ? new Response(null, { status: 302, headers: { Location: `/api/auth/google/start?return=${back}`, "Cache-Control": "no-store" } })
      : json({ error: "login_required", sign_in: { url: `/api/auth/google/start?return=${back}` } }, 401);
  }
  const productId = productMapFor(env)[plan];
  if (!productId) {
    return wantsHtml(request)
      ? html("Checkout isn't connected yet", "This plan has no product on the payment platform yet. Nothing is charged.", 503)
      : json({ error: "checkout_not_configured" }, 503);
  }
  if (!env.PAYMENT_MERCHANT_ID) {
    return wantsHtml(request)
      ? html("Checkout isn't connected yet", "The site owner still needs to connect the payment account. Nothing is chargeable yet.", 503)
      : json({ error: "checkout_not_configured" }, 503);
  }
  const isTest = env.SHIPSITE_ENVIRONMENT !== "production";
  const merchant = isTest ? env.PAYMENT_TEST_MERCHANT_ID : env.PAYMENT_MERCHANT_ID;
  const key = isTest ? env.PAYMENT_TEST_PRIVATE_KEY : env.PAYMENT_PRIVATE_KEY;
  const res = await fetch("https://api.waffo.ai/v1/actions/checkout/create-session", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Store-Slug": merchant ?? "",
      Authorization: `Bearer ${key ?? ""}`,
    },
    body: JSON.stringify({
      productId,
      productType: "subscription",
      currency: "USD",
      metadata: { tier: plan, account: session.user_sub },
    }),
  });
  if (!res.ok) return html("Checkout failed", "The payment provider did not accept this checkout. Try again in a moment.", 502);
  const data = await res.json().catch(() => null);
  const target = data?.checkoutUrl ?? data?.checkout_url ?? data?.url;
  if (!target) return html("Checkout failed", "The payment provider did not return a checkout page. Try again in a moment.", 502);
  return new Response(null, { status: 302, headers: { Location: target, "Cache-Control": "no-store" } });
}

// GET /api/pay/return — the buyer's way back from the provider. Confirmation
// comes from the webhook; this page only reports honestly.
export async function payReturn(request, env, url) {
  const ok = url.searchParams.get("status") !== "cancel";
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
  return {
    // Waffo's delivery id when present; otherwise a stable key for the same state change.
    id: String(event?.id ?? "").trim()
      || [data.orderId, event?.eventType, data.currentPeriodEnd, data.orderStatus, data.paymentStatus, data.refundStatus].filter(Boolean).join("|"),
    type: String(event?.eventType ?? "").trim(),
    mode: String(event?.mode ?? "").trim().toLowerCase(),
    orderId: String(data.orderId ?? "").trim(),
    email: String(data.buyerEmail ?? "").trim().toLowerCase(),
    account: String(orderMeta.account ?? data.merchantProvidedBuyerIdentity ?? "").trim(),
    productId: String(data.productId ?? orderMeta.productId ?? "").trim(),
    tier: String(productMeta.shipsite_tier_id ?? orderMeta.tier ?? "").trim(),
    billingPeriod: String(data.billingPeriod ?? "").trim().toLowerCase(),
    currentPeriodEnd: String(data.currentPeriodEnd ?? "").trim(),
    amountUsd: typeof data.amount === "number" ? data.amount : typeof data.chargedAmount === "number" ? data.chargedAmount : null,
  };
}

function validUntilFor(info) {
  const end = Date.parse(info.currentPeriodEnd);
  if (Number.isFinite(end)) return new Date(end).toISOString();
  // No period end in the event: one billing period from now.
  return new Date(Date.now() + (PERIOD_MS[info.billingPeriod] ?? PERIOD_MS.month)).toISOString();
}

function matchClause(info) {
  if (info.account) return "sub = ?";
  if (info.email) return "email = ?";
  return "provider_order_id = ? OR provider_subscription_id = ?";
}
function matchValues(info) {
  if (info.account) return [info.account];
  if (info.email) return [info.email];
  return [info.orderId, info.orderId];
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
    if (grants === null) return { applied: false, note: "unmapped_product" };
    const plan = grants ?? "free";
    const validUntil = validUntilFor(info);
    await env.DB.prepare(
      "INSERT INTO entitlements (sub, email, plan, provider, provider_subscription_id, provider_order_id, valid_until, cancel_at_period_end, updated_at) VALUES (?, ?, ?, 'waffo', ?, ?, ?, 0, ?) ON CONFLICT(sub) DO UPDATE SET email = excluded.email, plan = excluded.plan, provider_subscription_id = excluded.provider_subscription_id, provider_order_id = excluded.provider_order_id, valid_until = excluded.valid_until, cancel_at_period_end = 0, updated_at = excluded.updated_at",
    )
      .bind(info.account || info.email, info.email || null, String(plan), info.orderId || null, info.orderId || null, validUntil, new Date().toISOString())
      .run();
    // A paid plan granted by a verified provider event is the checkout's success
    // moment: recorded once here, at the root of the payment flow, with the tier
    // and the amount the provider reports. Nothing about selling changes.
    await recordEvent(env, "checkout_completed", "/api/pay/webhook", {
      plan: String(plan),
      tier: info.tier || String(plan),
      amount_usd: typeof info.amountUsd === "number" ? info.amountUsd : null,
      currency: info.currency || null,
      period: info.period || null,
      event_type: info.type,
      order_id: info.orderId || null,
    });
    return { applied: true, plan: String(plan), valid_until: validUntil };
  }
  if (END_EVENTS.has(info.type)) {
    const ended = await endPlan(env, info);
    return ended ? { applied: true, plan: "free" } : { applied: false, note: "no_matching_entitlement" };
  }
  if (CANCEL_AT_END_EVENTS.has(info.type)) {
    // Cancel-at-period-end: the plan stays until the period that was paid for ends.
    const until = Number.isFinite(Date.parse(info.currentPeriodEnd)) ? new Date(info.currentPeriodEnd).toISOString() : null;
    const res = await env.DB.prepare(
      "UPDATE entitlements SET cancel_at_period_end = 1, valid_until = COALESCE(?, valid_until), updated_at = ? WHERE " + matchClause(info),
    )
      .bind(...(until ? [until] : []), new Date().toISOString(), ...matchValues(info))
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
    if (info.mode && info.mode !== expected) return { response: json({ error: "mode_mismatch" }, 400) };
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
  const merchant = waffoMerchant(env);
  const key = waffoKey(env);
  if (!merchant || !key) {
    return wantsHtml(request)
      ? html("Billing isn't connected yet", "The site owner still needs to connect the payment account. Nothing is charged.", 503)
      : json({ error: "billing_not_configured" }, 503);
  }
  // Waffo customer portal SSO (docs.waffo.ai, issue-session-token): a signed
  // request with the buyer's identity returns a one-time token; the portal page
  // then shows that buyer's subscriptions, where they are changed or cancelled.
  const body = JSON.stringify({ storeId: merchant, buyerIdentity: session.user_sub, purpose: "portal" });
  const timestamp = String(Math.floor(Date.now() / 1000));
  const signature = await signWaffoRequest(key, "POST", "/v1/actions/auth/issue-session-token", timestamp, body);
  if (!signature) {
    return wantsHtml(request) ? html("Billing is unavailable", "The billing page could not be opened. Try again in a moment.", 502) : json({ error: "billing_unavailable" }, 502);
  }
  const res = await fetch("https://api.waffo.ai/v1/actions/auth/issue-session-token", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Merchant-Id": merchant,
      "X-Timestamp": timestamp,
      "X-Signature": signature,
    },
    body,
  });
  const data = res.ok ? await res.json().catch(() => null) : null;
  const target = data?.portalUrl ?? data?.portal_url ?? data?.url;
  if (!target || !/^https:\/\//.test(String(target))) {
    return wantsHtml(request)
      ? html("Billing is unavailable", "The payment provider did not open the billing page. Try again in a moment, or write in through the contact form.", 502)
      : json({ error: "billing_unavailable" }, 502);
  }
  return new Response(null, { status: 302, headers: { Location: String(target), "Cache-Control": "no-store" } });
}

function waffoMerchant(env) {
  const isTest = env.SHIPSITE_ENVIRONMENT !== "production";
  return isTest ? env.PAYMENT_TEST_MERCHANT_ID : env.PAYMENT_MERCHANT_ID;
}

function waffoKey(env) {
  const isTest = env.SHIPSITE_ENVIRONMENT !== "production";
  return isTest ? env.PAYMENT_TEST_PRIVATE_KEY : env.PAYMENT_PRIVATE_KEY;
}

// RSA-SHA256 over "<METHOD>\n<path>\n<timestamp>\n<base64 sha256(body)>" with the
// merchant's private key (PEM or bare Base64 DER), Base64 output.
async function signWaffoRequest(key, method, path, timestamp, body) {
  try {
    let pem = String(key).trim().replace(/\\n/g, "\n");
    if (!pem.includes("-----BEGIN")) pem = `-----BEGIN PRIVATE KEY-----\n${pem.replace(/\s+/g, "").match(/.{1,64}/g).join("\n")}\n-----END PRIVATE KEY-----`;
    const der = Uint8Array.from(atob(pem.replace(/-----[^-]+-----|\s/g, "")), (c) => c.charCodeAt(0));
    const cryptoKey = await crypto.subtle.importKey("pkcs8", der, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["sign"]);
    const digest = btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(body)))));
    const signed = await crypto.subtle.sign("RSASSA-PKCS1-v1_5", cryptoKey, new TextEncoder().encode(`${method}\n${path}\n${timestamp}\n${digest}`));
    return btoa(String.fromCharCode(...new Uint8Array(signed)));
  } catch {
    return null;
  }
}

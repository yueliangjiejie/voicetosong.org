// Payment routes on the owner's payment provider (Waffo). While
// lib/site-config.json keeps publicSalesAllowed false, nothing is sold: the
// checkout, return, webhook and portal routes answer an honest "sales open at
// launch" state and no provider products, prices or webhooks are created.
import siteConfig from "../lib/site-config.json" with { type: "json" };
import { createRequire } from "node:module";
const tiers = createRequire(import.meta.url)("./tiers.json");
import { html, json, ownerContext, allowanceFor, sessionFor } from "./store.mjs";
import { createHmac } from "node:crypto";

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

const PURCHASABLE = ["creator", "creator-annual", "studio", "studio-annual"];

// GET /api/pay/checkout?plan=<tier id> — the pricing page's buy links land
// here. Signed-out browser navigations go to sign-in first; scripts get JSON.
export async function checkout(request, env, url) {
  const plan = url.searchParams.get("plan") ?? "";
  const badPlan = !PURCHASABLE.includes(plan);
  if (badPlan) return wantsHtml(request) ? html("Plan not found", "That plan link isn't valid — pick a plan on the pricing page.", 404) : json({ error: "unknown_plan" }, 404);
  if (!salesOpen()) {
    return wantsHtml(request)
      ? html(
          "Sales open at launch",
          "Plans are listed with their full prices on the pricing page. Checkout opens when the site launches — nothing is charged before then.",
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
      productId: plan,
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

// POST /api/pay/webhook — purchase and subscription events from the provider.
// Verified with the provider's signature; grants the plan in entitlements.
export async function webhook(request, env) {
  if (!salesOpen()) return json({ error: "sales_closed" }, 503);
  const signature = request.headers.get("x-waffo-signature") ?? "";
  const raw = await request.text();
  const key = env.WAFFO_WEBHOOK_KEY ?? env.PAYMENT_PRIVATE_KEY;
  if (!key) return json({ error: "webhook_not_configured" }, 503);
  const expected = parts.v1 ?? "";
  if (!verifyWebhookSignature(raw, signature, key)) return json({ error: "invalid_signature" }, 401);
  const outcome = await applyBillingEvent(env, JSON.parse(raw || "{}"));
  if (outcome instanceof Response) return outcome;
  return json(outcome, outcome.status ?? 200);
}

export function verifyWebhookSignature(raw, header, key) {
  const parts = Object.fromEntries(String(header ?? "").split(",").map((p) => p.split("=")));
  const expected = parts.v1 ?? "";
  const mac = createHmac("sha256", String(key ?? "")).update(`${parts.t ?? ""}.${raw}`).digest("hex");
  return Boolean(expected) && mac === expected;
}

// One verified billing event against the entitlement table. Exported so the
// cancel/refund rules are tested without opening sales (checks/entitlement.test.mjs).
export async function applyBillingEvent(env, event) {
  const tier = event?.metadata?.tier ?? event?.tier;
  const account = event?.metadata?.account ?? event?.account;
  if (event?.type === "purchase" || event?.type === "subscription_started" || event?.type === "subscription_renewed") {
    const grants = tiers[tier]?.grants ?? tier;
    await env.DB.prepare(
      "INSERT INTO entitlements (sub, email, plan, provider, provider_subscription_id, updated_at) VALUES (?, ?, ?, 'waffo', ?, ?) ON CONFLICT(sub) DO UPDATE SET plan = excluded.plan, provider_subscription_id = excluded.provider_subscription_id, updated_at = excluded.updated_at",
    )
      .bind(String(account ?? ""), null, String(grants ?? "free"), event?.subscription_id ?? null, new Date().toISOString())
      .run();
  }
  if (event?.type === "subscription_cancelled" || event?.type === "refund") {
    // A cancelled or refunded order never keeps the paid plan. Match the
    // account, and when the event carries no account, the subscription id.
    const nowIso = new Date().toISOString();
    const subId = event?.subscription_id ? String(event.subscription_id) : null;
    if (account) {
      await env.DB.prepare("UPDATE entitlements SET plan = 'free', updated_at = ? WHERE sub = ?")
        .bind(nowIso, String(account))
        .run();
    }
    if (subId) {
      await env.DB.prepare("UPDATE entitlements SET plan = 'free', updated_at = ? WHERE provider_subscription_id = ?")
        .bind(nowIso, subId)
        .run();
    }
    if (!account && !subId) return { error: "no_account", status: 400 };
  }
  return { ok: true };
}

// GET /api/pay/portal — manage or cancel an existing subscription.
export async function portal(request, env) {
  if (!salesOpen()) {
    return wantsHtml(request)
      ? html("Billing opens at launch", "There are no subscriptions to manage yet — checkout opens when the site launches.", 503)
      : json({ error: "sales_closed" }, 503);
  }
  const ctx = await ownerContext(env, request);
  if (ctx.kind === "anon") return json({ error: "login_required" }, 401);
  return json({ error: "portal_not_configured" }, 503);
}

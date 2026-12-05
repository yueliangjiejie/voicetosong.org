import { WaffoPancake, verifyWebhook } from '@waffo/pancake-ts';
import { AUDIO_PRO_PREVIEW } from '../lib/audio/pro-policy.mjs';
import { json, sessionFor } from './store.mjs';

// Explicitly closed until merchant/product configuration and payment acceptance pass.
export const audioProSalesOpen = env => !AUDIO_PRO_PREVIEW && env.AUDIO_PRO_SALES_ENABLED === 'true';
const environment = env => env.SHIPSITE_ENVIRONMENT === 'production' ? 'prod' : 'test';
const config = env => {
  const prefix = environment(env) === 'prod' ? 'WAFFO_PROD_' : 'WAFFO_TEST_';
  return { merchantId: env[`${prefix}MERCHANT_ID`], privateKey: env[`${prefix}PRIVATE_KEY`], storeId: env[`${prefix}STORE_ID`], productId: env[`${prefix}AUDIO_PRO_PRODUCT_ID`], environment: environment(env) };
};
const clientFor = env => {
  const c = config(env);
  if (!c.merchantId || !c.privateKey || !c.storeId || !c.productId) throw new Error('payment_not_configured');
  return new WaffoPancake({ merchantId: c.merchantId, privateKey: c.privateKey.replace(/\\n/g, '\n'), environment: c.environment });
};
const date = value => typeof value === 'string' && Number.isFinite(Date.parse(value)) ? new Date(value).toISOString() : null;
const period = value => Number.isInteger(value) && value > 0 ? value : null;
export function normalizeAudioEvent(event) {
  const d = event?.data;
  if (!d || typeof event.eventId !== 'string' || typeof d.orderId !== 'string' || typeof d.merchantProvidedBuyerIdentity !== 'string' || !date(event.timestamp)) throw new Error('invalid_event');
  const accepted = ['subscription.activated', 'subscription.renewed', 'subscription.recovered', 'subscription.canceling', 'subscription.uncanceled', 'subscription.canceled', 'subscription.past_due', 'refund.succeeded'];
  if (!accepted.includes(event.eventType)) return null;
  const at = date(event.timestamp);
  const details = { period: period(d.periodNumber), start: date(d.currentPeriodStart), end: date(d.currentPeriodEnd) };
  if (event.eventType === 'refund.succeeded') {
    if (d.refundStatus !== 'succeeded' || typeof d.paymentId !== 'string') throw new Error('invalid_refund');
    const money = v => typeof v === 'string' && /^\d+(\.\d{1,2})?$/.test(v) ? Math.round(Number(v) * 100) : null;
    details.payment = d.paymentId; details.refund = money(d.refundedAmount); details.charged = money(d.originalChargedAmount);
  }
  return { key: JSON.stringify([event.mode, event.eventType, event.eventId]), order_id: d.orderId, sub: d.merchantProvidedBuyerIdentity, environment: event.mode, event_at: at, event_type: event.eventType, details };
}
// Recompute from the immutable verified ledger: arrival order never decides access.
export function audioAccess(events, now = Date.now()) {
  const orders = new Map();
  for (const row of [...events].sort((a, b) => a.event_at.localeCompare(b.event_at) || a.event_type.localeCompare(b.event_type))) {
    const d = typeof row.details === 'string' ? JSON.parse(row.details) : row.details;
    const state = orders.get(row.order_id) ?? { start: null, end: null, period: null, status: 'pending', refunds: new Map(), review: false };
    if (['subscription.activated', 'subscription.renewed', 'subscription.recovered'].includes(row.event_type) && d.end && d.start && d.period && Date.parse(d.end) > Date.parse(d.start)) {
      state.start = d.start; state.end = d.end; state.period = d.period; state.status = 'active';
    } else if (['subscription.canceling', 'subscription.uncanceled', 'subscription.canceled', 'subscription.past_due'].includes(row.event_type)) {
      // A status event never extends the paid period. Cancellation keeps paid-through access.
      state.status = row.event_type.slice(13);
    } else if (row.event_type === 'refund.succeeded') {
      if (!d.payment || !d.period || d.refund === null || d.charged === null) state.review = true;
      else {
        const r = state.refunds.get(d.payment) ?? { amount: 0, charged: d.charged, period: d.period };
        r.amount += d.refund; state.refunds.set(d.payment, r);
      }
    }
    orders.set(row.order_id, state);
  }
  const active = [...orders.values()].filter(s => s.start && Date.parse(s.start) <= now && s.end && Date.parse(s.end) > now && ![...s.refunds.values()].some(r => r.period === s.period && r.charged > 0 && r.amount >= r.charged));
  const best = active.sort((a,b) => b.end.localeCompare(a.end))[0];
  return { pro: Boolean(best), paid_through: best?.end ?? null, cancel_at_period_end: Boolean(best && ['canceling','canceled'].includes(best.status)), refund_review: [...orders.values()].some(s => s.review) };
}
async function accessFor(env, sub) {
  const rows = await env.DB.prepare('SELECT order_id, event_at, event_type, details FROM audio_pro_events WHERE sub = ? AND environment = ?').bind(sub, environment(env)).all();
  return audioAccess(rows.results ?? []);
}
export async function audioProStatus(request, env) {
  const session = await sessionFor(env, request);
  const sales = audioProSalesOpen(env);
  const access = session ? await accessFor(env, session.user_sub) : { pro: false, paid_through: null, cancel_at_period_end: false, refund_review: false };
  return json({ product: 'audio_tools_pro', signed_in: Boolean(session), sales_open: sales, preview: AUDIO_PRO_PREVIEW, advanced_access: AUDIO_PRO_PREVIEW || access.pro, ...access });
}
function sameOrigin(request, url) { return request.headers.get('origin') === url.origin; }
export async function audioProCheckout(request, env, url) {
  if (!sameOrigin(request, url)) return json({ error: 'invalid_origin' },403);
  if (!audioProSalesOpen(env)) return json({ error: 'sales_closed' },503);
  const session = await sessionFor(env, request);
  if (!session) return json({ error: 'login_required' },401);
  if ((await accessFor(env, session.user_sub)).pro) return json({ error: 'already_subscribed' },409);
  // Reuse a recent server-owned intent to prevent accidental double-click sessions.
  const recent = await env.DB.prepare('SELECT id FROM audio_pro_checkouts WHERE sub = ? AND environment = ? AND created_at > ? LIMIT 1').bind(session.user_sub, environment(env), new Date(Date.now()-30*60000).toISOString()).first();
  if (recent) return json({ error: 'checkout_pending', message: 'Use your existing checkout or try again after 30 minutes.' },409);
  const client = clientFor(env), c = config(env), id = crypto.randomUUID();
  const inserted = await env.DB.prepare('INSERT INTO audio_pro_checkouts(id, sub, environment, product_id, created_at) SELECT ?,?,?,?,? WHERE NOT EXISTS (SELECT 1 FROM audio_pro_checkouts WHERE sub = ? AND environment = ? AND created_at > ?)').bind(id, session.user_sub, c.environment, c.productId, new Date().toISOString(), session.user_sub, c.environment, new Date(Date.now()-30*60000).toISOString()).run();
  if (!inserted.meta?.changes) return json({ error: 'checkout_pending' },409);
  try {
    const result = await client.checkout.authenticated.create({ productId: c.productId, productType: 'subscription', withTrial: false, currency: 'USD', buyerIdentity: session.user_sub, buyerEmail: session.user_email ?? undefined, metadata: { audio_pro_intent: id }, successUrl: `${url.origin}/change-audio-speed/?purchase=confirming` });
    return json({ checkout_url: result.checkoutUrl });
  } catch { return json({ error: 'checkout_unavailable' },502); }
}
export async function audioProPortal(request, env, url) {
  if (!sameOrigin(request,url)) return json({ error: 'invalid_origin' },403);
  const session = await sessionFor(env, request);
  if (!session) return json({ error: 'login_required' },401);
  try {
    const result = await clientFor(env).auth.createCustomerPortalLink({ storeId: config(env).storeId, buyerIdentity: session.user_sub });
    return json({ portal_url: result.portalUrl },200,{ 'Referrer-Policy': 'no-referrer' });
  } catch { return json({ error: 'portal_unavailable' },503); }
}
export async function audioProWebhook(request, env) {
  const raw = await request.text();
  if (raw.length > 128000) return json({ error: 'payload_too_large' },413);
  let event;
  try { event = verifyWebhook(raw, request.headers.get('x-waffo-signature') ?? '', { environment: environment(env), ...(env[environment(env) === 'prod' ? 'WAFFO_PROD_WEBHOOK_PUBLIC_KEY' : 'WAFFO_TEST_WEBHOOK_PUBLIC_KEY'] ? { publicKey: env[environment(env) === 'prod' ? 'WAFFO_PROD_WEBHOOK_PUBLIC_KEY' : 'WAFFO_TEST_WEBHOOK_PUBLIC_KEY'] } : {}) }); } catch { return json({ error: 'invalid_signature' },401); }
  const c = config(env);
  if (!c.storeId || event.mode !== c.environment || event.storeId !== c.storeId) return json({ error: 'environment_or_store_mismatch' },403);
  // Only merchant-controlled product metadata can identify a sellable PRO product.
  if (event.data?.productMetadata?.audio_tools_product_id !== c.productId) return json({ ignored: true });
  const intent = await env.DB.prepare('SELECT sub, environment, product_id FROM audio_pro_checkouts WHERE id = ?').bind(event.data?.orderMetadata?.audio_pro_intent ?? '').first();
  if (!intent || intent.sub !== event.data?.merchantProvidedBuyerIdentity || intent.environment !== c.environment || intent.product_id !== c.productId) return json({ error: 'unknown_checkout' },409);
  if (event.data.currency !== 'USD') return json({ error: 'currency_mismatch' },400);
  if (['subscription.activated','subscription.renewed','subscription.recovered'].includes(event.eventType) && event.data.billingPeriod !== 'monthly') return json({ error: 'billing_period_mismatch' },400);
  let row;
  try { row = normalizeAudioEvent(event); } catch { return json({ error: 'invalid_event' },400); }
  if (!row) return json({ ignored: true });
  await env.DB.prepare('INSERT OR IGNORE INTO audio_pro_events(event_key,order_id,sub,environment,event_at,event_type,details) VALUES (?,?,?,?,?,?,?)').bind(row.key,row.order_id,row.sub,row.environment,row.event_at,row.event_type,JSON.stringify(row.details)).run();
  return json({ ok: true });
}

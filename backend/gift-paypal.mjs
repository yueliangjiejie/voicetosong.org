import { Buffer } from 'node:buffer';
export const PAYPAL_GIFT = 'paypal-sandbox:music-gift';
export const PAYPAL_LIVE_GIFT = 'paypal-live:music-gift';
const SITE = 'https://voicetosong.org';
const PROFILES = {
  sandbox: {key:'PAYPAL_SANDBOX_', api:'https://api-m.sandbox.paypal.com', legacyApi:'https://api.sandbox.paypal.com', approve:'https://www.sandbox.paypal.com', product:PAYPAL_GIFT, prefix:'paypal-sandbox:'},
  live: {key:'PAYPAL_LIVE_', api:'https://api-m.paypal.com', legacyApi:'https://api.paypal.com', approve:'https://www.paypal.com', product:PAYPAL_LIVE_GIFT, prefix:'paypal-live:'},
};
const ORDER = /^[A-Z0-9]{10,32}$/;
function allowedOrigin(url) {
  try {
    const u=new URL(url);
    return !u.username&&!u.password&&!u.search&&!u.hash&&u.pathname==='/' ? u.origin : null;
  } catch { return null; }
}
export function paypalGiftMode(env, origin=allowedOrigin(env.NEXT_PUBLIC_SITE_URL)) {
  if (!origin || allowedOrigin(origin)!==origin) return null;
  const expected=allowedOrigin(env.NEXT_PUBLIC_SITE_URL);
  if (env.SHIPSITE_ENVIRONMENT==='production') return origin===SITE && expected===SITE ? 'live' : null;
  if (origin===SITE) return null;
  if (env.SHIPSITE_ENVIRONMENT==='preview') return origin===expected && origin.startsWith('https://') ? 'sandbox' : null;
  if (env.SHIPSITE_ENVIRONMENT==='local' && ['localhost','127.0.0.1','[::1]'].includes(new URL(origin).hostname)) return 'sandbox';
  return null;
}
export function paypalGiftProduct(mode) { return PROFILES[mode]?.product || null; }
export function paypalGiftProductMode(product) { return Object.keys(PROFILES).find(mode=>PROFILES[mode].product===product) || null; }
export function paypalGiftOrderKey(mode, orderId) { return PROFILES[mode]?.prefix+orderId; }
export function paypalGiftRequested(env, origin) {
  if (env.SHIPSITE_ENVIRONMENT==='production') return origin===SITE && env.PAYPAL_LIVE_GIFTS==='true';
  if (origin===SITE) return false;
  return ['preview','local'].includes(env.SHIPSITE_ENVIRONMENT) && env.PAYPAL_SANDBOX_GIFTS==='true';
}
function config(env,origin) {
  const mode=paypalGiftMode(env,origin);
  if (!mode || !env.DB) return null;
  const profile=PROFILES[mode];
  const key=profile.key;
  const client=env[key+'CLIENT_ID'], secret=env[key+'CLIENT_SECRET'], merchant=env[key+'MERCHANT_ID'], webhook=env[key+'GIFT_WEBHOOK_ID'];
  if (![client,secret,merchant,webhook].every(value=>typeof value==='string' && value.trim()===value && value.length>0)) return null;
  return {...profile,mode,client,secret,merchant,webhook};
}
export function paypalGiftReady(env,origin) {
  const cfg=config(env,origin);
  return !!cfg && paypalGiftRequested(env,origin) && (cfg.mode!=='live' || !!(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET));
}
export function paypalGiftWebhookReady(env,origin) { return !!config(env,origin); }
function moneyMatches(amount, price) { return amount?.currency_code === 'USD' && amount?.value === price; }
export function paypalGiftCaptured(order, {id, orderId, merchantId, price}) {
  if (order?.id !== orderId || order.status !== 'COMPLETED' || order.purchase_units?.length !== 1) return false;
  const [unit] = order.purchase_units;
  const captures = unit.payments?.captures;
  return unit.reference_id === id && unit.custom_id === id && unit.payee?.merchant_id === merchantId && moneyMatches(unit.amount, price) && captures?.length === 1 && captures[0].status === 'COMPLETED' && captures[0].final_capture === true && moneyMatches(captures[0].amount, price) && ORDER.test(captures[0].id || '');
}
async function paypal(cfg, fetcher) {
  if (!cfg) throw Error('PayPal gift checkout closed');
  const credentials = Buffer.from(cfg.client + ':' + cfg.secret).toString('base64');
  const auth = await fetcher(cfg.api + '/v1/oauth2/token', {method:'POST',redirect:'error',signal:AbortSignal.timeout(15000),headers:{Authorization:'Basic '+credentials, 'Content-Type':'application/x-www-form-urlencoded'}, body:'grant_type=client_credentials'});
  if (!auth.ok) throw Error('PayPal auth failed');
  const {access_token} = await auth.json();
  if (!access_token) throw Error('PayPal missing token');
  return async (path, options={})=>fetcher(cfg.api + path,{redirect:'error',signal:AbortSignal.timeout(15000),...options,headers:{Authorization:'Bearer '+access_token, 'Content-Type':'application/json', ...options.headers}});
}
export async function openPaypalGift(env, {id,price,origin}, fetcher=fetch) {
  if(!paypalGiftReady(env,origin)) throw Error('PayPal gift checkout closed');
  const cfg=config(env,origin);
  const call = await paypal(cfg, fetcher);
  const returnUrl = new URL('/music-gift/?order='+id+'&paypal=return', origin).href;
  const cancelUrl = new URL('/music-gift/?order='+id+'&paypal=cancel', origin).href;
  const res = await call('/v2/checkout/orders',{method:'POST',headers:{'PayPal-Request-Id':'gc-'+id},body:JSON.stringify({intent:'CAPTURE',purchase_units:[{reference_id:id,custom_id:id,description:'VoiceToSong Music Gift',payee:{merchant_id:cfg.merchant},amount:{currency_code:'USD',value:price}}],payment_source:{paypal:{experience_context:{return_url:returnUrl,cancel_url:cancelUrl,user_action:'PAY_NOW',shipping_preference:'NO_SHIPPING'}}}})});
  if (!res.ok) throw Error('PayPal order unavailable');
  const order = await res.json();
  if (!ORDER.test(order.id || '')) throw Error('PayPal order invalid');
  const action = order.links?.find(x=>x.rel==='payer-action' || x.rel==='approve');
  const approveUrl = new URL(action?.href);
  if (approveUrl.origin!==cfg.approve || approveUrl.username || approveUrl.password || approveUrl.pathname!=='/checkoutnow' || approveUrl.searchParams.get('token')!==order.id) throw Error('PayPal approval invalid');
  return {orderId:order.id,url:approveUrl.href};
}
export async function capturePaypalGiftId(env,{id,orderId,price,origin},fetcher=fetch) {
  if (!paypalGiftReady(env,origin) || !ORDER.test(orderId)) return false;
  const cfg=config(env,origin);
  const call = await paypal(cfg,fetcher);
  const matches = order=>paypalGiftCaptured(order,{id,orderId,price,merchantId:cfg.merchant});
  const path = '/v2/checkout/orders/'+orderId;
  const read = async ()=> { const r=await call(path); if (!r.ok) throw Error('PayPal order read failed'); return r.json(); };
  const before = await read();
  if (matches(before)) return before.purchase_units[0].payments.captures[0].id;
  const unit = before.purchase_units?.[0];
  if (before.id!==orderId || before.status!=='APPROVED' || before.purchase_units?.length!==1 || unit?.reference_id!==id || unit?.custom_id!==id || unit?.payee?.merchant_id!==cfg.merchant || !moneyMatches(unit?.amount,price)) return false;
  // Stable request ID, and reconcile using the provider even if capture timed out.
  try { await call(path+'/capture',{method:'POST',headers:{'PayPal-Request-Id':'gx-'+id},body:'{}'}); } catch {}
  const after = await read();
  return matches(after) && after.purchase_units[0].payments.captures[0].id;
}

export async function capturePaypalGift(env, args, fetcher=fetch) { return !!await capturePaypalGiftId(env,args,fetcher); }

function providerPath(raw,cfg,pattern) {
  try {
    const link=new URL(raw);
    if (![cfg.api,cfg.legacyApi].includes(link.origin) || link.username || link.password || link.search || link.hash) return null;
    return pattern.exec(link.pathname);
  } catch { return null; }
}
function captureIdForEvent(event,cfg) {
  const source=event?.resource;
  const explicit=source?.supplementary_data?.related_ids?.capture_id;
  if (ORDER.test(explicit || '')) return explicit;
  for (const link of Array.isArray(source?.links) ? source.links : []) {
    if (link.rel!=='up') continue;
    const id=providerPath(link.href,cfg,/^\/v2\/payments\/captures\/([A-Z0-9]{10,32})$/)?.[1];
    if (id) return id;
  }
  return event?.event_type==='PAYMENT.CAPTURE.REVERSED' && event.resource_type==='capture' && ORDER.test(source?.id || '') ? source.id : null;
}
export async function verifiedPaypalGiftRevocation(env,headers,event,price,fetcher=fetch,origin) {
  const cfg=config(env,origin);
  if (!cfg) return {status:503};
  if (!['PAYMENT.CAPTURE.REFUNDED','PAYMENT.CAPTURE.REVERSED'].includes(event?.event_type)) return {status:200};
  const fields=Object.fromEntries(['auth_algo','cert_url','transmission_id','transmission_sig','transmission_time'].map(k=>[k,headers.get('paypal-'+k.replaceAll('_','-'))]));
  if (Object.values(fields).some(x=>!x || x.length>2048) || !providerPath(fields.cert_url,cfg,/^\/v1\/notifications\/certs\/[A-Za-z0-9-]+$/)) return {status:400};
  const call=await paypal(cfg,fetcher);
  const verify=await call('/v1/notifications/verify-webhook-signature',{method:'POST',body:JSON.stringify({...fields,webhook_id:cfg.webhook,webhook_event:event})});
  if (!verify.ok) return {status:503};
  if ((await verify.json()).verification_status!=='SUCCESS') return {status:401};
  const captureId=captureIdForEvent(event,cfg);
  if (!captureId) return {status:400};
  const latest=await call('/v2/payments/captures/'+captureId);
  if (!latest.ok) return {status:503};
  const capture=await latest.json();
  if (capture?.id!==captureId || !moneyMatches(capture.amount,price)) return {status:400};
  if (capture.status==='REFUNDED' || event.event_type==='PAYMENT.CAPTURE.REVERSED' ||
      (event.resource?.status==='COMPLETED' && moneyMatches(event.resource?.amount,price))) return {status:200,captureId};
  if (capture.status==='PARTIALLY_REFUNDED') return {status:200};
  return {status:503};
}

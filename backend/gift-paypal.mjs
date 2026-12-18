import { Buffer } from 'node:buffer';
export const PAYPAL_GIFT = 'paypal-sandbox:music-gift';
export const paypalGiftOrderPrefix = 'paypal-sandbox:';
const BASE = 'https://api-m.sandbox.paypal.com';
const ORDER = /^[A-Z0-9]{10,32}$/;
function paypalSandboxCredentialsReady(env) {
  return ['local', 'preview'].includes(env.SHIPSITE_ENVIRONMENT) && !!env.DB && !!env.PAYPAL_SANDBOX_CLIENT_ID && !!env.PAYPAL_SANDBOX_CLIENT_SECRET && !!env.PAYPAL_SANDBOX_MERCHANT_ID;
}
export function paypalGiftReady(env) { return paypalSandboxCredentialsReady(env) && env.PAYPAL_SANDBOX_GIFTS==='true' && !!env.PAYPAL_SANDBOX_GIFT_WEBHOOK_ID; }
export function paypalGiftWebhookReady(env) { return paypalSandboxCredentialsReady(env) && !!env.PAYPAL_SANDBOX_GIFT_WEBHOOK_ID; }
function moneyMatches(amount, price) { return amount?.currency_code === 'USD' && amount?.value === price; }
export function paypalGiftCaptured(order, {id, orderId, merchantId, price}) {
  if (order?.id !== orderId || order.status !== 'COMPLETED' || order.purchase_units?.length !== 1) return false;
  const [unit] = order.purchase_units;
  const captures = unit.payments?.captures;
  return unit.reference_id === id && unit.custom_id === id && unit.payee?.merchant_id === merchantId && moneyMatches(unit.amount, price) && captures?.length === 1 && captures[0].status === 'COMPLETED' && captures[0].final_capture === true && moneyMatches(captures[0].amount, price) && ORDER.test(captures[0].id || '');
}
async function paypal(env, fetcher) {
  if (!paypalSandboxCredentialsReady(env)) throw Error('PayPal gift checkout closed');
  const credentials = Buffer.from(env.PAYPAL_SANDBOX_CLIENT_ID + ':' + env.PAYPAL_SANDBOX_CLIENT_SECRET).toString('base64');
  const auth = await fetcher(BASE + '/v1/oauth2/token', {method:'POST', headers:{Authorization:'Basic '+credentials, 'Content-Type':'application/x-www-form-urlencoded'}, body:'grant_type=client_credentials'});
  if (!auth.ok) throw Error('PayPal auth failed');
  const {access_token} = await auth.json();
  if (!access_token) throw Error('PayPal missing token');
  return async (path, options={})=>fetcher(BASE + path,{...options,headers:{Authorization:'Bearer '+access_token, 'Content-Type':'application/json', ...options.headers}});
}
export async function openPaypalGift(env, {id,price,origin}, fetcher=fetch) {
  if(!paypalGiftReady(env)) throw Error('PayPal gift checkout closed');
  const call = await paypal(env, fetcher);
  const returnUrl = new URL('/music-gift/?order='+id+'&paypal=return', origin).href;
  const cancelUrl = new URL('/music-gift/?order='+id+'&paypal=cancel', origin).href;
  const res = await call('/v2/checkout/orders',{method:'POST',headers:{'PayPal-Request-Id':'gc-'+id},body:JSON.stringify({intent:'CAPTURE',purchase_units:[{reference_id:id,custom_id:id,description:'VoiceToSong Music Gift',payee:{merchant_id:env.PAYPAL_SANDBOX_MERCHANT_ID},amount:{currency_code:'USD',value:price}}],payment_source:{paypal:{experience_context:{return_url:returnUrl,cancel_url:cancelUrl,user_action:'PAY_NOW',shipping_preference:'NO_SHIPPING'}}}})});
  if (!res.ok) throw Error('PayPal order unavailable');
  const order = await res.json();
  if (!ORDER.test(order.id || '')) throw Error('PayPal order invalid');
  const action = order.links?.find(x=>x.rel==='payer-action' || x.rel==='approve');
  const approveUrl = new URL(action?.href);
  if (approveUrl.origin!=='https://www.sandbox.paypal.com' || approveUrl.username || approveUrl.password || approveUrl.pathname!=='/checkoutnow' || approveUrl.searchParams.get('token')!==order.id) throw Error('PayPal approval invalid');
  return {orderId:order.id,url:approveUrl.href};
}
export async function capturePaypalGiftId(env,{id,orderId,price},fetcher=fetch) {
  if (!paypalGiftReady(env) || !ORDER.test(orderId)) return false;
  const call = await paypal(env,fetcher);
  const matches = order=>paypalGiftCaptured(order,{id,orderId,price,merchantId:env.PAYPAL_SANDBOX_MERCHANT_ID});
  const path = '/v2/checkout/orders/'+orderId;
  const read = async ()=> { const r=await call(path); if (!r.ok) throw Error('PayPal order read failed'); return r.json(); };
  const before = await read();
  if (matches(before)) return before.purchase_units[0].payments.captures[0].id;
  const unit = before.purchase_units?.[0];
  if (before.id!==orderId || before.status!=='APPROVED' || before.purchase_units?.length!==1 || unit?.reference_id!==id || unit?.custom_id!==id || unit?.payee?.merchant_id!==env.PAYPAL_SANDBOX_MERCHANT_ID || !moneyMatches(unit?.amount,price)) return false;
  // Stable request ID, and reconcile using the provider even if capture timed out.
  try { await call(path+'/capture',{method:'POST',headers:{'PayPal-Request-Id':'gx-'+id},body:'{}'}); } catch {}
  const after = await read();
  return matches(after) && after.purchase_units[0].payments.captures[0].id;
}

export async function capturePaypalGift(env, args, fetcher=fetch) { return !!await capturePaypalGiftId(env,args,fetcher); }
function captureIdForEvent(event) {
  const source=event?.resource;
  const explicit=source?.supplementary_data?.related_ids?.capture_id;
  if(ORDER.test(explicit||''))return explicit;
  for(const link of source?.links||[]){
    if(link.rel!=='up'||typeof link.href!=='string')continue;
    const id=link.href.match(/^https:\/\/api(?:-m)?\.sandbox\.paypal\.com\/v2\/payments\/captures\/([A-Z0-9]{10,32})$/)?.[1];
    if(id)return id;
  }
  return event?.event_type==='PAYMENT.CAPTURE.REVERSED' && event.resource_type==='capture' && ORDER.test(source?.id||'')?source.id:null;
}
export async function verifiedPaypalGiftRevocation(env,headers,event,price,fetcher=fetch) {
  if(!paypalGiftWebhookReady(env))return {status:503};
  if(!['PAYMENT.CAPTURE.REFUNDED','PAYMENT.CAPTURE.REVERSED'].includes(event?.event_type))return {status:200};
  const fields=Object.fromEntries(['auth_algo','cert_url','transmission_id','transmission_sig','transmission_time'].map(k=>[k,headers.get('paypal-'+k.replaceAll('_','-'))]));
  if(Object.values(fields).some(x=>!x||x.length>2048)||!/^https:\/\/api(?:-m)?\.sandbox\.paypal\.com\/v1\/notifications\/certs\/[A-Za-z0-9-]+$/.test(fields.cert_url))return {status:400};
  const call=await paypal(env,fetcher);
  const verify=await call('/v1/notifications/verify-webhook-signature',{method:'POST',body:JSON.stringify({...fields,webhook_id:env.PAYPAL_SANDBOX_GIFT_WEBHOOK_ID,webhook_event:event})});
  if(!verify.ok)return {status:503};
  if((await verify.json()).verification_status!=='SUCCESS')return {status:401};
  const captureId=captureIdForEvent(event);
  if(!captureId)return {status:400};
  const latest=await call('/v2/payments/captures/'+captureId);
  if(!latest.ok)return {status:503};
  const capture=await latest.json();
  if(capture?.id!==captureId||!moneyMatches(capture.amount,price))return {status:400};
  if(capture.status==='REFUNDED'||event.event_type==='PAYMENT.CAPTURE.REVERSED'||(event.resource?.status==='COMPLETED'&&moneyMatches(event.resource?.amount,price)))return {status:200,captureId};
  if(capture.status==='PARTIALLY_REFUNDED')return {status:200};
  return {status:503};
}

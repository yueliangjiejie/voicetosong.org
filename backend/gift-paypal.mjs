import { Buffer } from 'node:buffer';
export const PAYPAL_GIFT = 'paypal-sandbox:music-gift';
export const paypalGiftOrderPrefix = 'paypal-sandbox:';
const BASE = 'https://api-m.sandbox.paypal.com';
const ORDER = /^[A-Z0-9]{10,32}$/;
export function paypalGiftReady(env) {
  return ['local', 'preview'].includes(env.SHIPSITE_ENVIRONMENT) && env.PAYPAL_SANDBOX_GIFTS === 'true' && !!env.DB && !!env.PAYPAL_SANDBOX_CLIENT_ID && !!env.PAYPAL_SANDBOX_CLIENT_SECRET && !!env.PAYPAL_SANDBOX_MERCHANT_ID;
}
function moneyMatches(amount, price) { return amount?.currency_code === 'USD' && amount?.value === price; }
export function paypalGiftCaptured(order, {id, orderId, merchantId, price}) {
  if (order?.id !== orderId || order.status !== 'COMPLETED' || order.purchase_units?.length !== 1) return false;
  const [unit] = order.purchase_units;
  const captures = unit.payments?.captures;
  return unit.reference_id === id && unit.custom_id === id && unit.payee?.merchant_id === merchantId && moneyMatches(unit.amount, price) && captures?.length === 1 && captures[0].status === 'COMPLETED' && captures[0].final_capture === true && moneyMatches(captures[0].amount, price) && ORDER.test(captures[0].id || '');
}
async function paypal(env, fetcher) {
  if (!paypalGiftReady(env)) throw Error('PayPal gift checkout closed');
  const credentials = Buffer.from(env.PAYPAL_SANDBOX_CLIENT_ID + ':' + env.PAYPAL_SANDBOX_CLIENT_SECRET).toString('base64');
  const auth = await fetcher(BASE + '/v1/oauth2/token', {method:'POST', headers:{Authorization:'Basic '+credentials, 'Content-Type':'application/x-www-form-urlencoded'}, body:'grant_type=client_credentials'});
  if (!auth.ok) throw Error('PayPal auth failed');
  const {access_token} = await auth.json();
  if (!access_token) throw Error('PayPal missing token');
  return async (path, options={})=>fetcher(BASE + '/v2/checkout/orders' + path,{...options,headers:{Authorization:'Bearer '+access_token, 'Content-Type':'application/json', ...options.headers}});
}
export async function openPaypalGift(env, {id,price,origin}, fetcher=fetch) {
  const call = await paypal(env, fetcher);
  const returnUrl = new URL('/music-gift/?order='+id+'&paypal=return', origin).href;
  const cancelUrl = new URL('/music-gift/?order='+id+'&paypal=cancel', origin).href;
  const res = await call('',{method:'POST',headers:{'PayPal-Request-Id':'gc-'+id},body:JSON.stringify({intent:'CAPTURE',purchase_units:[{reference_id:id,custom_id:id,description:'VoiceToSong Music Gift',payee:{merchant_id:env.PAYPAL_SANDBOX_MERCHANT_ID},amount:{currency_code:'USD',value:price}}],payment_source:{paypal:{experience_context:{return_url:returnUrl,cancel_url:cancelUrl,user_action:'PAY_NOW',shipping_preference:'NO_SHIPPING'}}}})});
  if (!res.ok) throw Error('PayPal order unavailable');
  const order = await res.json();
  if (!ORDER.test(order.id || '')) throw Error('PayPal order invalid');
  const action = order.links?.find(x=>x.rel==='payer-action' || x.rel==='approve');
  const approveUrl = new URL(action?.href);
  if (approveUrl.origin!=='https://www.sandbox.paypal.com' || approveUrl.searchParams.get('token')!==order.id) throw Error('PayPal approval invalid');
  return {orderId:order.id,url:approveUrl.href};
}
export async function capturePaypalGift(env,{id,orderId,price},fetcher=fetch) {
  if (!ORDER.test(orderId)) return false;
  const call = await paypal(env,fetcher);
  const matches = order=>paypalGiftCaptured(order,{id,orderId,price,merchantId:env.PAYPAL_SANDBOX_MERCHANT_ID});
  const path = '/'+orderId;
  const read = async ()=> { const r=await call(path); if (!r.ok) throw Error('PayPal order read failed'); return r.json(); };
  const before = await read();
  if (matches(before)) return true;
  const unit = before.purchase_units?.[0];
  if (before.id!==orderId || before.status!=='APPROVED' || before.purchase_units?.length!==1 || unit?.reference_id!==id || unit?.custom_id!==id || unit?.payee?.merchant_id!==env.PAYPAL_SANDBOX_MERCHANT_ID || !moneyMatches(unit?.amount,price)) return false;
  // Stable request ID, and reconcile using the provider even if capture timed out.
  try { await call(path+'/capture',{method:'POST',headers:{'PayPal-Request-Id':'gx-'+id},body:'{}'}); } catch {}
  return matches(await read());
}

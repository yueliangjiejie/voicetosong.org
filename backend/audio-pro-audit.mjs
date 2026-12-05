import { json } from './store.mjs';

export async function withAudioProAudit(request, env, operation, work) {
  if (!['status','checkout','portal','webhook'].includes(operation)) throw new Error('unsupported_audio_pro_operation');
  const reference = crypto.randomUUID();
  let response;
  try { response = await work(); }
  catch { response = json({ error: 'service_unavailable' },503); }
  let data;
  try { data = await response.clone().json(); } catch { data = {}; }
  // No raw errors, payloads, identity or tokenized URLs enter the audit store.
  const code = typeof data.error === 'string' && /^[a-z_]{1,48}$/.test(data.error) ? data.error : response.ok ? 'ok' : 'request_failed';
  const item = { reference, environment: env.SHIPSITE_ENVIRONMENT === 'production' ? 'prod' : 'test', operation, http_status: response.status, code, created_at: new Date().toISOString() };
  // Invalid unauthenticated notifications must not allow unbounded database writes.
  const unauthenticatedWebhook = operation === 'webhook' && [400,401,403,413].includes(response.status);
  if (!(operation === 'status' && response.ok) && !unauthenticatedWebhook) {
    try {
      await env.DB.prepare('INSERT INTO audio_pro_operations(id,environment,operation,http_status,code,created_at) VALUES (?,?,?,?,?,?)').bind(item.reference,item.environment,item.operation,item.http_status,item.code,item.created_at).run();
    } catch { console.warn('audio_pro_audit_store_unavailable', JSON.stringify(item)); }
  }
  const headers = new Headers(response.headers);
  headers.set('X-Audio-Pro-Reference',reference);
  headers.set('Cache-Control','no-store');
  headers.set('Referrer-Policy','no-referrer');
  return new Response(response.body,{status:response.status,headers});
}

import test from 'node:test';
import assert from 'node:assert/strict';
import {paypalGiftReady, paypalGiftCaptured, openPaypalGift, capturePaypalGift} from '../backend/gift-paypal.mjs';
import {fixture, job, song} from './gift-fixture.mjs';
const origin='https://preview.example';
const env={NEXT_PUBLIC_SITE_URL:origin,SHIPSITE_ENVIRONMENT:'preview',PAYPAL_SANDBOX_GIFTS:'true',PAYPAL_SANDBOX_CLIENT_ID:'mock-client',PAYPAL_SANDBOX_CLIENT_SECRET:'mock-secret',PAYPAL_SANDBOX_MERCHANT_ID:'MOCKMERCHANT1',PAYPAL_SANDBOX_GIFT_WEBHOOK_ID:'fixture-webhook',DB:{}};
const id='a'.repeat(32),orderId='MOCKORDER12345678',price='9.90',merchantId=env.PAYPAL_SANDBOX_MERCHANT_ID;
const amount={currency_code:'USD',value:price};
const body={id:orderId,status:'COMPLETED',purchase_units:[{reference_id:id,custom_id:id,amount,payee:{merchant_id:merchantId},payments:{captures:[{id:'MOCKCAPTURE123',status:'COMPLETED',final_capture:true,amount}]}}]};
const json=(v,status=200)=>Response.json(v,{status});
const auth=(s)=>s.endsWith('/v1/oauth2/token');
const approval={id:orderId,links:[{rel:'payer-action',href:'https://www.sandbox.paypal.com/checkoutnow?token='+orderId}]};
test('sandbox requires explicit preview/local flags, provider credentials and merchant',()=>{
  assert.equal(paypalGiftReady(env),true);
  for(const SHIPSITE_ENVIRONMENT of ['production','staging',undefined]) assert.equal(paypalGiftReady({...env,SHIPSITE_ENVIRONMENT}),false);
  assert.equal(paypalGiftReady({...env,PAYPAL_SANDBOX_GIFTS:'false'}),false);
  assert.equal(paypalGiftReady({...env,PAYPAL_SANDBOX_MERCHANT_ID:''}),false);
});
test('create uses sandbox only, exact amount and merchant, traceable order, and trusted buyer redirect',async()=>{
  const mock=(s,o)=>{
    assert.equal(new URL(s).host,'api-m.sandbox.paypal.com');
    if(auth(s))return json({access_token:'mock'});
    const sent=JSON.parse(o.body);
    assert.equal(o.method,'POST');
    assert.equal(o.headers['PayPal-Request-Id'],'gc-'+id);
    assert.deepEqual(sent.purchase_units[0],{reference_id:id,custom_id:id,description:'VoiceToSong Music Gift',payee:{merchant_id:merchantId},amount});
    assert.equal(sent.payment_source.paypal.experience_context.return_url,'https://preview.example/music-gift/?order='+id+'&paypal=return');
    return json(approval);
  };
  assert.deepEqual(await openPaypalGift(env,{id,price,origin:'https://preview.example'},mock),{orderId,url:approval.links[0].href});
  await assert.rejects(openPaypalGift({...env,SHIPSITE_ENVIRONMENT:'production'},{id,price,origin:'https://preview.example'},()=>assert.fail('production must never call PayPal')));
  await assert.rejects(openPaypalGift(env,{id,price,origin:'https://preview.example'},(s)=>auth(s)?json({access_token:'mock'}):json({id:orderId,links:[{rel:'approve',href:'https://example.invalid/?token='+orderId}]})),/approval invalid/);
});
test('only correct gift, merchant, currency, order, full amount, and final successful capture qualify',()=>{
  const check=(o)=>paypalGiftCaptured(o,{id,orderId,price,merchantId});
  assert.equal(check(body),true);
  for(const mutate of [o=>o.id='WRONGVALIDID',o=>o.status='APPROVED',o=>o.purchase_units[0].payee.merchant_id='OTHER',o=>o.purchase_units[0].reference_id='x',o=>o.purchase_units[0].custom_id='x',o=>o.purchase_units[0].amount={...amount,currency_code:'EUR'},o=>o.purchase_units[0].amount={...amount,value:'0.01'},o=>o.purchase_units[0].payments.captures[0].amount={...amount,currency_code:'EUR'},o=>o.purchase_units[0].payments.captures[0].status='PENDING',o=>o.purchase_units[0].payments.captures[0].final_capture=false]){
    const copy=structuredClone(body);mutate(copy);assert.equal(check(copy),false);
  }
});
test('capture reconciles lost response and repeat sees existing payment without another capture',async()=>{
  let completed=false,captures=0;
  const call=(s,o)=>{
    if(auth(s))return json({access_token:'mock'});
    if(s.endsWith('/capture')){
      assert.equal(o.headers['PayPal-Request-Id'],'gx-'+id);
      captures++;completed=true;throw Error('simulated dropped response');
    }
    return json(completed?body:{...body,status:'APPROVED'});
  };
  assert.equal(await capturePaypalGift(env,{id,orderId,price},call),true);
  assert.equal(await capturePaypalGift(env,{id,orderId,price},call),true);
  assert.equal(captures,1);
});
test('mismatched or unapproved orders cannot reach capture', async()=>{
  for(const order of [{...body,status:'CREATED'}, {...body,status:'APPROVED',purchase_units:[{...body.purchase_units[0],custom_id:'not-the-gift'}]}, {...body,status:'APPROVED',purchase_units:undefined}]){
    assert.equal(await capturePaypalGift(env,{id,orderId,price},(s)=>{
      if(auth(s))return json({access_token:'mock'});
      assert.ok(!s.endsWith('/capture'));
      return json(order);
    }),false);
  }
});
test('worker checkout binds a gift to the buyer and sandbox order; repeated return issues one gift only',async t=>{
  const ctx=await fixture(origin);
  Object.assign(ctx.env,Object.fromEntries(Object.entries(env).filter(([k])=>k.startsWith('PAYPAL_'))));
  let approved=false,completed=false,captures=0,network=0;
  t.mock.method(globalThis,'fetch',(s,o)=>{
    network++;
    if(auth(s))return json({access_token:'mock'});
    if(s.endsWith('/capture')){assert.equal(o.headers['PayPal-Request-Id'],'gx-'+id);captures++;completed=true;return json(body);}
    if(s.endsWith('/orders'))return json(approval);
    assert.ok(s.endsWith('/'+orderId));
    return json(completed?body:{...body,status:approved?'APPROVED':'CREATED'});
  });
  const make=new FormData();
  for(const [k,v] of Object.entries({source:job,to:'Mom',from:'Ellie',note:'Thank you',lyrics:'Rain\nSun'}))make.set(k,v);
  assert.equal((await ctx.call('checkout',id,'alice',make)).status,200);
  const confirm=(who,order=orderId)=>ctx.api(new Request(origin+'/api/gifts/paypal-capture',{method:'POST',headers:{Origin:origin,'X-Gift-Id':id,'X-PayPal-Order':order,Cookie:'shipsite_session='+who}}));
  const before=network;
  assert.equal((await confirm('')).status,401);
  assert.equal((await confirm('bob')).status,404);
  assert.equal((await confirm('alice','MOCKWRONG67890')).status,404);
  assert.equal(network,before);
  assert.equal((await confirm('alice')).status,409);
  assert.equal((await (await ctx.event(id)).json()).applied,false);
  assert.equal((await ctx.call('download',id)).status,404);
  approved=true;
  assert.equal((await confirm('alice')).status,200);
  const paid=await (await ctx.call('download',id)).formData();
  assert.deepEqual(Buffer.from(await paid.get('song').arrayBuffer()),song);
  assert.equal((await confirm('alice')).status,200);
  assert.equal((await (await ctx.call('download',id)).formData()).get('token'),paid.get('token'));
  assert.equal(captures,1);
  assert.equal(ctx.db.prepare('SELECT count(*) n FROM entitlements').get().n,0);
});

test('sandbox refund requires a verified signature and revokes only the linked gift after full refund',async t=>{
  const ctx=await fixture(origin);t.after(()=>ctx.db.close());
  Object.assign(ctx.env,Object.fromEntries(Object.entries(env).filter(([k])=>k.startsWith('PAYPAL_'))));
  const capture='MOCKCAPTURE123';
  let completed=false,captureStatus='PARTIALLY_REFUNDED',verification_status='FAILURE',reads=0;
  t.mock.method(globalThis,'fetch',(url,opts)=>{
    assert.equal(new URL(url).host,'api-m.sandbox.paypal.com');
    if(auth(url))return json({access_token:'mock'});
    if(url.endsWith('/verify-webhook-signature')){
      assert.equal(JSON.parse(opts.body).webhook_id,'fixture-webhook');
      assert.equal(JSON.parse(opts.body).transmission_sig,'fixture');
      return json({verification_status});
    }
    if(url.endsWith('/captures/'+capture)){reads++;return json({id:capture,amount,status:captureStatus});}
    if(url.endsWith('/capture')){completed=true;return json(body);}
    if(url.endsWith('/orders'))return json(approval);
    if(url.endsWith('/'+orderId))return json(completed?body:{...body,status:'APPROVED'});
    assert.fail('Unexpected PayPal path');
  });
  const form=new FormData();
  for(const [k,v] of Object.entries({source:job,to:'Mom',from:'Ellie',note:'Thank you',lyrics:'Rain\nSun'}))form.set(k,v);
  assert.equal((await ctx.call('checkout',id,'alice',form)).status,200);
  const confirm=await ctx.api(new Request(origin+'/api/gifts/paypal-capture',{method:'POST',headers:{Origin:origin,'X-Gift-Id':id,'X-PayPal-Order':orderId,Cookie:'shipsite_session=alice'}}));
  assert.equal(confirm.status,200);
  assert.equal(ctx.db.prepare('SELECT paypal_capture_id FROM music_gifts WHERE id=?').get(id).paypal_capture_id,capture);
  const token=(await (await ctx.call('download',id)).formData()).get('token');
  const other='f'.repeat(32);
  ctx.db.prepare("INSERT INTO music_gifts(id,owner,product,state,details,created,expires) VALUES(?,'alice','WAFFO-GIFT','paid','{}',?,?)").run(other,Date.now(),Date.now()+100000);
  ctx.db.exec("INSERT INTO entitlements(sub,plan,provider,updated_at) VALUES('alice','studio','waffo',datetime('now'))");
  const event={event_type:'PAYMENT.CAPTURE.REFUNDED',resource_type:'refund',resource:{links:[{rel:'up',href:'https://api-m.sandbox.paypal.com/v2/payments/captures/'+capture}]}};
  const hook=(cert='https://api.sandbox.paypal.com/v1/notifications/certs/CERT-fixture')=>ctx.api(new Request(origin+'/api/gifts/paypal-webhook',{method:'POST',headers:{'Content-Type':'application/json','PayPal-Auth-Algo':'SHA256withRSA','PayPal-Cert-Url':cert,'PayPal-Transmission-Id':'fixture','PayPal-Transmission-Sig':'fixture','PayPal-Transmission-Time':'2026-12-19T12:00:00Z'},body:JSON.stringify(event)}));
  assert.equal((await hook()).status,401);
  assert.equal((await hook('https://example.invalid')).status,400);
  assert.equal(reads,0);
  verification_status='SUCCESS';
  assert.equal((await hook()).status,200);assert.equal(reads,1);
  assert.equal((await ctx.call('open',token,'')).status,200);
  ctx.env.PAYPAL_SANDBOX_GIFTS='false';captureStatus='REFUNDED';
  assert.equal((await hook()).status,200);assert.equal((await hook()).status,200);
  assert.equal((await ctx.call('open',token,'')).status,404);
  assert.equal((await ctx.call('download',id)).status,404);
  assert.equal((await (await ctx.call('status',id)).json()).state,'refunded');
  assert.equal(ctx.db.prepare('SELECT state FROM music_gifts WHERE id=?').get(other).state,'paid');
  assert.equal(ctx.db.prepare('SELECT plan FROM entitlements WHERE sub=?').get('alice').plan,'studio');
  ctx.env.SHIPSITE_ENVIRONMENT='production';
  assert.equal((await hook()).status,404);
});

test('signature-verified reversal or full refund still revokes when the canonical capture is lagging',async()=>{
  const {verifiedPaypalGiftRevocation}=await import('../backend/gift-paypal.mjs');
  const capture='MOCKCAPTURE123';
  const headers=new Headers({'PayPal-Auth-Algo':'SHA256withRSA','PayPal-Cert-Url':'https://api.sandbox.paypal.com/v1/notifications/certs/CERT-fixture','PayPal-Transmission-Id':'fixture','PayPal-Transmission-Sig':'fixture','PayPal-Transmission-Time':'2026-12-19T12:00:00Z'});
  const reversal={event_type:'PAYMENT.CAPTURE.REVERSED',resource_type:'capture',resource:{id:capture}};
  const refund={event_type:'PAYMENT.CAPTURE.REFUNDED',resource_type:'refund',resource:{status:'COMPLETED',amount,links:[{rel:'up',href:'https://api-m.sandbox.paypal.com/v2/payments/captures/'+capture}]}};
  const provider=(id)=>async s=>auth(s)?json({access_token:'mock'}):s.endsWith('/verify-webhook-signature')?json({verification_status:'SUCCESS'}):json({id,amount,status:'PARTIALLY_REFUNDED'});
  assert.deepEqual(await verifiedPaypalGiftRevocation(env,headers,reversal,price,provider(capture)),{status:200,captureId:capture});
  assert.deepEqual(await verifiedPaypalGiftRevocation(env,headers,refund,price,provider(capture)),{status:200,captureId:capture});
  assert.deepEqual(await verifiedPaypalGiftRevocation(env,headers,reversal,price,provider('OTHERVALIDCAPTURE')),{status:400});
});

test('explicitly selected PayPal sandbox never falls through to Waffo without webhook configuration',async t=>{
  const ctx=await fixture(origin);t.after(()=>ctx.db.close());
  Object.assign(ctx.env,Object.fromEntries(Object.entries(env).filter(([k])=>k.startsWith('PAYPAL_'))),{PAYPAL_SANDBOX_GIFT_WEBHOOK_ID:''});
  t.mock.method(globalThis,'fetch',()=>assert.fail('unconfigured sandbox made a provider request'));
  const offer=await (await ctx.api(new Request(origin+'/api/gifts/offer'))).json();
  assert.equal(offer.enabled,false);assert.equal(offer.paypal,false);
  assert.equal((await ctx.call('checkout',id,'alice')).status,503);
  ctx.env.PAYPAL_SANDBOX_GIFT_WEBHOOK_ID=env.PAYPAL_SANDBOX_GIFT_WEBHOOK_ID;
  ctx.env.NEXT_PUBLIC_SITE_URL='https://different-preview.example';
  const wrongOrigin=await (await ctx.api(new Request(origin+'/api/gifts/offer'))).json();
  assert.equal(wrongOrigin.enabled,false);assert.equal(wrongOrigin.paypal,false);
  assert.equal((await ctx.call('checkout',id,'alice')).status,503);
});

const liveOrigin='https://voicetosong.org';
const liveEnv={NEXT_PUBLIC_SITE_URL:liveOrigin,SHIPSITE_ENVIRONMENT:'production',PAYPAL_LIVE_GIFTS:'true',
  PAYPAL_LIVE_CLIENT_ID:'mock-live-client',PAYPAL_LIVE_CLIENT_SECRET:'mock-live-secret',
  PAYPAL_LIVE_MERCHANT_ID:'MOCKLIVEMERCHANT',PAYPAL_LIVE_GIFT_WEBHOOK_ID:'mock-live-webhook',
  GOOGLE_CLIENT_ID:'mock-google-client',GOOGLE_CLIENT_SECRET:'mock-google-secret',DB:{}};
test('live mode is off by default, requires the canonical production origin and dedicated merchant, login and webhook',async()=>{
  const {paypalGiftMode,paypalGiftWebhookReady}=await import('../backend/gift-paypal.mjs');
  assert.equal(paypalGiftMode(liveEnv,liveOrigin),'live');
  assert.equal(paypalGiftReady(liveEnv,liveOrigin),true);
  assert.equal(paypalGiftReady({...liveEnv,PAYPAL_LIVE_GIFTS:undefined},liveOrigin),false);
  assert.equal(paypalGiftWebhookReady({...liveEnv,PAYPAL_LIVE_GIFTS:'false'},liveOrigin),true);
  for (const change of [{NEXT_PUBLIC_SITE_URL:origin},{PAYPAL_LIVE_CLIENT_SECRET:'',...Object.fromEntries(Object.entries(env).filter(([k])=>k.startsWith('PAYPAL_SANDBOX_')))},{PAYPAL_LIVE_MERCHANT_ID:''},{PAYPAL_LIVE_GIFT_WEBHOOK_ID:''},{GOOGLE_CLIENT_SECRET:''}]){
    assert.equal(paypalGiftReady({...liveEnv,...change},liveOrigin),false);
  }
  for (const wrong of ['http://voicetosong.org','https://www.voicetosong.org','https://voicetosong.org.evil.test',origin]){
    assert.equal(paypalGiftReady(liveEnv,wrong),false);
    await assert.rejects(openPaypalGift(liveEnv,{id,price,origin:wrong},()=>assert.fail('wrong host called provider')));
  }
  assert.equal(paypalGiftMode({...env,NEXT_PUBLIC_SITE_URL:liveOrigin},liveOrigin),null);
  assert.equal(paypalGiftReady({...env,...liveEnv,SHIPSITE_ENVIRONMENT:'preview'},liveOrigin),false);
});
test('direct live checkout uses only the live provider and merchant, while existing Waffo drafts retain their own route',async t=>{
  const ctx=await fixture(liveOrigin); t.after(()=>ctx.db.close());
  const {DB:unused,...allLive}=liveEnv;
  Object.assign(ctx.env,allLive,{PAYPAL_LIVE_GIFTS:'false',
    PAYMENT_MERCHANT_ID:ctx.env.PAYMENT_TEST_MERCHANT_ID,PAYMENT_PRIVATE_KEY:ctx.env.PAYMENT_TEST_PRIVATE_KEY});
  const oldId='d'.repeat(32), liveCapture='LIVECAPTURE123';
  let approved=false, complete=false, captured=0, sdkCalls=0;
  function make(){const form=new FormData();for(const [k,v] of Object.entries({source:job,to:'Mom',from:'Ellie',note:'Thank you',lyrics:'Rain\nSun'}))form.set(k,v);return form;}
  t.mock.method(globalThis,'fetch',(raw,options)=>{
    const u=new URL(raw);
    if(u.host!=='api-m.paypal.com'){assert.notEqual(u.host,'api-m.sandbox.paypal.com');return ctx.provider(raw,options);}
    sdkCalls++;
    if(auth(raw)){assert.equal(options.headers.Authorization,'Basic '+Buffer.from('mock-live-client:mock-live-secret').toString('base64'));return json({access_token:'fixture'});}
    if (u.pathname==='/v2/checkout/orders'){
      const request=JSON.parse(options.body);
      assert.equal(request.purchase_units[0].payee.merchant_id,liveEnv.PAYPAL_LIVE_MERCHANT_ID);
      assert.deepEqual(request.purchase_units[0].amount,amount);
      assert.equal(request.payment_source.paypal.experience_context.return_url,liveOrigin+'/music-gift/?order='+id+'&paypal=return');
      return json({id:orderId,links:[{rel:'payer-action',href:'https://www.paypal.com/checkoutnow?token='+orderId}]});
    }
    if(u.pathname.endsWith('/capture')){assert(approved);complete=true;captured++;}
    return json({id:orderId,status:complete?'COMPLETED':approved?'APPROVED':'CREATED',purchase_units:[
      {reference_id:id,custom_id:id,amount,payee:{merchant_id:liveEnv.PAYPAL_LIVE_MERCHANT_ID},
       payments:{captures:complete?[{id:liveCapture,status:'COMPLETED',final_capture:true,amount}]:[]}}]});
  });
  const offer=()=>ctx.api(new Request(liveOrigin+'/api/gifts/offer'));
  assert.equal((await (await offer()).json()).paypal,false);
  assert.match((await (await ctx.call('checkout',oldId,'alice',make())).json()).url,/^https:\/\/checkout\.example\//);
  assert.equal(sdkCalls,0);
  ctx.env.PAYPAL_LIVE_GIFTS='true';
  assert.equal((await (await offer()).json()).paypalMode,'live');
  assert.match((await (await ctx.call('checkout',oldId,'alice')).json()).url,/^https:\/\/checkout\.example\//);
  assert.equal(sdkCalls,0);
  const checkout=await ctx.call('checkout',id,'alice',make()); assert.equal(checkout.status,200);
  assert.match((await checkout.json()).url,/^https:\/\/www\.paypal\.com\/checkoutnow\?token=/);
  const confirm=()=>ctx.api(new Request(liveOrigin+'/api/gifts/paypal-capture',{method:'POST',headers:{Origin:liveOrigin,'X-Gift-Id':id,'X-PayPal-Order':orderId,Cookie:'shipsite_session=alice'}}));
  assert.equal((await confirm()).status,409);
  approved=true;assert.equal((await confirm()).status,200);assert.equal((await confirm()).status,200);assert.equal(captured,1);
  const row=ctx.db.prepare('SELECT product,order_id,paypal_capture_id,state FROM music_gifts WHERE id=?').get(id);
  assert.equal(row.product,'paypal-live:music-gift');assert.equal(row.order_id,'paypal-live:'+orderId);assert.equal(row.paypal_capture_id,liveCapture);assert.equal(row.state,'paid');
});
test('live refund rejects sandbox evidence and verifies through the live account only',async()=>{
  const {verifiedPaypalGiftRevocation}=await import('../backend/gift-paypal.mjs');
  const capture='LIVECAPTURE123', liveStopped={...liveEnv,PAYPAL_LIVE_GIFTS:'false'};
  const header=new Headers({'PayPal-Auth-Algo':'SHA256withRSA','PayPal-Cert-Url':'https://api.paypal.com/v1/notifications/certs/CERT-fixture','PayPal-Transmission-Id':'fixture','PayPal-Transmission-Sig':'fixture','PayPal-Transmission-Time':'2026-12-19T12:00:00Z'});
  const event={event_type:'PAYMENT.CAPTURE.REFUNDED',resource_type:'refund',resource:{links:[{rel:'up',href:'https://api-m.paypal.com/v2/payments/captures/'+capture}]}};
  const mock=async(s,o)=>{
    assert.equal(new URL(s).host,'api-m.paypal.com');
    if(auth(s))return json({access_token:'fixture'});
    if(s.endsWith('/verify-webhook-signature')){assert.equal(JSON.parse(o.body).webhook_id,liveEnv.PAYPAL_LIVE_GIFT_WEBHOOK_ID);return json({verification_status:'SUCCESS'});}
    return json({id:capture,status:'REFUNDED',amount});
  };
  assert.deepEqual(await verifiedPaypalGiftRevocation(liveStopped,header,event,price,mock,liveOrigin),{status:200,captureId:capture});
  const sandboxHeader=new Headers(header);sandboxHeader.set('PayPal-Cert-Url','https://api.sandbox.paypal.com/v1/notifications/certs/CERT-fixture');
  assert.deepEqual(await verifiedPaypalGiftRevocation(liveStopped,sandboxHeader,event,price,()=>assert.fail('sandbox evidence reached live API'),liveOrigin),{status:400});
});

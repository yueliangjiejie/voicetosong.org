import test from 'node:test';
import assert from 'node:assert/strict';
import {paypalGiftReady, paypalGiftCaptured, openPaypalGift, capturePaypalGift} from '../backend/gift-paypal.mjs';
import {fixture, origin, job, song} from './gift-fixture.mjs';
const env={SHIPSITE_ENVIRONMENT:'preview',PAYPAL_SANDBOX_GIFTS:'true',PAYPAL_SANDBOX_CLIENT_ID:'mock-client',PAYPAL_SANDBOX_CLIENT_SECRET:'mock-secret',PAYPAL_SANDBOX_MERCHANT_ID:'MOCKMERCHANT1',DB:{}};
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
  const ctx=await fixture();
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

import test from 'node:test';
import assert from 'node:assert/strict';
import { audioProReadiness } from '../backend/audio-pro-readiness.mjs';
test('reports only missing names, never secret values; production cannot borrow test credentials',()=>{
 const env={SHIPSITE_ENVIRONMENT:'preview',WAFFO_TEST_MERCHANT_ID:'sensitive-merchant',WAFFO_TEST_PRIVATE_KEY:'sensitive-key',WAFFO_TEST_STORE_ID:'sensitive-store',WAFFO_TEST_AUDIO_PRO_PRODUCT_ID:'sensitive-product',GOOGLE_CLIENT_ID:'sensitive-client',GOOGLE_CLIENT_SECRET:'sensitive-google'};
 const r=audioProReadiness(env);assert.equal(r.payment_configuration_present,true);assert.equal(r.sign_in_configuration_present,true);assert.equal(JSON.stringify(r).includes('sensitive'),false);
 assert.equal(audioProReadiness({...env,SHIPSITE_ENVIRONMENT:'production'}).payment_configuration_present,false);
 assert.equal(audioProReadiness({...env,WAFFO_TEST_PRIVATE_KEY:' '}).payment_configuration_present,false);
 assert.ok(r.externally_unverified.includes('sandbox_purchase_cancel_refund'));
});

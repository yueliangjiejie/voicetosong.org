// Names/presence only. Do not include configured values in diagnostics.
export function audioProReadiness(env) {
  const prefix = env.SHIPSITE_ENVIRONMENT === 'production' ? 'WAFFO_PROD_' : 'WAFFO_TEST_';
  const required = ['MERCHANT_ID','PRIVATE_KEY','STORE_ID','AUDIO_PRO_PRODUCT_ID'].map(name => prefix + name);
  const missing = required.filter(name => typeof env[name] !== 'string' || !env[name].trim());
  const signIn = ['GOOGLE_CLIENT_ID','GOOGLE_CLIENT_SECRET'].filter(name => typeof env[name] !== 'string' || !env[name].trim());
  return { environment: prefix === 'WAFFO_PROD_' ? 'prod' : 'test', payment_configuration_present: missing.length === 0, sign_in_configuration_present: signIn.length === 0, missing: [...missing,...signIn], externally_unverified: ['merchant_approval','product_metadata_and_price','webhook_delivery','sandbox_purchase_cancel_refund','order_reconciliation','physical_device_audio'] };
}

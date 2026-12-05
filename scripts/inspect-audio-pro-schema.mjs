// Read-only schema discovery. Never prints API credentials, orders or buyer data.
import { WaffoPancake } from '@waffo/pancake-ts';
import { audioProReadiness } from '../backend/audio-pro-readiness.mjs';
const report = audioProReadiness(process.env);
const prefix = report.environment === 'prod' ? 'WAFFO_PROD_' : 'WAFFO_TEST_';
const missing = ['MERCHANT_ID','PRIVATE_KEY'].map(n=>prefix+n).filter(n=>!process.env[n]?.trim());
if (missing.length) {
  console.log(JSON.stringify({ ready:false, missing },null,2)); process.exitCode=2;
} else {
  try {
    const client=new WaffoPancake({merchantId:process.env[prefix+'MERCHANT_ID'],privateKey:process.env[prefix+'PRIVATE_KEY'].replace(/\\n/g,'\n'),environment:report.environment});
    const types={};
    for(const name of ['SubscriptionOrder','SubscriptionProduct','Payment','Refund']) {
      const result=await client.graphql.query({query:'query($name: String!) { __type(name: $name) { fields { name type { kind name ofType { kind name ofType { kind name } } } } } }',variables:{name}});
      if(result.errors?.length || !result.data?.__type?.fields) throw new Error('schema_unavailable');
      types[name]=result.data.__type.fields;
    }
    console.log(JSON.stringify({environment:report.environment,types},null,2));
  } catch {
    console.log(JSON.stringify({ready:false,error:'Could not verify the authenticated provider schema. No orders or access were changed.'}));process.exitCode=1;
  }
}

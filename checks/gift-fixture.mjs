import { DatabaseSync } from "node:sqlite";
import { generateKeyPairSync, sign } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import { handleApi } from "../backend/api.mjs";
import { sha256Hex, putAudio } from "../backend/store.mjs";

export const origin="https://voicetosong.org", job="b".repeat(24);
export const song=readFileSync("public/music-gift/umbrella.mp3");
const {privateKey,publicKey}=generateKeyPairSync("rsa",{modulusLength:2048});

export async function fixture(){
  const db=new DatabaseSync(":memory:");
  for(const f of readdirSync("migrations").filter(f=>f.endsWith(".sql")).sort())db.exec(readFileSync("migrations/"+f,"utf8"));
  const prepare=sql=>{
    const bound=(...args)=>{
      const stmt=db.prepare(sql);
      const params=args.map(a=>a instanceof ArrayBuffer?new Uint8Array(a):a);
      return {batchResult:()=>({results:stmt.all(...params)}),run:async()=>({meta:stmt.run(...params)}),all:async()=>({results:stmt.all(...params)}),first:async()=>stmt.get(...params)??null};
    };
    return {...bound(),bind:bound};
  };
  const env={
    DB:{prepare,batch:async statements=>{
      db.exec("BEGIN");
      try{const rows=statements.map(stmt=>stmt.batchResult());db.exec("COMMIT");return rows;}
      catch(e){db.exec("ROLLBACK");throw e;}
    }},
    ASSETS:{fetch:async req=>new Response(readFileSync("public"+new URL(req.url).pathname))},
    SHIPSITE_ENVIRONMENT:"preview",GIFT_CHECKOUT_ENABLED:"true",
    GIFT_PRODUCT_ID:"PROD_4LZWNEsjKdURv6Eh6MYTq8",WAFFO_STORE_ID:"test-store",
    PAYMENT_TEST_MERCHANT_ID:"MER_"+"M".repeat(22),PAYMENT_TEST_PRIVATE_KEY:privateKey.export({type:"pkcs8",format:"pem"}),
    WAFFO_TEST_WEBHOOK_PUBLIC_KEY:publicKey.export({type:"spki",format:"pem"}),
  };
  for(const user of ["alice","bob"])db.prepare("INSERT INTO shipsite_sessions(id,token_hash,user_sub) VALUES(?,?,?)").run(user,await sha256Hex(user),user);
  db.prepare("INSERT INTO jobs(id,owner_key,status,style,song_key) VALUES(?,'user:alice','done','pop','song')").run(job);
  await putAudio(env,"song",song,"audio/mpeg");
  const merchant=[];
  const provider=async (url,init)=>{
    if(url.endsWith("/graphql"))return Response.json({data:{onetimeProduct:{id:env.GIFT_PRODUCT_ID,
      prices:[{currency:"USD",priceInfo:{amount:"9.90"}}]}}});
    if(url.endsWith("/issue-session-token"))return Response.json({data:{token:"fixture"}});
    if(!url.endsWith("/create-session"))throw Error("Unexpected network call");
    const params=JSON.parse(init.body);
    merchant.push({params,key:init.headers["X-Idempotency-Key"]});
    return Response.json({data:{checkoutUrl:"https://checkout.example/"+params.metadata.gift,sessionId:"local"}});
  };
  const api=async req=>handleApi(req,env,new URL(req.url),{});
  async function call(action,id,user="alice",form){
    const headers={Origin:origin,"X-Gift-Id":id,Cookie:"shipsite_session="+user};
    const req=new Request(origin+"/api/gifts/"+action,{method:"POST",headers,body:form});
    if(form)req.headers.set("content-length",String((await req.clone().arrayBuffer()).byteLength));
    return api(req);
  }
  async function event(id,overrides={},type="order.completed",valid=true){
    const raw=JSON.stringify({eventId:"evt_"+id,mode:"test",storeId:env.WAFFO_STORE_ID,eventType:type,
      data:{orderId:"order_"+id,orderMerchantExternalId:"gift_"+id,orderMetadata:{account:"alice",productId:env.GIFT_PRODUCT_ID,gift:id,tier:"music-gift"},
        currency:"USD",chargedAmount:"9.90",...overrides}});
    const t=Date.now(),signature=sign("RSA-SHA256",Buffer.from(t+"."+raw),privateKey).toString("base64");
    return api(new Request(origin+"/api/pay/webhook",{method:"POST",body:raw,headers:{"x-waffo-signature":valid?"t="+t+",v1="+signature:""}}));
  }
  return {env,db,call,event,provider,api,merchant};
}

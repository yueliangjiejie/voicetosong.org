import { paypalGiftMode, paypalGiftProduct, paypalGiftProductMode, paypalGiftOrderKey, paypalGiftRequested, paypalGiftReady, openPaypalGift, capturePaypalGiftId, paypalGiftWebhookReady, verifiedPaypalGiftRevocation } from "./gift-paypal.mjs";
import { giftLyrics } from "./gift-lyrics.mjs";
import { canSing, giftSong, storeTrack } from "./gift-song.mjs";
import { Buffer } from "node:buffer";
import { WaffoPancake } from "@waffo/pancake-ts";
import { anonCookie, parseCookies, sha256Hex, json, randomToken, sessionFor, getAudio, recordEvent } from "./store.mjs";
import { mp3Duration } from "./validate.mjs";
import { tracks } from "../app/music-gift/tracks.mjs";

const DAY = 86400000;
const price = "9.90";
const missing = () => json({error:"gift_unavailable"},404);
const invalid = () => json({error:"invalid_gift"},400);
const idPattern = /^[a-f0-9]{32}$/;

function credentials(env) {
  const live = env.SHIPSITE_ENVIRONMENT === "production";
  return {
    merchantId: live ? env.PAYMENT_MERCHANT_ID : env.PAYMENT_TEST_MERCHANT_ID,
    privateKey: String((live ? env.PAYMENT_PRIVATE_KEY : env.PAYMENT_TEST_PRIVATE_KEY) || "").trim().replace(/^"|"$/g,"").replace(/\\n/g,"\n"),
    environment: live ? "prod" : "test",
  };
}

export function giftsEnabled(env, sales, products) {
  const auth = credentials(env);
  return Boolean(sales && env.GIFT_CHECKOUT_ENABLED === "true" && env.DB && env.WAFFO_STORE_ID &&
    auth.merchantId && auth.privateKey && env.GIFT_PRODUCT_ID && !Object.values(products).includes(env.GIFT_PRODUCT_ID));
}

async function saveDraft(request, env, session, id, ownsSong, sharing = false, checkoutProduct = env.GIFT_PRODUCT_ID) {
  const size = Number(request.headers.get("content-length"));
  if (!size || size > 16*1024*1024) return json({error:"check_file_size"},413);
  const now = Date.now();
  const count = await env.DB.prepare("SELECT count(*) AS n FROM music_gifts WHERE owner=? AND state=? AND expires>?").bind(session.user_sub,sharing?"shared":"pending",now).first();
  if (count.n >= 5) return json({error:"too_many_drafts"},429);
  // Bound storage for public cards independently of subscriptions and orders.
  const product=sharing ? "card:"+await sha256Hex((request.headers.get("CF-Connecting-IP") || "local")+"-"+Math.floor(now/DAY)) : checkoutProduct;
  if(sharing){
    const usage=await env.DB.prepare("SELECT count(*) n FROM music_gifts WHERE product=? AND expires>?").bind(product,now).first();
    if(usage.n>=20)return json({error:"too_many_drafts"},429);
  }
  const form = await request.formData().catch(()=>null);
  if (!form) return invalid();
  const [to,from,note,lyrics,source] = ["to","from","note","lyrics","source"].map(k=>form.get(k));
  if (![to,from,note,lyrics,source].every(x=>typeof x==="string") ||
      !to.trim() || !from.trim() || !note.trim() || to.length>32 || from.length>32 || note.length>240 || lyrics.length>1200) return invalid();
  const photos = form.getAll("photo");
  if (photos.length>6) return invalid();
  const track = tracks.find(t=>t.file===source);
  let song,versions;
  if(source==="vocals"){
    if(sharing)return invalid();
    let ids;
    try{ids=JSON.parse(form.get("clips"));}catch{return invalid();}
    if(!Array.isArray(ids)||ids.length!==2||!ids.every(v=>typeof v==="string"&&/^[a-f0-9]{64}$/.test(v))||ids[0]===ids[1])return invalid();
    const words=await sha256Hex(lyrics.split("\n").map(s=>s.trim()).filter(Boolean).join("\n"));
    versions=[];
    for(const key of ids){
      const row=await env.DB.prepare("SELECT details FROM music_gifts WHERE id=? AND state='preview' AND expires>?").bind(key,now).first();
      if(!row)return json({error:"preview_expired"},410);
      const take=JSON.parse(row.details);
      if(take.words!==words || versions.some(v=>v.version===take.version||v.style!==take.style))return invalid();
      const chunks=await env.DB.prepare("SELECT bytes FROM gift_files WHERE gift=? AND part=0 ORDER BY chunk").bind(key).all();
      const audio=Buffer.concat(chunks.results.map(p=>Buffer.from(p.bytes,"base64")));
      if(mp3Duration(audio)?.seconds!==take.length)return invalid();
      versions.push({...take,audio:audio.buffer.slice(audio.byteOffset,audio.byteOffset+audio.length)});
    }
    song=versions[0].audio;
  } else if (track && sharing) {
    song = null; // Serve the existing audio asset instead of persisting duplicate MP3s.
  } else if (track) {
    const asset = await env.ASSETS.fetch(new Request(new URL(track.file,request.url)));
    if (!asset.ok) return json({error:"song_unavailable"},503);
    song = await asset.arrayBuffer();
  } else if (source==="upload") {
    const file = form.get("song");
    if (!file?.size || file.size>10*1024*1024) return invalid();
    song = await file.arrayBuffer();
  } else {
    if (!/^[a-f0-9]{24}$/.test(source)) return invalid();
    const job = await env.DB.prepare("SELECT status,owner_key,song_key FROM jobs WHERE id=?").bind(source).first();
    if (!job?.song_key || job.status!=="done" || !ownsSong(request,session.context ?? {kind:"user",ownerKey:"user:"+session.user_sub},job)) return missing();
    song = await (await getAudio(env,job.song_key))?.arrayBuffer();
  }
  const length = song ? mp3Duration(song)?.seconds : track?.seconds;
  if (!length || length<0.5) return invalid();
  const verse=form.get("verse")==="1";
  const personal = lyrics.split("\n").map(s=>s.trim()).filter(Boolean);
  const builtIn=!!track && !track.instrumental;
  const lines = builtIn ? track.lines : personal;
  let times = builtIn ? track.times : lines.map((_,i)=>length*i/lines.length);
  const dedication=builtIn && verse ? personal : undefined;
  const sung=!!versions || (source==="upload" && form.get("sung")==="1");
  if(!versions&&sung&&form.has("times")){
    try{times=JSON.parse(form.get("times"));}catch{return invalid();}
    if(!Array.isArray(times)||times.length!==lines.length||times.length>12||
      !times.every((t,i)=>Number.isFinite(t)&&t>=0&&t<length&&(!i||t>times[i-1])))return invalid();
  }
  let photoLines;
  if(form.has("photoLines")){
    try{photoLines=JSON.parse(form.get("photoLines"));}catch{return invalid();}
    if(!Array.isArray(photoLines)||photoLines.length!==photos.length||photoLines[0]!==0||
      !photoLines.every((n,i)=>Number.isInteger(n)&&n<lines.length&&(!i||n>photoLines[i-1])))return invalid();
  }
  const invite=form.get("invite")==="1"||undefined;
  const selected=versions?.[0].version;
  versions?.sort((a,b)=>a.version-b.version);
  if(versions)song=versions[0].audio;
  const lengths=versions?.map(v=>v.length);
  const details = JSON.stringify({to,from,note,lines,times,lengths,selected,verse,builtIn,sung,dedication,photoLines,invite,asset:sharing && track ? track.file : undefined});
  const token=sharing?randomToken(24):null;
  const writes = [env.DB.prepare("INSERT INTO music_gifts(id,owner,product,details,created,expires,state,token) VALUES(?,?,?,?,?,?,?,?)")
    .bind(id,session.user_sub,product,details,now,now+DAY,sharing?"shared":"pending",token)];
  if(versions)writes.push(...storeTrack(env,id,-2,versions[1].audio));
  for (let part=song?0:1;part<=photos.length;part++) {
    const photo = photos[part-1];
    if (part && (!photo?.size || photo.type!=="image/jpeg" || photo.size>2*1024*1024)) return invalid();
    const file = part ? await photo.arrayBuffer() : song;
    if (part && (file.byteLength<4 || new DataView(file).getUint16(0)!==0xffd8)) return invalid();
    writes.push(...storeTrack(env,id,part,file));
  }
  await env.DB.batch(writes);
  if(sharing){
    await recordEvent(env,"gift_link_created","/music-gift/",{source:track?"preset":source==="upload"?"upload":"generated"});
    return json({token,expires:now+DAY},200,session.cookie?{"Set-Cookie":session.cookie}:{});
  }
  await recordEvent(env,"gift_checkout_requested","/music-gift/",{source:track?"sample":source==="upload"?"upload":"generated"});
}

async function deliver(env,row,owner,request) {
  const details=JSON.parse(row.details);
  const parts = await env.DB.prepare("SELECT part,bytes FROM gift_files WHERE gift=? AND (part>0 OR part=? OR part=?) ORDER BY part,chunk")
    .bind(row.id,details.selected===1?-2:0,owner&&details.lengths?(details.selected===1?0:-2):1).all();
  const files = [];
  const alternate=[];
  for(const item of parts.results){
    const target=item.part>0?item.part:item.part===(details.selected===1?-2:0)?0:-2;
    (target===-2?alternate:(files[target]??=[])).push(Buffer.from(item.bytes,"base64"));
  }
  const asset=details.asset;
  if(!files[0]){
    if(!tracks.some(t=>t.file===asset))return missing();
    const res=await env.ASSETS.fetch(new Request(new URL(asset,request.url)));
    if(!res.ok)return missing();
    files[0]=[Buffer.from(await res.arrayBuffer())];
  }
  const data = new FormData();
  data.set("details",row.details);
  if(owner&&alternate.length)data.set("alternate",new Blob(alternate,{type:"audio/mpeg"}),"alternate.mp3");
  data.set("expires",String(row.expires));
  if (owner && row.token) data.set("token",row.token);
  files.forEach((chunks,i)=>data.append(i?"photo":"song",new Blob(chunks,{type:i?"image/jpeg":"audio/mpeg"}),i?"photo.jpg":"song.mp3"));
  return new Response(data,{headers:{"Cache-Control":"private, no-store","X-Robots-Tag":"noindex, nofollow"}});
}

export async function gifts(request,env,url,enabled,ownsSong) {
  const action = url.pathname.slice("/api/gifts/".length);
  if (action==="paypal-webhook") return paypalGiftWebhook(request,env,url.origin);
  const session = await sessionFor(env,request);
  const anon = parseCookies(request).vts_anon;
  const guest = /^[a-f0-9]{32}$/.test(anon) ? anon : null;
  const guestOwner = guest ? "guest:"+await sha256Hex(guest) : null;
  const owner = session?.user_sub ?? guestOwner;
  const mode = paypalGiftMode(env,url.origin);
  const paypalProduct = paypalGiftProduct(mode);
  const paypalRequested = paypalGiftRequested(env,url.origin);
  let paypal = false;
  if (paypalRequested && paypalGiftReady(env,url.origin) && ["offer","checkout","paypal-capture"].includes(action)) {
    // Fail closed before creating/capturing an order if the additive schema is not deployed.
    try { await env.DB.prepare("SELECT paypal_capture_id FROM music_gifts LIMIT 0").all(); paypal=true; } catch {}
  }
  const offline=!paypalRequested && env.GIFT_CHECKOUT_ENABLED!=="true";
  // Preview accepts sandbox checkout only. Free sharing runs on the public site.
  const sharing=offline && env.SHIPSITE_ENVIRONMENT!=="preview";
  if (action==="offer" && request.method==="GET") {
    let orders=[];
    if(url.searchParams.has("mine")){
      const tables=await env.DB.prepare("SELECT count(*) n FROM sqlite_master WHERE type='table' AND name IN ('music_gifts','gift_files')").first();
      if(tables.n!==2)return json({enabled:false,sharing:false,offline,price,orders,signedIn:!!session});
      if(owner)orders=(await env.DB.prepare("SELECT id, created, state, json_extract(details,'$.to') AS recipient FROM music_gifts WHERE (owner=? OR (state='shared' AND owner=?)) AND expires>? ORDER BY created DESC LIMIT 30").bind(owner,guestOwner,Date.now()).all()).results;
    }
    return json({enabled:paypalRequested ? paypal : enabled, paypal,paypalMode:paypal?mode:null,sharing,local:env.SHIPSITE_ENVIRONMENT==="local",singing:canSing(env),lyricist:!!env.AI,price,signedIn:!!session,orders,offline});
  }
  if (request.method!=="POST" || request.headers.get("Origin")!==url.origin) return missing();
  const id = request.headers.get("X-Gift-Id") || "";
  if (action==="lyrics")return giftLyrics(request,env);
  if (action==="sing") return giftSong(request,env,id);
  if(action==="reply"){
    if(!/^[a-f0-9]{48}$/.test(id))return missing();
    if(request.headers.get("content-type")!=="audio/mpeg"||Number(request.headers.get("content-length"))>260000)return invalid();
    const row=await env.DB.prepare("SELECT id FROM music_gifts WHERE token=? AND state IN ('shared','paid') AND expires>? AND json_extract(details,'$.invite')=1").bind(id,Date.now()).first();
    if(!row)return missing();
    const audio=await request.arrayBuffer();
    const duration=mp3Duration(audio)?.seconds;
    if(audio.byteLength>260000||!duration||duration<1||duration>16)return invalid();
    // Negative parts are private and are never part of a recipient download.
    const saved=await env.DB.prepare("INSERT OR IGNORE INTO gift_files(gift,part,chunk,bytes) SELECT id,-1,0,? FROM music_gifts WHERE id=? AND token=? AND state IN ('shared','paid') AND expires>? AND json_extract(details,'$.invite')=1")
      .bind(Buffer.from(audio).toString("base64"),row.id,id,Date.now()).run();
    return saved.meta.changes ? json({ok:true}) : json({error:"already_replied"},409);
  }
  if (action==="open") {
    if (!/^[a-f0-9]{48}$/.test(id)) return missing();
    const row = await env.DB.prepare("SELECT id,details,expires FROM music_gifts WHERE token=? AND state IN ('paid','shared') AND expires>?").bind(id,Date.now()).first();
    return row ? deliver(env,row,false,request) : missing();
  }
  if (!idPattern.test(id)) return invalid();
  if(action==="share" && !sharing)return json({error:"sharing_closed"},503);
  if(!session && (action==="checkout" || action==="paypal-capture" || (!owner && action!=="share")))return json({error:"login_required"},401);
  const row = await env.DB.prepare("SELECT * FROM music_gifts WHERE id=?").bind(id).first();
  if(row && row.expires<=Date.now())return missing();
  if(row && row.owner!==owner && !(row.state==="shared" && row.owner===guestOwner))return missing();
  if(action==="share"){
    if(row)return row.state==="shared" ? json({token:row.token,expires:row.expires}) : missing();
    const key=guest || randomToken(16);
    const sender=session || {user_sub:owner || "guest:"+await sha256Hex(key),context:{kind:"anon",ownerKey:"anon:"+key},cookie:guest?null:anonCookie(key)};
    return saveDraft(request,env,sender,id,ownsSong,true);
  }
  if(row?.state==="shared" || (row?.state==="paid" && (action==="reply-audio"||action==="delete-reply"))){
    if(action==="status")return json({state:row.state,token:row.token,expires:row.expires});
    if(action==="reply-audio"){
      const reply=await env.DB.prepare("SELECT bytes FROM gift_files WHERE gift=? AND part=-1").bind(id).first();
      return reply ? new Response(Buffer.from(reply.bytes,"base64"),{headers:{"Content-Type":"audio/mpeg","Cache-Control":"private, no-store"}}) : missing();
    }
    if(action==="delete-reply"){
      await env.DB.batch([
        env.DB.prepare("UPDATE music_gifts SET details=json_remove(details,'$.invite') WHERE id=?").bind(id),
        env.DB.prepare("DELETE FROM gift_files WHERE gift=? AND part=-1").bind(id)
      ]);
      return json({ok:true});
    }
    if(action!=="revoke")return missing();
    await env.DB.prepare("DELETE FROM music_gifts WHERE id=? AND owner=? AND state='shared'").bind(id,row.owner).run();
    return json({ok:true});
  }
  if(!session)return missing();
  if (action==="checkout") {
    // Existing drafts stay with their original provider when the default offer changes.
    const usePaypal = row ? !!paypalGiftProductMode(row.product) : paypalRequested;
    if (usePaypal ? !paypal : !enabled) return json({error:"checkout_closed"},503);
    const product = usePaypal ? paypalProduct : env.GIFT_PRODUCT_ID;
    if (row && (row.state!=="pending" || row.product!==product || row.created+3600000<Date.now())) return json({error:"check_order"},409);
    if (!row) {
      const error = await saveDraft(request,env,session,id,ownsSong,false,product);
      if (error) return error;
    }
    try {
      if (usePaypal) {
        const checkout = await openPaypalGift(env,{id,price,origin:url.origin});
        const key = paypalGiftOrderKey(mode,checkout.orderId);
        const saved = await env.DB.prepare("UPDATE music_gifts SET order_id=? WHERE id=? AND owner=? AND product=? AND state='pending' AND expires>? AND (order_id IS NULL OR order_id=?)")
          .bind(key,id,session.user_sub,paypalProduct,Date.now(),key).run();
        if (!saved.meta.changes) return json({error:"check_order"},409);
        return json({url:checkout.url});
      }
      const client = new WaffoPancake(credentials(env));
      const productId = env.GIFT_PRODUCT_ID;
      const catalog = await client.graphql.query({
        query:"query ($id: String!) { onetimeProduct(id: $id) { id prices { currency priceInfo { amount } } } }",
        variables:{id:productId}
      });
      const product = catalog.data?.onetimeProduct;
      if (catalog.errors?.length || product?.id!==productId ||
          !product.prices?.some(p=>p.currency==="USD" && Number(p.priceInfo?.amount)===Number(price))) {
        return json({error:"checkout_closed"},503);
      }
      const checkout = await client.checkout.authenticated.create({
        productId,currency:"USD", buyerIdentity:session.user_sub,buyerEmail:session.user_email || undefined,
        orderMerchantExternalId:"gift_"+id, expiresInSeconds:3600,
        metadata:{tier:"music-gift",gift:id,productId,account:session.user_sub},
        successUrl:new URL("/music-gift/?order="+id,env.NEXT_PUBLIC_SITE_URL || url.origin).href,
      },{idempotencyKey:"gift_"+id});
      if (!checkout.token || new URL(checkout.checkoutUrl).protocol!=="https:") throw Error();
      await recordEvent(env,"gift_checkout_opened","/music-gift/",{price});
      return json({url:checkout.checkoutUrl});
    } catch { return json({error:"checkout_failed"},502); }
  }
  if (!row) return missing();
  if (action==="paypal-capture") {
    if (!paypal) return missing();
    const orderId = request.headers.get("X-PayPal-Order") || "";
    const key = paypalGiftOrderKey(mode,orderId);
    if (!orderId || row.owner!==session.user_sub || row.product!==paypalProduct || row.order_id!==key) return missing();
    if (row.state==="paid") return json({ok:true});
    if (row.state!=="pending") return missing();
    try {
      const captureId=await capturePaypalGiftId(env,{id,orderId,price,origin:url.origin});
      if (!captureId) return json({error:"payment_unconfirmed"},409);
      const updated = await env.DB.prepare("UPDATE music_gifts SET state='paid',token=?,expires=?,paypal_capture_id=? WHERE id=? AND owner=? AND product=? AND order_id=? AND state='pending' AND expires>?")
        .bind(randomToken(24),Date.now()+30*DAY,captureId,id,session.user_sub,paypalProduct,key,Date.now()).run();
      if (updated.meta.changes) await recordEvent(env,"gift_paid","/music-gift/",{price,test:mode==="sandbox",provider:"paypal"}).catch(()=>{});
      else {
        const verified = await env.DB.prepare("SELECT 1 AS ok FROM music_gifts WHERE id=? AND owner=? AND product=? AND order_id=? AND state='paid'").bind(id,session.user_sub,paypalProduct,key).first();
        if(!verified) return json({error:"payment_unconfirmed"},409);
      }
      return json({ok:true});
    } catch { return json({error:"payment_unconfirmed"},502); }
  }
  if (action==="status") return json({state:row.state,retry:row.state==="pending" && row.created+3600000>Date.now()});
  if (row.state!=="paid") return missing();
  if(action==="choose"){
    if(Number(request.headers.get("content-length"))>4*1024*1024)return invalid();
    const form=await request.formData().catch(()=>null);
    const details=JSON.parse(row.details);
    if(!details.lengths||!["0","1"].includes(form?.get("selected")))return invalid();
    const selected=Number(form.get("selected"));
    const ending=form.get("ending");
    const writes=[];
    if(ending){
      if(selected!==details.selected||!ending.size||ending.type!=="audio/mpeg")return invalid();
      const audio=await ending.arrayBuffer();
      const duration=mp3Duration(audio)?.seconds;
      if(!duration||duration<=details.lengths[selected]||duration>details.lengths[selected]+25||duration>105)return invalid();
      const part=selected===1?-2:0;
      writes.push(env.DB.prepare("DELETE FROM gift_files WHERE gift=? AND part=?").bind(id,part),...storeTrack(env,id,part,audio));
      details.lengths[selected]=duration;
    }
    details.selected=selected;
    details.cues??={};
    if(form.has("times")){
      let times;
      try{times=JSON.parse(form.get("times"));}catch{return invalid();}
      if(!Array.isArray(times)||times.length!==details.lines.length||
        !times.every((t,i)=>Number.isFinite(t)&&t>=0&&t<details.lengths[selected]&&(!i||t>times[i-1])))return invalid();
      details.cues[selected]=times;
    }
    details.times=details.cues[selected]??details.lines.map((_,i)=>details.lengths[selected]*i/details.lines.length);
    writes.push(env.DB.prepare("UPDATE music_gifts SET details=? WHERE id=? AND state='paid' AND owner=? AND expires>?")
      .bind(JSON.stringify(details),id,session.user_sub,Date.now()));
    await env.DB.batch(writes);
    return json({ok:true});
  }
  if (action==="download") return deliver(env,row,true,request);
  if (action==="revoke") {
    await env.DB.prepare("UPDATE music_gifts SET token=NULL WHERE id=? AND owner=?").bind(id,session.user_sub).run();
    return json({ok:true});
  }
  return missing();
}

// Only route verified provider events here. Gift orders never grant or remove subscriptions.
export async function giftEvent(env,event,info) {
  const data = event.data;
  const meta = data.orderMetadata || {};
  const external = data.orderMerchantExternalId || "";
  const id = meta.gift || external.slice(5);
  if (!idPattern.test(id) || !info.orderId || info.mode!==(env.SHIPSITE_ENVIRONMENT==="production"?"production":"test")) return {applied:false,note:"invalid_gift"};
  const row = await env.DB.prepare("SELECT * FROM music_gifts WHERE id=?").bind(id).first();
  if (!row || paypalGiftProductMode(row.product) || row.state==="shared" || row.expires<=Date.now() || (row.order_id && row.order_id!==info.orderId) ||
      (external && external!=="gift_"+id)) return {applied:false,note:"gift_not_found"};
  const refund = info.type==="refund.succeeded" || info.type==="order.refunded";
  if (!refund && (info.type!=="order.completed" || info.currency!=="USD" || info.amountUsd!==Number(price) ||
      (data.paymentStatus && data.paymentStatus!=="succeeded") || (data.orderStatus && data.orderStatus!=="completed") ||
      info.productId!==row.product || meta.account!==row.owner || (data.merchantProvidedBuyerIdentity && data.merchantProvidedBuyerIdentity!==row.owner))) {
    return {applied:false,note:"gift_payment_mismatch"};
  }
  const result = refund
    ? await env.DB.prepare("UPDATE music_gifts SET state='refunded',order_id=?,token=NULL,expires=? WHERE id=? AND (order_id IS NULL OR order_id=?) AND state!='refunded'")
      .bind(info.orderId,Date.now(),id,info.orderId).run()
    : await env.DB.prepare("UPDATE music_gifts SET state='paid',order_id=?,token=?,expires=? WHERE id=? AND state='pending' AND expires>?")
      .bind(info.orderId,randomToken(24),Date.now()+30*DAY,id,Date.now()).run();
  if (result.meta.changes) await recordEvent(env,refund?"gift_refunded":"gift_paid","/music-gift/",{price,test:info.mode==="test",provider:"waffo"});
  return {applied:!!result.meta.changes,duplicate:!result.meta.changes};
}

/** PayPal posts from another origin. Verified provider signature replaces browser-session auth. */
async function paypalGiftWebhook(request,env,origin) {
  if(request.method!=="POST" || !paypalGiftWebhookReady(env,origin))return missing();
  const mode=paypalGiftMode(env,origin);
  const product=paypalGiftProduct(mode);
  if(request.headers.get("Content-Type")?.split(";",1)[0].trim().toLowerCase()!=="application/json")return invalid();
  if(Number(request.headers.get("Content-Length"))>65536)return json({error:"oversize"},413);
  let payload;
  try {
    const reader=request.body?.getReader();
    if(!reader)return invalid();
    const chunks=[];let size=0;
    for(;;){
      const {done,value}=await reader.read();if(done)break;
      size+=value.byteLength;
      if(size>65536){await reader.cancel();return json({error:"oversize"},413);}
      chunks.push(value);
    }
    payload=JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch { return invalid(); }
  try {
    const verdict=await verifiedPaypalGiftRevocation(env,request.headers,payload,price,fetch,origin);
    if(verdict.status!==200)return json({error:"webhook_not_verified"},verdict.status);
    if(!verdict.captureId)return json({ok:true});
    const capture=verdict.captureId;
    const changed=await env.DB.prepare("UPDATE music_gifts SET state='refunded',token=NULL WHERE product=? AND paypal_capture_id=? AND state='paid'")
      .bind(product,capture).run();
    if(changed.meta.changes){
      await recordEvent(env,"gift_refunded","/music-gift/",{price,test:mode==="sandbox",provider:"paypal"}).catch(()=>{});
      return json({ok:true});
    }
    // The capture grant can still be in flight; retry, but ACK duplicate events on retained refunded rows.
    const prior=await env.DB.prepare("SELECT 1 AS ok FROM music_gifts WHERE product=? AND paypal_capture_id=? AND state='refunded'")
      .bind(product,capture).first();
    return prior?json({ok:true}):json({error:"capture_not_bound"},503);
  } catch { return json({error:"webhook_unavailable"},503); }
}

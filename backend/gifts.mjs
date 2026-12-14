import { Buffer } from "node:buffer";
import { WaffoPancake } from "@waffo/pancake-ts";
import { json, randomToken, sessionFor, getAudio, recordEvent } from "./store.mjs";
import { mp3Duration } from "./validate.mjs";
import { tracks } from "../app/music-gift/tracks.mjs";

const DAY = 86400000;
const price = "9.99";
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

async function saveDraft(request, env, session, id, ownsSong) {
  const size = Number(request.headers.get("content-length"));
  if (!size || size > 16*1024*1024) return json({error:"check_file_size"},413);
  const now = Date.now();
  const count = await env.DB.prepare("SELECT count(*) AS n FROM music_gifts WHERE owner=? AND state='pending' AND expires>?").bind(session.user_sub,now).first();
  if (count.n >= 5) return json({error:"too_many_drafts"},429);
  const form = await request.formData().catch(()=>null);
  if (!form) return invalid();
  const [to,from,note,lyrics,source] = ["to","from","note","lyrics","source"].map(k=>form.get(k));
  if (![to,from,note,lyrics,source].every(x=>typeof x==="string") ||
      !to.trim() || !from.trim() || !note.trim() || to.length>32 || from.length>32 || note.length>240 || lyrics.length>1200) return invalid();
  const photos = form.getAll("photo");
  if (photos.length>6) return invalid();
  const track = tracks.find(t=>t.file===source);
  let song;
  if (track) {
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
    if (!job?.song_key || job.status!=="done" || !ownsSong(request,{kind:"user",ownerKey:"user:"+session.user_sub},job)) return missing();
    song = await (await getAudio(env,job.song_key))?.arrayBuffer();
  }
  const length = song && mp3Duration(song)?.seconds;
  if (!length || length<0.5) return invalid();
  const lines = track?.lines || lyrics.split("\n").map(s=>s.trim()).filter(Boolean);
  const times = track?.times || lines.map((_,i)=>length*i/lines.length);
  const details = JSON.stringify({to,from,note,lines,times,builtIn:!!track});
  const writes = [env.DB.prepare("INSERT INTO music_gifts(id,owner,product,details,created,expires) VALUES(?,?,?,?,?,?)")
    .bind(id,session.user_sub,env.GIFT_PRODUCT_ID,details,now,now+DAY)];
  for (let part=0;part<=photos.length;part++) {
    const photo = photos[part-1];
    if (part && (!photo?.size || photo.type!=="image/jpeg" || photo.size>2*1024*1024)) return invalid();
    const file = part ? await photo.arrayBuffer() : song;
    if (part && (file.byteLength<4 || new DataView(file).getUint16(0)!==0xffd8)) return invalid();
    for (let offset=0;offset<file.byteLength;offset+=700000) {
      writes.push(env.DB.prepare("INSERT INTO gift_files(gift,part,chunk,bytes) VALUES(?,?,?,?)")
        .bind(id,part,offset/700000,Buffer.from(file,offset,Math.min(700000,file.byteLength-offset)).toString('base64')));
    }
  }
  await env.DB.batch(writes);
  await recordEvent(env,"gift_checkout_requested","/music-gift/",{source:track?"sample":source==="upload"?"upload":"generated"});
}

async function deliver(env,row,owner) {
  const parts = await env.DB.prepare("SELECT part,bytes FROM gift_files WHERE gift=? ORDER BY part,chunk").bind(row.id).all();
  const files = [];
  for (const item of parts.results) (files[item.part] ??= []).push(Buffer.from(item.bytes,'base64'));
  if (!files[0]) return missing();
  const data = new FormData();
  data.set("details",row.details);
  data.set("expires",String(row.expires));
  if (owner && row.token) data.set("token",row.token);
  files.forEach((chunks,i)=>data.append(i?"photo":"song",new Blob(chunks,{type:i?"image/jpeg":"audio/mpeg"}),i?"photo.jpg":"song.mp3"));
  return new Response(data,{headers:{"Cache-Control":"private, no-store","X-Robots-Tag":"noindex, nofollow"}});
}

export async function gifts(request,env,url,enabled,ownsSong) {
  const action = url.pathname.slice("/api/gifts/".length);
  if (action==="offer" && request.method==="GET") {
    const session = await sessionFor(env,request);
    const orders = session && url.searchParams.has("mine")
      ? (await env.DB.prepare("SELECT id, created, state, json_extract(details,'$.to') AS recipient FROM music_gifts WHERE owner=? AND expires>? ORDER BY created DESC LIMIT 30")
        .bind(session.user_sub,Date.now()).all()).results : [];
    return json({enabled,price,signedIn:!!session,orders,offline:env.GIFT_CHECKOUT_ENABLED!=="true"});
  }
  if (request.method!=="POST" || request.headers.get("Origin")!==url.origin) return missing();
  const id = request.headers.get("X-Gift-Id") || "";
  if (action==="open") {
    if (!/^[a-f0-9]{48}$/.test(id)) return missing();
    const row = await env.DB.prepare("SELECT id,details,expires FROM music_gifts WHERE token=? AND state='paid' AND expires>?").bind(id,Date.now()).first();
    return row ? deliver(env,row,false) : missing();
  }
  if (!idPattern.test(id)) return invalid();
  const session = await sessionFor(env,request);
  if (!session) return json({error:"login_required"},401);
  const row = await env.DB.prepare("SELECT * FROM music_gifts WHERE id=?").bind(id).first();
  if (row && (row.owner!==session.user_sub || row.expires<=Date.now())) return missing();
  if (action==="checkout") {
    if (!enabled) return json({error:"checkout_closed"},503);
    if (row && (row.state!=="pending" || row.product!==env.GIFT_PRODUCT_ID || row.created+3600000<Date.now())) return json({error:"check_order"},409);
    if (!row) {
      const error = await saveDraft(request,env,session,id,ownsSong);
      if (error) return error;
    }
    try {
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
  if (action==="status") return json({state:row.state,retry:row.state==="pending" && row.created+3600000>Date.now()});
  if (row.state!=="paid") return missing();
  if (action==="download") return deliver(env,row,true);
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
  if (!row || row.expires<=Date.now() || (row.order_id && row.order_id!==info.orderId) ||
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
  if (result.meta.changes) await recordEvent(env,refund?"gift_refunded":"gift_paid","/music-gift/",{price});
  return {applied:!!result.meta.changes,duplicate:!result.meta.changes};
}

import { Buffer } from "node:buffer";
import { json, sha256Hex } from "./store.mjs";
import { magentaConfigured, bridgeUrl } from "./magenta.mjs";
import { mp3Duration } from "./validate.mjs";
import { songProblem } from "../app/music-gift/story.mjs";

export function storeTrack(env,id,part,bytes) {
  const writes=[];
  for(let offset=0;offset<bytes.byteLength;offset+=700000){
    writes.push(env.DB.prepare("INSERT INTO gift_files(gift,part,chunk,bytes) VALUES(?,?,?,?)")
      .bind(id,part,offset/700000,Buffer.from(bytes,offset,Math.min(700000,bytes.byteLength-offset)).toString("base64")));
  }
  return writes;
}

export function canSing(env) {
  return env.GIFT_SINGING_ENABLED==="true" && magentaConfigured(env);
}

export async function giftSong(request,env,id){
  if(!canSing(env))return json({error:"singing_closed"},503);
  if(!request.headers.get("content-type")?.startsWith("application/json") ||
    Number(request.headers.get("content-length"))>4096 || !/^[a-f0-9]{32}$/.test(id))return json({error:"invalid_request"},400);
  const {lyrics,style,version=0}=await request.json().catch(()=>null)??{};
  if(typeof lyrics!=="string" || songProblem(lyrics) || !["warm","quiet","bright","retro"].includes(style) ||
    ![0,1].includes(version))return json({error:"invalid_song"},400);
  // A random client nonce plus the exact draft makes polling idempotent without storing text in D1.
  const job=await sha256Hex(JSON.stringify([id,lyrics,style,version]));
  const bucket=await sha256Hex([env.MAGENTA_BRIDGE_TOKEN,request.headers.get("CF-Connecting-IP")||"local",Math.floor(Date.now()/86400000)].join("|"));
  const url=bridgeUrl(env.MAGENTA_BACKING_URL);
  url.pathname=url.pathname.replace(/backing$/,"gift-song");
  try{
    const response=await fetch(url,{
      method:"POST",redirect:"manual",signal:AbortSignal.timeout(15000),
      headers:{Authorization:"Bearer "+env.MAGENTA_BRIDGE_TOKEN.trim(),"Content-Type":"application/json"},
      body:JSON.stringify({id:job.slice(0,32),lyrics,style,version,bucket}),
    });
    if(response.status===202)return json({status:"singing"},202);
    if(response.status===429)return json({error:"busy"},429);
    if(response.status!==200||!response.headers.get("content-type")?.startsWith("audio/mpeg"))throw Error();
    const data=await response.arrayBuffer();
    const length=mp3Duration(data)?.seconds;
    if(!length||length<10||length>75||data.byteLength>10*1024*1024)throw Error();
    const headers=new Headers({"Content-Type":"audio/mpeg","Cache-Control":"private, no-store"});
    const check=response.headers.get("X-Gift-Check");
    if(check&&check.length<60&&/^\[[\d, ]*\]$/.test(check))headers.set("X-Gift-Check",check);
    if(env.GIFT_CHECKOUT_ENABLED!=="true")return new Response(data,{headers});
    const clip=mp3Duration(data,true);
    if(!clip || length<20)return json({error:"singing_unavailable"},502);
    // A 64-character receipt cannot be used as an order ID or a public link.
    const receipt=await sha256Hex(JSON.stringify([job,env.MAGENTA_BRIDGE_TOKEN,await crypto.subtle.digest("SHA-256",data).then(b=>Buffer.from(b).toString("hex"))]));
    const now=Date.now();
    const details=JSON.stringify({version,style,length,words:await sha256Hex(lyrics.split("\n").map(s=>s.trim()).filter(Boolean).join("\n"))});
    await env.DB.batch([
      env.DB.prepare("INSERT OR REPLACE INTO music_gifts(id,owner,product,details,created,expires,state) VALUES(?,?,?,?,?,?,'preview')")
        .bind(receipt,"preview","preview",details,now,now+3600000),
      ...storeTrack(env,receipt,0,data)
    ]);
    headers.set("X-Gift-Preview",receipt);
    return new Response(clip,{headers});
  }catch{return json({error:"singing_unavailable"},502);}
}

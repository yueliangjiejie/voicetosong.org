import { json, sha256Hex } from "./store.mjs";
import { magentaConfigured, bridgeUrl } from "./magenta.mjs";
import { mp3Duration } from "./validate.mjs";
import { songProblem } from "../app/music-gift/story.mjs";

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
    return new Response(data,{headers});
  }catch{return json({error:"singing_unavailable"},502);}
}

"use client";

import { useEffect, useRef, useState } from "react";
import { dataURL } from "./files";
import { songProblem } from "./story.mjs";

export type Take={lyrics:string;style:string;url:string;version:number;receipt?:string;weak?:number[]};

export function Singer({pending,onStart,onFinish,lyrics,style,onTake,take,onBusy,onStop,disabled,other,onRecord }:{pending?:{id:string;version:number};onStart:(id:string,version:number)=>void;onFinish:(id:string)=>void;onRecord:()=>void;other?:Take;disabled:boolean;lyrics:string;style:string;take?:Take;onTake:(t:Take)=>void;onBusy:(b:boolean)=>void;onStop:()=>void}){
  const [status,setStatus]=useState("");
  const [error,setError]=useState("");
  const [offline,setOffline]=useState(false);
  useEffect(()=>{
    const controller=new AbortController();
    if(!take)void fetch("/api/generate/status",{cache:"no-store",signal:controller.signal})
      .then(r=>r.json()).then(data=>setOffline(!data.ready)).catch(()=>{if(!controller.signal.aborted)setOffline(true);});
    return ()=>controller.abort();
  },[take]);
  const run=useRef<AbortController|null>(null);
  const nonce=useRef("");
  const problem=songProblem(lyrics);
  useEffect(()=>()=>run.current?.abort(),[]);
  async function sing(){
    if(run.current||problem||disabled)return;
    const version=pending?.version??(take?.version===0?1:0);
    const controller=new AbortController();
    run.current=controller;
    nonce.current=pending?.id||nonce.current||crypto.randomUUID().replaceAll("-","");
    onStart(nonce.current,version);
    onStop();onBusy(true);setError("");setStatus("Sending your lyrics…");
    try{
      const started=Date.now();
      let lastContact=started;
      while(!controller.signal.aborted&&Date.now()-started<360000){
        const result=await fetch("/api/gifts/sing",{
          method:"POST",headers:{"Content-Type":"application/json","X-Gift-Id":nonce.current},
          body:JSON.stringify({lyrics,style,version}),signal:AbortSignal.any([controller.signal,AbortSignal.timeout(20000)]),
        }).catch(()=>null);
        if(controller.signal.aborted)return;
        if(!result||result.status>=500){
          if(Date.now()-lastContact>90000)throw Error();
          setStatus("Reconnecting to the studio… Your lyrics are here. Stop waiting to record your own voice.");
          await new Promise<void>(resolve=>{
            function retry(){clearTimeout(timer);window.removeEventListener("online",retry);resolve();}
            const timer=window.setTimeout(retry,5000);
            window.addEventListener("online",retry);
          });
          continue;
        }
        setOffline(false);lastContact=Date.now();
        if(result.status===429)throw Error("busy");
        if(result.status===202){
          setStatus("Singing your words · "+Math.floor((Date.now()-started)/1000)+"s · Keep this tab open");
          await new Promise(resolve=>setTimeout(resolve,3500));
          continue;
        }
        if(!result.ok||!result.headers.get("content-type")?.startsWith("audio/mpeg")){nonce.current="";throw Error();}
        const receipt=result.headers.get('X-Gift-Preview')||undefined;
        const url=await dataURL(await result.blob());
        const check=result.headers.get("X-Gift-Check");
        const weak=check?JSON.parse(check):undefined;
        if(!controller.signal.aborted){onFinish(nonce.current);onTake({lyrics,style,url,version,receipt,weak});}
        return;
      }
      if(!controller.signal.aborted)throw Error();
    }catch(e){
      if(!controller.signal.aborted)setError(e instanceof Error&&e.message==="busy"?"The studio is full. Try again later or record your own voice.":"We couldn’t finish this take. Your words are safe here. Try again or choose your own voice.");
    }finally{
      run.current=null;onBusy(false);setStatus("");
    }
  }
  return <div className="mg-singer">
    <small>{problem||"Generate sends these lyrics and your style to our singing engine. Use nicknames and omit private details. We check for missing lines and may retry or repeat the ending. Allow a few minutes."}</small>
    {status?<><p role="status">{status}</p><button type="button" className="mg-link" onClick={()=>run.current?.abort()}>Stop waiting</button></>:
      <button type="button" className="btn btn--primary" disabled={!!problem||disabled} onClick={other?()=>onTake(other):sing}>{other?"Switch to take "+(other.version+1):take?.receipt?"Prepare second preview":take?"Try take "+(take.version===0?"2":"1"):pending?"Resume singing":"Generate my song"}</button>}
    {!status&&!take&&(offline||error)&&<div>
      {offline&&<p>The studio may be offline. Try again or record over the music here on your device.</p>}
      <button type="button" className="mg-link" disabled={disabled} onClick={onRecord}>Record my own version</button>
    </div>}
    {error&&<p role="alert">{error}</p>}
    {take?.receipt&&<small>{other?"Both previews are ready. The take you pick opens first after payment.":"This is a free excerpt. Prepare the other performance before checkout so both full songs are ready. Previews are held for one hour."}</small>}
    {take?.weak&&take.weak.length>0&&take.weak.includes(lyrics.split("\n").filter(s=>s.trim()).length)&&
      <strong>Your last line may be missing. You can add a spoken ending to the full song.</strong>}
    {take?.weak&&<div role="status">{take.weak.length?<><strong>Listen closely to these lines</strong>
      <small>The vocal check couldn’t confirm them. Try the other take or add a spoken ending to the full song.</small>
      {lyrics.split("\n").filter(s=>s.trim()).map((line,i)=>take.weak?.includes(i+1)&&<p key={i}>{i+1}. {line}</p>)}</>:
      <small>The vocal check flagged no lines. Listen for pronunciation and meaning.</small>}</div>}
    {take&&<small>Take {take.version+1} · AI vocals may skip or change words. Listen all the way through before sharing. Adjust timing below if needed.</small>}
  </div>;
}

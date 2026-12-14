"use client";

import { useEffect, useRef, useState } from "react";
import { dataURL } from "./files";
import { songProblem } from "./story.mjs";

export type Take={lyrics:string;style:string;url:string;version:number};

export function Singer({lyrics,style,onTake,take,onBusy,onStop,disabled,other}:{other?:Take;disabled:boolean;lyrics:string;style:string;take?:Take;onTake:(t:Take)=>void;onBusy:(b:boolean)=>void;onStop:()=>void}){
  const [status,setStatus]=useState("");
  const [error,setError]=useState("");
  const run=useRef<AbortController|null>(null);
  const nonce=useRef("");
  const problem=songProblem(lyrics);
  useEffect(()=>()=>run.current?.abort(),[]);
  async function sing(){
    if(run.current||problem||disabled)return;
    const version=take?.version===0?1:0;
    const controller=new AbortController();
    run.current=controller;
    nonce.current ||= crypto.randomUUID().replaceAll("-","");
    onStop();onBusy(true);setError("");setStatus("Sending your lyrics…");
    try{
      const started=Date.now();
      while(!controller.signal.aborted&&Date.now()-started<360000){
        const result=await fetch("/api/gifts/sing",{
          method:"POST",headers:{"Content-Type":"application/json","X-Gift-Id":nonce.current},
          body:JSON.stringify({lyrics,style,version}),signal:controller.signal,
        });
        if(result.status===429)throw Error("busy");
        if(result.status===202){
          setStatus("Singing your words · "+Math.floor((Date.now()-started)/1000)+"s · Keep this tab open");
          await new Promise(resolve=>setTimeout(resolve,3500));
          continue;
        }
        if(!result.ok||!result.headers.get("content-type")?.startsWith("audio/mpeg")){nonce.current="";throw Error();}
        const url=await dataURL(await result.blob());
        if(!controller.signal.aborted)onTake({lyrics,style,url,version});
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
    <small>{problem||"Generate sends these lyrics and your style to our singing engine. Use nicknames and omit private details. Allow a few minutes."}</small>
    {status?<><p role="status">{status}</p><button type="button" className="mg-link" onClick={()=>run.current?.abort()}>Stop waiting</button></>:
      <button type="button" className="btn btn--primary" disabled={!!problem||disabled} onClick={other?()=>onTake(other):sing}>{other?"Switch to take "+(other.version+1):take?"Try take "+(take.version===0?"2":"1"):"Generate my song"}</button>}
    {error&&<p role="alert">{error}</p>}
    {take&&<small>Take {take.version+1} · AI vocals may skip or change words. Listen all the way through before sharing. Adjust timing below if needed.</small>}
  </div>;
}

"use client";

import {useState} from "react";

type Story={name:string;memory:string;idea:string;events:string[];note:string;we:boolean;occasion:string};

export function Lyricist({story,apply}:{story:Story;apply:(words:string)=>void}){
  const [proposal,setProposal]=useState("");
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  async function write(){
    setBusy(true);setError("");
    try{
      const response=await fetch("/api/gifts/lyrics",{method:"POST",headers:{"Content-Type":"application/json"},
        body:JSON.stringify(story),signal:AbortSignal.timeout(35000)});
      if(response.status===429){setError("The daily writing limit has been reached. Your draft is still editable.");return;}
      if(!response.ok)throw Error();
      setProposal((await response.json()).lyrics);
    }catch{setError("We couldn’t make a usable version. Try a shorter memory or keep editing your draft.");}
    finally{setBusy(false);}
  }
  return <section className="mg-singer">
    <strong>Another way to tell your story</strong>
    <small>Ask Gemma to write a verse and chorus from your answers. Your chosen name, occasion, perspective and story go to Cloudflare Workers AI only when you ask. Leave out private details.</small>
    {proposal&&<><p className="mg-proposal">{proposal}</p>
      <small>Check the details before replacing your draft. Your original message is the last line.</small>
      <div className="mg-guide"><button type="button" className="btn btn--primary" disabled={busy} onClick={()=>{apply(proposal);setProposal("");}}>Use these lyrics</button>
      <button type="button" className="mg-link" disabled={busy} onClick={()=>setProposal("")}>Keep mine</button></div></>}
    <button type="button" className="mg-link" disabled={busy} onClick={write}>{busy?"Writing your song…":proposal?"Try another draft":"Write an AI draft"}</button>
    {error&&<small role="status">{error}</small>}
  </section>;
}

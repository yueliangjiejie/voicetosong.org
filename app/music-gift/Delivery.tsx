"use client";

import { useEffect, useRef, useState } from "react";
import { QRCodeSVG } from "qrcode.react";
import { dataURL, saveGift, type Letter } from "./files";
import { openLetter } from "./letter";

export type Offer = {enabled:boolean;price:string;signedIn:boolean;offline:boolean;orders:{id:string;created:number;state:string;recipient:string}[]};
type Assets = {css:string;js:string;cover:string};
export const songUrl = (id:string)=>"/api/generate/"+id+"/audio";

async function call(action:string,id:string,body?:FormData) {
  return fetch("/api/gifts/"+action,{method:"POST",headers:{"X-Gift-Id":id},body});
}

async function checkout(id:string,body?:FormData) {
  const res=await call("checkout",id,body);
  const data=await res.json();
  if(!res.ok || !data.url) throw Error(data.error);
  history.replaceState(null,"","/music-gift/?order="+id);
  location.assign(data.url);
}

export function Buy({letter,source,offer}:{letter:Letter;source:string;offer:Offer}) {
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const [signedIn,setSignedIn]=useState(offer.signedIn);
  const order=useRef("");
  useEffect(()=>{
    async function refresh(){
      try{setSignedIn((await (await fetch("/api/gifts/offer")).json()).signedIn);}catch{}
    }
    window.addEventListener("focus",refresh);
    return ()=>window.removeEventListener("focus",refresh);
  },[]);
  async function buy(){
    if(busy)return;
    setBusy(true);setError("");
    try{
      const form=new FormData();
      for(const key of ["to","from","note"] as const)form.set(key,letter[key]);
      form.set("source",source);
      form.set("lyrics",letter.lines.join("\n"));
      if(source==="upload")form.set("song",await (await fetch(letter.song)).blob(),"song.mp3");
      for(const photo of letter.photos)form.append("photo",await (await fetch(photo)).blob(),"photo.jpg");
      order.current ||= crypto.randomUUID().replaceAll("-","");
      await checkout(order.current,form);
    }catch(e){
      const reason=e instanceof Error ? e.message : "";
      if(reason==="login_required")setSignedIn(false);
      setError(reason==="checkout_closed"?"Checkout is unavailable. No payment has been taken.":
        reason==="check_file_size"?"Use fewer photos. The gift must be under 16 MB.":
        reason==="invalid_gift"?"Check the MP3 and photos, then try again.":
        reason==="too_many_drafts"?"You have five pending gifts. Return to an earlier checkout or try again tomorrow.":
        "Checkout couldn’t open. Your preview is still here. Please try again.");
      setBusy(false);
    }
  }
  return <section className="mg-offer">
    <div><h2>Make it theirs</h2>
      <p>Full MP3, offline keepsake, gift link and printable QR card.</p>
      <small>One payment · No subscription · Anyone with the link can listen for 30 days.</small>
      <small>Checkout uploads your gift. Unpaid drafts expire after 24 hours.</small>
    </div>
    <div>{signedIn?<button className="btn btn--primary" disabled={busy} onClick={buy}>{busy?"Opening checkout…":"Unlock gift · $"+offer.price}</button>:
      <><a className="btn btn--primary" href="/api/auth/google/start?return=%2Fmusic-gift%2F%23signed-in" target="_blank" rel="noopener noreferrer">Sign in to buy · ${offer.price}</a><small>Return to this tab after signing in.</small></>}
      {error&&<p role="alert">{error}</p>}</div>
  </section>;
}

export function Exports({letter,link,until,css,js}:{letter:Letter;link?:string;until?:string;css:string;js:string}){
  const {to,from,note,photos,cover}=letter;
  return <>
    <div className="mg-actions">
      <a className="btn btn--secondary" href={letter.song} download="Voicetosong.mp3">Save MP3</a>
      <button className="btn btn--secondary" onClick={()=>saveGift(letter,css,js)}>Download gift</button>
      {link!==""&&<button className="btn btn--secondary" onClick={()=>window.print()}>Print card</button>}
    </div>
    {link!==""&&<div className="mg-print"><img src={photos[0]||cover} alt="" /><h2>For {to}</h2><p>{note}</p><p>With love, {from}</p>
      <QRCodeSVG value={link||"For "+to+"\n"+note+"\nFrom "+from} size={184} marginSize={4} level="M"/>
      <small>{link?"Scan to open your song by "+until+".":"Scan to read your note. Open the gift file for the song."}<br/>Made with <a href="https://voicetosong.org/">voicetosong.org</a></small>
    </div>}
  </>;
}

export function Delivery({id,recipient,css,js,cover}:Assets & {id:string;recipient:boolean}){
  const [letter,setLetter]=useState<Letter>();
  const [link,setLink]=useState("");
  const [until,setUntil]=useState("");
  const [message,setMessage]=useState(recipient?"Opening your gift…":"Checking your payment…");
  const [retry,setRetry]=useState(false);
  const [login,setLogin]=useState(false);
  const [notice,setNotice]=useState("");
  const player=useRef<HTMLDivElement>(null);
  useEffect(()=>{
    let active=true,timer:number,attempts=0;
    async function load(){
      try{
        if(!recipient){
          const res=await call("status",id);
          if(!active)return;
          if(res.status===401){setLogin(true);setMessage("Sign in with the account that bought this gift.");return;}
          if(!res.ok)throw Error();
          const status=await res.json();
          if(status.state==="pending"){
            setMessage("Payment hasn’t been confirmed yet. If you’ve paid, please don’t pay again.");
            if(++attempts<20)timer=window.setTimeout(load,3000);
            else setMessage("Still waiting for confirmation. Refresh this page or contact support with your receipt.");
            setRetry(!!status.retry && attempts>=3);
            return;
          }
          if(status.state!=="paid")throw Error();
        }
        const response=await call(recipient?"open":"download",id);
        if(!response.ok)throw Error();
        const data=await response.formData();
        const song=await dataURL(data.get("song") as Blob);
        const photos=await Promise.all(data.getAll("photo").map(p=>dataURL(p as Blob)));
        if(!active)return;
        setLetter({...JSON.parse(String(data.get("details"))),cover,photos,song});
        if(data.get("token"))setLink(location.origin+"/music-gift/#open="+data.get("token"));
        setUntil(new Date(Number(data.get("expires"))).toLocaleDateString("en-US",{dateStyle:"medium"}));
      }catch{
        if(active){setRetry(false);setMessage(recipient?"We couldn’t open this gift. The link may have expired or been turned off.":"We couldn’t retrieve this gift. Check your account or contact support before purchasing again.");}
      }
    }
    void load();
    return ()=>{active=false;clearTimeout(timer);};
  },[id,recipient,cover]);
  useEffect(()=>{if(letter&&player.current)return openLetter(player.current,letter);},[letter]);
  async function revoke(){
    if(!confirm("Turn off this link and its QR code permanently? Your downloads will still work."))return;
    try{
      if(!(await call("revoke",id)).ok)throw Error();
      setLink("");setNotice("Link and QR code turned off.");
    }catch{setNotice("We couldn’t turn off the link. Please try again.");}
  }
  return <main id="main" className="hero-band mg mg-preview" data-clarity-mask="true">
    <div className="shell">
      {!letter?<div className="mg-help"><h1>{recipient?"Your music gift":"Your order"}</h1><p role="status">{message}</p>
        {login&&<a className="btn btn--primary" href={"/api/auth/google/start?return="+encodeURIComponent("/music-gift/?order="+id)}>Sign in</a>}
        {retry&&<button className="btn btn--secondary" onClick={()=>{setRetry(false);void checkout(id).catch(()=>setMessage("Check your order before trying again."));}}>Resume unpaid checkout</button>}
        <p><a href="/contact/">Get help</a></p>
      </div>:<>
        {!recipient&&<>
          <section className="mg-offer">
            <div><h1>Your gift is ready</h1>
              <p>Download your keepsake by {until}. {link?"Anyone with the link can listen until then.":"Link sharing is off."}</p>
              {link&&<input aria-label="Gift link" readOnly value={link} onFocus={e=>e.target.select()}/>}
              {notice&&<p role="status">{notice}</p>}
            </div>
            {link&&<div>
              <button className="btn btn--primary" onClick={async()=>{try{await navigator.clipboard.writeText(link);setNotice("Gift link copied.");}catch{setNotice("Select and copy the link above.");}}}>Copy gift link</button>
              {typeof navigator.share==="function"&&<button className="mg-link" onClick={()=>void navigator.share({title:"A song for you",url:link}).catch(()=>{})}>Share gift</button>}
              <a className="mg-link" rel="noreferrer" target="_blank" href={"https://wa.me/?text="+encodeURIComponent("A song for you "+link)}>WhatsApp</a>
              <a className="mg-link" href={"mailto:?subject=A%20song%20for%20you&body="+encodeURIComponent(link)}>Email</a>
              <button className="mg-link" onClick={revoke}>Turn off link</button>
            </div>}
          </section>
          <Exports letter={letter} link={link} until={until} css={css} js={js}/>
        </>}
        <div ref={player}/>
      </>}
    </div>
  </main>;
}

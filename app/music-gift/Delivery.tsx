"use client";

import { useEffect, useRef, useState } from "react";
import { reportEvent } from "@/lib/events";
import { QRCodeSVG } from "qrcode.react";
import { dataURL, saveGift, type Letter } from "./files";
import VoiceNote from "./VoiceNote";
import { openLetter } from "./letter";

export type Offer = {lyricist?:boolean;local?:boolean;singing?:boolean;paypal?:boolean;paypalMode?:"sandbox"|"live"|null;enabled:boolean;sharing:boolean;price:string;signedIn:boolean;offline:boolean;orders:{id:string;created:number;state:string;recipient:string}[]};
type Assets = {css:string;js:string;cover:string};
export const songUrl = (id:string)=>"/api/generate/"+id+"/audio";

async function call(action:string,id:string,body?:FormData|Blob) {
  return fetch("/api/gifts/"+action,{method:"POST",headers:{"X-Gift-Id":id},body,signal:AbortSignal.timeout(60000)});
}

async function checkout(id:string,body?:FormData) {
  const res=await call("checkout",id,body);
  const data=await res.json();
  if(!res.ok || !data.url) throw Error(data.error);
  history.replaceState(null,"","/music-gift/?order="+id);
  location.assign(data.url);
}

export function Buy({letter,source,offer,restart}:{letter:Letter;source:string;offer:Offer;restart:()=>void}) {
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const [expired,setExpired]=useState(false);
  const [invite,setInvite]=useState(false);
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
      const form=await packageLetter({...letter,invite},source);
      order.current ||= crypto.randomUUID().replaceAll("-","");
      await checkout(order.current,form);
    }catch(e){
      const reason=e instanceof Error ? e.message : "";
      if(reason==="login_required")setSignedIn(false);
      if(reason==="preview_expired")setExpired(true);
      setError(reason==="preview_expired"?"Your previews expired. Make fresh ones for free before paying.":
        reason==="checkout_closed"?"Checkout is unavailable. No payment has been taken.":
        reason==="check_file_size"?"Use fewer photos. The gift must be under 16 MB.":
        reason==="invalid_gift"?"Check the MP3 and photos, then try again.":
        reason==="too_many_drafts"?"You have five pending gifts. Return to an earlier checkout or try again tomorrow.":
        "Checkout couldn’t open. Your preview is still here. Please try again.");
      setBusy(false);
    }
  }
  return <section className="mg-offer">
    <div><h2>Send the full gift to {letter.to}</h2>
      <p>{letter.clips?"Both full performances are ready. Choose one to share and download both MP3s.":"Get this full recording as an MP3."} Includes a gift page, printable QR card and offline keepsake.</p>
      <label className="mg-invite"><input type="checkbox" disabled={busy} checked={invite} onChange={e=>{setInvite(e.target.checked);order.current="";}}/>Invite one private voice reply</label>
      {invite&&<small>The first person with the link can reply. Only you can play or delete it in My gifts.</small>}
      <small>One payment · No subscription · Anyone with the link can listen for 30 days.</small>
      <small>Find your order in My gifts with the same Google account. Pending orders expire after 24 hours. <a href="/refund-policy/#music-gift" target="_blank" rel="noreferrer">Order help and refunds</a></small>
    </div>
    <div>{expired?<button className="btn btn--primary" onClick={restart}>Make new previews</button>:signedIn?<button className="btn btn--primary" disabled={busy} onClick={buy}>{busy?"Opening checkout…":(offer.paypalMode==="live"?"Pay with PayPal · $":offer.paypal?"PayPal Sandbox · $":"Unlock gift · $")+offer.price}</button>:
      <><a className="btn btn--primary" href="/api/auth/google/start?return=%2Fmusic-gift%2F%23signed-in" target="_blank" rel="noopener noreferrer nofollow">Sign in to buy · ${offer.price}</a><small>Return to this tab after signing in.</small></>}
      {error&&<p role="alert">{error}</p>}</div>
  </section>;
}

function ForwardGift({link,until}:{link:string;until:string}){
  const [notice,setNotice]=useState("");
  const [manual,setManual]=useState(false);
  async function copy(){
    try{await navigator.clipboard.writeText(link);setNotice("Gift link copied.");}
    catch{setManual(true);setNotice("Select the link to copy it.");}
  }
  async function share(){
    if(!navigator.share){setManual(true);return;}
    try{await navigator.share({title:"A song for you",url:link});}
    catch(e){if(!(e instanceof Error && e.name==="AbortError"))setManual(true);}
  }
  return <div className="mg-forward">
    <button className="btn btn--primary" type="button" onClick={share}>Share gift</button>
    <button className="mg-link" type="button" onClick={copy}>Copy gift link</button>
    {notice&&<span role="status">{notice}</span>}
    {manual&&<div>
      <small>Anyone with the link can listen until {until}.</small>
      <input aria-label="Gift link" readOnly value={link} onFocus={e=>e.target.select()}/>
      <a className="mg-link" target="_blank" rel="noreferrer" href={"https://wa.me/?text="+encodeURIComponent("A song for you "+link)}>WhatsApp</a>
      <a className="mg-link" href={"mailto:?subject=A%20song%20for%20you&body="+encodeURIComponent(link)}>Email</a>
      <button className="mg-link" type="button" onClick={()=>setManual(false)}>Close</button>
    </div>}
  </div>;
}

function LinkPanel({link,until,id,onRevoke,short}:{link:string;until:string;id:string;onRevoke:()=>void;short:boolean}){
  const [notice,setNotice]=useState("");
  async function revoke(){
    if(!confirm("Turn off this link and its QR code permanently? Copies already saved will still work."))return;
    try{
      if(!(await call("revoke",id)).ok)throw Error();
      onRevoke();setNotice("Link and QR code turned off.");
    }catch{setNotice("We couldn’t turn off the link. Please try again.");}
  }

  return <section className="mg-offer">
    <div>
      <h2>{link?"Your gift is ready":"Link sharing is off"}</h2>
      <p>{link?"Anyone with this link can open the gift until "+until+".":""} {short?"":"Download your keepsake by "+until+"."}</p>
              {link&&<input aria-label="Gift link" readOnly value={link} onFocus={e=>e.target.select()}/>}
              {notice&&<p role="status">{notice}</p>}
            </div>
            {link&&<div>
              <button className="btn btn--primary" onClick={async()=>{try{await navigator.clipboard.writeText(link);setNotice("Gift link copied.");}catch{setNotice("Select and copy the link above.");}}}>Copy gift link</button>
              {typeof navigator.share==="function"&&<button className="mg-link" onClick={()=>void navigator.share({title:"A song for you",url:link}).catch(e=>{if(e.name!=="AbortError")setNotice("Try Copy gift link instead.");})}>Share gift</button>}
              <a className="mg-link" rel="noreferrer" target="_blank" href={"https://wa.me/?text="+encodeURIComponent("A song for you "+link)}>WhatsApp</a>
              <a className="mg-link" href={"mailto:?subject=A%20song%20for%20you&body="+encodeURIComponent(link)}>Email</a>
              <button className="mg-link" onClick={revoke}>Turn off link</button>
            </div>}

    {link&&<div className="mg-qr"><QRCodeSVG value={link} size={148} marginSize={4} level="M" title="Scan to open your song"/></div>}
  </section>;
}

async function packageLetter(letter:Letter,source:string){
  const form=new FormData();
  for(const key of ["to","from","note"] as const)form.set(key,letter[key]);
  form.set("source",source);
  if(letter.clips)form.set("clips",JSON.stringify(letter.clips));
  if(letter.photoLines)form.set("photoLines",JSON.stringify(letter.photoLines));
  if(letter.invite)form.set("invite","1");
  if(letter.sung){form.set("sung","1");form.set("times",JSON.stringify(letter.times));}
  if(letter.verse)form.set("verse","1");
  form.set("lyrics",(letter.dedication??letter.lines).join("\n"));
  if(source==="upload")form.set("song",await (await fetch(letter.song)).blob(),"song.mp3");
  for(const photo of letter.photos)form.append("photo",await (await fetch(photo)).blob(),"photo.jpg");
  return form;
}

export function ShareCard({letter,source,css,js,local}:{local?:boolean;letter:Letter;source:string;css:string;js:string}){
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const [invite,setInvite]=useState(false);
  const [shared,setShared]=useState<{token:string;expires:number}>();
  const id=useRef("");
  async function send(){
    if(busy)return;
    setBusy(true);setError("");
    try{
      id.current ||= crypto.randomUUID().replaceAll("-","");
      const response=await call("share",id.current,await packageLetter({...letter,invite},source));
      const body=await response.json();
      if(!response.ok||!body.token){
        setError(response.status===429?"Too many active links. Wait for an earlier gift to expire.":
          response.status===413?"Remove a photo or use a smaller MP3 and try again.":
          "Your gift wasn’t shared. Check the song and try again.");
        return;
      }
      setShared(body);
    }catch{setError("No link received. Your preview is here. Try again.");}
    finally{setBusy(false);}
  }
  const link=shared?location.origin+"/music-gift/#open="+shared.token:undefined;
  const until=shared?(local?"the studio closes (on this Mac only), or up to 24 hours":expiry(shared.expires)):"";
  return <>
    {shared&&link?<LinkPanel link={link} until={until} id={id.current} short onRevoke={()=>{id.current="";setShared(undefined);setError("Link and QR code turned off.");}}/>:
      <section className="mg-offer">
        <div><h2>Send it to {letter.to}</h2>
          <p>{local?"Local preview only. This link works on this Mac while the studio is running. Choose Download gift to send the full offline card.":"Create a link to upload this song, verse, note and any photos. Anyone with the link can open and forward the gift for 24 hours."}</p>
          <small>No sign-in needed. Keep this browser to manage your link in My gifts.</small>
          <label className="mg-invite"><input type="checkbox" checked={invite} disabled={busy} onChange={e=>setInvite(e.target.checked)}/>Invite one voice reply</label>
          {invite&&<small>Anyone with the link can leave the first reply. Only you can play it in My gifts until the link expires.</small>}
          {error&&<p role="status">{error}</p>}
        </div>
        <button type="button" className="btn btn--primary" disabled={busy} onClick={send}>{busy?"Creating link…":"Create gift link"}</button>
      </section>}
    <Exports letter={letter} link={link} until={until} css={css} js={js} hideDownloads={/^[a-f0-9]{24}$/.test(source)}/>
  </>;
}

function expiry(value:number){
  return new Date(value).toLocaleString("en-US",{dateStyle:"medium",timeStyle:"short"});
}

export function Exports({letter,link,until,css,js,hideDownloads}:{hideDownloads?:boolean;letter:Letter;link?:string;until?:string;css:string;js:string}){
  const {to,from,note,photos,cover}=letter;
  return <>
    <div className="mg-actions">
      {!hideDownloads&&<><a className="btn btn--secondary" href={letter.song} download="Voicetosong.mp3">Save MP3</a>
      <button className="btn btn--secondary" onClick={()=>saveGift(letter,css,js)}>Download gift</button></>}
      {link&&<button className="btn btn--secondary" onClick={()=>window.print()}>Print card</button>}
    </div>
    {link&&<div className="mg-print"><img src={photos[0]||cover} alt="" /><h2>For {to}</h2><p>{note}</p><p>With love, {from}</p>
      <QRCodeSVG value={link} size={184} marginSize={4} level="M"/>
      <small>Scan to open your song by {until}.<br/>Made with <a href="https://voicetosong.org/">voicetosong.org</a></small>
    </div>}
  </>;
}

function VoiceReply({id,recipient}:{id:string;recipient:boolean}){
  const [url,setUrl]=useState("");
  const [busy,setBusy]=useState(false);
  const [notice,setNotice]=useState("");
  const [done,setDone]=useState(false);
  async function handle(action:"reply"|"reply-audio"|"delete-reply"){
    if(busy)return;
    setBusy(true);setNotice("");
    try{
      const audio=action==="reply"?await (await fetch(url)).blob():undefined;
      const res=await call(action,id,audio);
      if(action==="reply-audio"&&res.status===404){setNotice("No reply yet. Check again before your link expires.");return;}
      if(res.status===409){setDone(true);setNotice("This gift already has a reply.");return;}
      if(!res.ok)throw Error();
      if(action==="reply-audio")setUrl(await dataURL(await res.blob()));
      else{setUrl("");setDone(true);setNotice(recipient?"Voice reply sent.":"Reply deleted. Replies are now closed.");}
    }catch{setNotice("Couldn’t reach this gift. Check the link and try again.");}
    finally{setBusy(false);}
  }
  return <section className="mg-reply">
    <h2>{recipient?"Send a voice reply":"Your voice inbox"}</h2>
    {!done&&recipient&&<><p>Only the gift’s creator can play your reply here. It expires with the link. Record your own voice and review it before sending.</p>
      {!url&&<VoiceNote track="" onReady={setUrl} onBusy={v=>{setBusy(v);if(v)document.querySelector<HTMLAudioElement>(".letter audio")?.pause();}}/>}</>}
    {!done&&!recipient&&!url&&<button type="button" className="mg-link" disabled={busy} onClick={()=>handle("reply-audio")}>Check for a voice reply</button>}
    {url&&<><audio controls src={url}/><div className="mg-guide">{recipient?<><button type="button" className="btn btn--primary" disabled={busy} onClick={()=>handle("reply")}>Send my reply</button>
      <button type="button" className="mg-link" disabled={busy} onClick={()=>setUrl("")}>Discard</button></>:
      <button type="button" className="mg-link" disabled={busy} onClick={()=>{if(confirm("Delete this reply and close replies?"))void handle("delete-reply");}}>Delete reply</button>}</div></>}
    {notice&&<p role="status">{notice}</p>}
  </section>;
}

function PaidTakes({id,letter,other,player,reload}:{id:string;letter:Letter;other:string;player:React.RefObject<HTMLDivElement|null>;reload:()=>void}){
  const [busy,setBusy]=useState(false);
  const [notice,setNotice]=useState("");
  const [marks,setMarks]=useState<number[]>([]);
  const selected=letter.selected??0;
  async function save(switching:boolean,ending?:string){
    setBusy(true);setNotice("");
    try{
      const body=new FormData();
      body.set("selected",String(switching?1-selected:selected));
      if(ending)body.set("ending",await (await fetch(ending)).blob(),"ending.mp3");
      if(!switching&&marks.length===letter.lines.length)body.set("times",JSON.stringify(marks));
      if(!(await call("choose",id,body)).ok)throw Error();
      setMarks([]);setNotice("Gift updated. Your link and QR code stay the same.");reload();
    }catch{setNotice("We couldn’t save that change. Reopen My gifts to check your song.");}
    finally{setBusy(false);}
  }
  return <section className="mg-offer">
    <div><h2>Pick the song they’ll hear</h2>
      <p>Take {selected+1} is on your gift page. Listen to the other performance below.</p>
      <audio controls src={other} preload="metadata" aria-label="Other performance" style={{maxWidth:"100%"}}/>
      <div className="mg-guide">
        <button className="btn btn--secondary" disabled={busy} onClick={()=>void save(true)}>Use take {2-selected}</button>
        <a className="mg-link" href={other} download={"Voicetosong-take-"+(2-selected)+".mp3"}>Download take {2-selected}</a>
      </div>
      <details><summary>Sync lyrics or add a spoken ending</summary>
        <small>Play the selected song above and mark each line as it starts.</small>
        {marks.length<letter.lines.length?<button className="mg-link" disabled={busy} onClick={()=>{
          const t=player.current?.querySelector("audio")?.currentTime??0;
          if(t>(marks.at(-1)??-1))setMarks([...marks,t]);
        }}>Mark · {letter.lines[marks.length]}</button>:<button className="mg-link" disabled={busy} onClick={()=>void save(false)}>Save timing</button>}
        {!!marks.length&&<button className="mg-link" disabled={busy} onClick={()=>setMarks([])}>Reset marks</button>}
        <small>Recording adds your voice to this take when you stop. Anyone with your link will hear it.</small>
        <VoiceNote key={letter.song.slice(-30)} ending track={letter.song} onBusy={setBusy} onReady={url=>void save(false,url)}/>
      </details>
      {notice&&<p role="status">{notice}</p>}
    </div>
  </section>;
}

export function Delivery({id,recipient,css,js,cover}:Assets & {id:string;recipient:boolean}){
  const [letter,setLetter]=useState<Letter>();
  const [link,setLink]=useState("");
  const [until,setUntil]=useState("");
  const [message,setMessage]=useState(recipient?"Opening your gift…":"Checking your payment…");
  const [retry,setRetry]=useState(false);
  const [login,setLogin]=useState(false);
  const [returnPath,setReturnPath]=useState("/music-gift/?order="+id);
  const [shared,setShared]=useState(false);
  const [alternate,setAlternate]=useState("");
  const [revision,setRevision]=useState(0);
  const player=useRef<HTMLDivElement>(null);
  const paypalApproval=useRef<Promise<Response> | null>(null);
  useEffect(()=>{
    let active=true,timer:number,attempts=0;
    async function load(){
      try{
        let token=recipient?id:"";
        if(!recipient){
          const params=new URLSearchParams(location.search);
          const paypalToken=params.get("token");
          if(params.get("paypal")==="return" && paypalToken && /^[A-Z0-9]{10,32}$/.test(paypalToken)){
            paypalApproval.current ??= fetch("/api/gifts/paypal-capture",{method:"POST",headers:{"X-Gift-Id":id,"X-PayPal-Order":paypalToken},signal:AbortSignal.timeout(60000)});
            let capture:Response;
            try{capture=await paypalApproval.current;}catch{
              if(active)setMessage("PayPal confirmation was interrupted. Check with support before paying again.");
              return;
            }
            if(!active)return;
            if(capture.status===401){setReturnPath("/music-gift/?order="+id+"&paypal=return&token="+paypalToken);setLogin(true);setMessage("Sign in with the account that bought this gift.");return;}
            if(!capture.ok){setMessage("PayPal has not confirmed the payment. Check with support before paying again.");return;}
            history.replaceState(null,"","/music-gift/?order="+id);
          }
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
          if(status.state==="shared"){token=status.token;setShared(true);}
          else if(status.state==="refunded"){setMessage("This gift payment was refunded or reversed. Its download and gift link are no longer available.");return;}
          else if(status.state!=="paid")throw Error();
        }
        const response=await call(token?"open":"download",token||id);
        if(!response.ok)throw Error();
        const data=await response.formData();
        const song=await dataURL(data.get("song") as Blob);
        const second=data.get("alternate");
        const other=second instanceof Blob?await dataURL(second):"";
        const photos=await Promise.all(data.getAll("photo").map(p=>dataURL(p as Blob)));
        if(!active)return;
        setAlternate(other);setRetry(false);
        setLetter({...JSON.parse(String(data.get("details"))),cover,photos,song});
        if(!recipient&&(token||data.get("token")))setLink(location.origin+"/music-gift/#open="+(token||data.get("token")));
        setUntil(expiry(Number(data.get("expires"))));
      }catch{
        if(active){setRetry(false);setMessage(recipient?"We couldn’t open this gift. The link may have expired or been turned off.":"We couldn’t retrieve this gift. Check your account or contact support before purchasing again.");}
      }
    }
    void load();
    return ()=>{active=false;clearTimeout(timer);};
  },[id,recipient,cover,revision]);
  useEffect(()=>{
    if(!letter||!player.current)return;
    const close=openLetter(player.current,letter);
    if(recipient){
      const audio=player.current.querySelector("audio");
      audio?.addEventListener("playing",()=>reportEvent("gift_play_started"),{once:true});
      audio?.addEventListener("ended",()=>reportEvent("gift_play_ended"),{once:true});
    }
    return close;
  },[letter,recipient]);
  return <main id="main" className="hero-band mg mg-preview" data-clarity-mask="true">
    <div className="shell">
      {!letter?<div className="mg-help"><h1>{recipient?"Your music gift":"Your order"}</h1><p role="status">{message}</p>
        {login&&<a className="btn btn--primary" rel="nofollow" href={"/api/auth/google/start?return="+encodeURIComponent(returnPath)}>Sign in</a>}
        {retry&&<button className="btn btn--secondary" onClick={()=>{setRetry(false);void checkout(id).catch(()=>setMessage("Check your order before trying again."));}}>Resume unpaid checkout</button>}
        <p><a href="/contact/">Get help</a></p>
      </div>:<>
        {recipient&&<ForwardGift link={location.origin+"/music-gift/#open="+id} until={until}/>}
        <div ref={player}/>
        {letter.invite&&(recipient||link)&&<VoiceReply id={id} recipient={recipient}/>}
        {!recipient&&<>
          {alternate&&<PaidTakes id={id} letter={letter} other={alternate} player={player} reload={()=>setRevision(n=>n+1)}/>}
          <LinkPanel id={id} link={link} until={until} short={shared} onRevoke={()=>setLink("")}/>
          <Exports letter={letter} link={link} until={until} css={css} js={js} hideDownloads={shared}/>
        </>}
      </>}
    </div>
  </main>;
}

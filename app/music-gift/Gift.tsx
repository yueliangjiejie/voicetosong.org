"use client";

import { useEffect, useRef, useState } from "react";
import { Buy, Delivery, Exports, songUrl, type Offer } from "./Delivery";
import { tracks } from "./tracks.mjs";
import { openLetter } from "./letter";
import { dataURL, photo, type Letter } from "./files";
import "./letter.css";

function message({to,from,note}: typeof tracks[number]) { return {to,from,note}; }

export default function Gift({css,js,cover}:{css:string;js:string;cover:string}) {
  const [index,setIndex]=useState(0);
  const track=tracks[index];
  const [details,setDetails]=useState(message(tracks[0]));
  const [edited,setEdited]=useState(false);
  const [photos,setPhotos]=useState<string[]>([]);
  const [own,setOwn]=useState("");
  const [lyrics,setLyrics]=useState("");
  const [letter,setLetter]=useState<Letter>();
  const [busy,setBusy]=useState("Loading…");
  const [error,setError]=useState("");
  const [playing,setPlaying]=useState(false);
  const [elapsed,setElapsed]=useState(0);
  const audio=useRef<HTMLAudioElement>(null);
  const player=useRef<HTMLDivElement>(null);
  const [offer,setOffer]=useState<Offer>();
  const [destination,setDestination]=useState<{id:string;recipient:boolean}>();
  const [signedIn,setSignedIn]=useState(false);
  const [job,setJob]=useState("");
  const custom=!!(own||job);
  const {to,from,note}=details;
  const ready=!!(to.trim() && from.trim() && note.trim());
  useEffect(()=>{
    const recipient=location.hash.match(/^#open=([a-f0-9]{48})$/);
    const order=new URLSearchParams(location.search).get("order");
    if(recipient || (order&&/^[a-f0-9]{32}$/.test(order))){
      setDestination({id:recipient?.[1]||order!,recipient:!!recipient});
      return;
    }
    if(location.hash==="#signed-in"){setSignedIn(true);return;}
    const song=location.hash.match(/^#song=([a-f0-9]{24})$/);
    if(song){
      setJob(song[1]);setDetails({to:"",from:"",note:""});setEdited(true);
    }
    void fetch("/api/gifts/offer?mine").then(async r=>{
      if(!r.ok)throw Error();
      setOffer(await r.json());
    }).catch(()=>setError("We couldn’t check gift availability. Refresh before checkout.")).finally(()=>setBusy(""));
    if(location.hash==="#mother"){setIndex(1);setDetails(message(tracks[1]));}
  },[]);
  useEffect(()=>{
    if(letter && player.current) return openLetter(player.current,letter,offer?.enabled||!!job);
  },[letter,offer,job]);
  function stop(){
    audio.current?.pause();
    setPlaying(false);setElapsed(0);setError("");
  }
  function select(i:number){
    stop();setOwn("");setJob("");setIndex(i);
    if(!edited)setDetails(message(tracks[i]));
    history.replaceState(null,"",i?"#mother":"#child");
  }
  async function listen(){
    const a=audio.current!;
    if(!a.paused){a.pause();return;}
    setError("");
    try{
      if(!elapsed || a.ended || a.currentTime>=14.9) a.currentTime=0;
      await a.play();
    }catch{setError("We couldn’t play that song. Try again or choose another track.");}
  }
  async function addPhotos(files:File[]){
    setError("");
    if(photos.length+files.length>6){setError("You can include up to 6 photos.");return;}
    setBusy("Adding photos…");
    try{
      const next=[...photos];
      for(const file of files)next.push(await photo(file));
      setPhotos(next);
    }catch{setError("Choose JPG, PNG or WebP photos up to 10 MB each.");}
    finally{setBusy("");}
  }
  async function chooseSong(file:File){
    stop();setBusy("Checking your song…");
    try{
      if(!file.size || file.size>10*1024**2 || !/\.mp3$/i.test(file.name))throw Error();
      const song=await dataURL(new Blob([file],{type:"audio/mpeg"}));
      const probe=new Audio();
      await new Promise<void>((ok,fail)=>{
        probe.onloadedmetadata=()=>Number.isFinite(probe.duration)&&probe.duration>0?ok():fail();
        probe.onerror=fail;
        probe.src=song;
      });
      setJob("");history.replaceState(null,"","/music-gift/");setOwn(song);setLyrics("");
      if(!edited)setDetails({to:"",from:"",note:""});
    }catch{setError("Choose a playable MP3 file up to 10 MB.");}
    finally{setBusy("");}
  }
  async function preview(){
    if(!ready||busy)return;
    stop();setBusy("Putting your gift together…");
    try{
      if(job && !Number.isFinite(audio.current?.duration))throw Error();
      let song=job?songUrl(job):own;
      if(!song){
        const response=await fetch(offer?.enabled?track.clip:track.file);
        if(!response.ok||!response.headers.get("content-type")?.startsWith("audio/"))throw Error();
        song=await dataURL(await response.blob());
      }
      const lines=custom?lyrics.split("\n").map(s=>s.trim()).filter(Boolean):track.lines;
      const duration=audio.current?.duration;
      if(custom && lines.length && !Number.isFinite(duration))throw Error();
      const times=custom?lines.map((_,i)=>duration!*i/lines.length):track.times;
      setLetter({...details,song,cover,photos,lines,times,builtIn:!custom});
      requestAnimationFrame(()=>window.scrollTo({top:0,behavior:"instant"}));
    }catch{setError("We couldn’t load the song. Your note is still here. Please try again.");}
    finally{setBusy("");}
  }
  if(destination)return <Delivery {...destination} css={css} js={js} cover={cover}/>;
  if(signedIn)return <main className="hero-band mg"><div className="shell mg-help"><h1>Return to your gift</h1><p>Switch back to the tab with your preview to finish checkout.</p><a href="/music-gift/">View my gifts</a></div></main>;
  if(letter)return <main id="main" className="hero-band mg mg-preview" data-clarity-mask="true">
    <div className="shell">
      <div className="mg-actions">
        <button type="button" className="btn btn--secondary" onClick={()=>setLetter(undefined)}>← Edit gift</button>
        {offer?.enabled&&<span>Free preview · Up to 15 seconds</span>}
      </div>
      {offer?.enabled?<Buy offer={offer} letter={letter} source={job||(own?"upload":track.file)}/>:
        offer?.offline && !job?<><Exports letter={letter} css={css} js={js}/><p className="mg-help">Send the downloaded HTML file to your recipient. The printed QR code contains your note only.</p></>:
        <p className="mg-help">Gift checkout is unavailable. <a href="/#take">Return to your song to share it for free.</a></p>}
      <div ref={player} />
    </div>
  </main>;
  return <main id="main" className="hero-band mg" data-clarity-mask="true">
    <div className="shell mg-layout">
      <section className="mg-intro">
        <p className="mg-kicker">Music Gift</p>
        <h1 className="hero-title">Give them a song.</h1>
        <p className="mg-copy">Add photos and a personal note to your song. See how it feels to open it before you send it.</p>
        {!!offer?.orders.length&&<details className="mg-orders"><summary>My gifts ({offer.orders.length})</summary>
          {offer.orders.map(order=><a key={order.id} href={"/music-gift/?order="+order.id}>For {order.recipient} · {new Date(order.created).toLocaleDateString("en-US")} · {order.state==="paid"?"Open gift":"Check payment"}</a>)}
        </details>}
        <div className="mg-sleeve">
          <div className={"mg-vinyl"+(playing?" mg-spin":"")}/>
          <figure><img src={photos[0]||"/music-gift/cover.svg"} alt={photos.length?"Selected cover":"A mother and child under a yellow umbrella"} />
            <figcaption>For {to.trim()||"someone special"}<span aria-hidden="true">♡</span></figcaption>
          </figure>
        </div>
      </section>
      <form onSubmit={e=>{e.preventDefault();void preview();}}>
        <fieldset disabled={!!busy}>
          <legend>Choose a song</legend>
          <div className="mg-options">{tracks.map((t,i)=><button key={t.title} type="button" aria-pressed={!custom && index===i} onClick={()=>select(i)}>
            <strong>{t.title}</strong><span>{t.label}</span></button>)}</div>
          <audio ref={audio} src={job?songUrl(job):own||track.clip} onError={()=>{if(job)setError("Your song couldn’t load. Open it in the browser where you made it, or choose another song.");}} preload="metadata" onPlay={()=>setPlaying(true)} onPause={()=>setPlaying(false)}
            onTimeUpdate={e=>{const a=e.currentTarget;if(a.currentTime>=15)a.pause();setElapsed(Math.max(0,Math.min(a.currentTime,15)));}}/>
          <div className="mg-listen">
            <button type="button" aria-label={playing?"Pause preview":"Play preview"} onClick={listen}>{playing?"Ⅱ":"▶"}</button>
            <div><strong>{job?"Your Voicetosong track":own?"Your MP3":"15 sec preview"}</strong><progress max={15} value={elapsed} aria-label="Preview progress"/></div>
            <label className="mg-file">{custom?"Change MP3":"Use my MP3"}<input type="file" accept=".mp3,audio/mpeg" onChange={e=>{
              const file=e.target.files?.[0];e.target.value="";if(file)void chooseSong(file);
            }}/></label>
          </div>
          {custom?<label>Lyrics (optional)<textarea rows={3} maxLength={1200} value={lyrics} placeholder="One line per row. Lines appear at even intervals." onChange={e=>setLyrics(e.target.value)}/></label>
            :<small>AI vocals are prerecorded. Your note appears on the card.</small>}
          <div className="mg-row"><h2>Make it personal</h2>
            <button className="mg-link" type="button" onClick={()=>{setDetails(edited?message(track):{to:"",from:"",note:""});setEdited(!edited);}}>{edited?"Use example":"Clear example"}</button>
          </div>
          <div className="mg-options">{(["to","from"] as const).map((key,i)=><label key={key}>{i?"From":"To"}
            <input required maxLength={32} value={details[key]} placeholder={i?"Your name":"Their name"} onChange={e=>{setEdited(true);setDetails({...details,[key]:e.target.value});}}/></label>)}</div>
          <label>Your message<textarea rows={3} required maxLength={240} value={note} placeholder="What’s a moment you’ll always remember?" onChange={e=>{setEdited(true);setDetails({...details,note:e.target.value});}}/></label>
          <div className="mg-row"><label className="mg-file mg-add">+ Add photos<input type="file" multiple accept="image/jpeg,image/png,image/webp" disabled={photos.length>=6} onChange={e=>{
            const files=Array.from(e.target.files||[]);e.target.value="";if(files.length)void addPhotos(files);
          }}/></label><small>{photos.length} of 6 · Optional</small></div>
          {photos.length>0&&<div className="mg-photos">{photos.map((url,i)=><button key={i} type="button" aria-label={"Remove photo "+(i+1)} onClick={()=>setPhotos(photos.filter((_,n)=>i!==n))}><img src={url} alt=""/>×</button>)}</div>}
          <small>Only use audio and photos you have permission to share. Your files stay on this device until checkout.</small>
          {error&&<p role="alert">{error}</p>}
          <button className="btn btn--primary btn--big" disabled={!ready}>{busy||"Preview my gift"}</button>
          <small className="mg-free">{offer?.enabled?'Free preview · $'+offer.price+' per gift · No subscription' :job?"Preview only. Gift checkout isn’t available yet.":"Free to preview. No sign-up required."}</small>
        </fieldset>
      </form>
    </div>
  </main>;
}

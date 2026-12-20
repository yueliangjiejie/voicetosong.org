"use client";

import { useEffect, useRef, useState } from "react";
import { Buy, Delivery, Exports, ShareCard, songUrl, type Offer } from "./Delivery";
import { tracks } from "./tracks.mjs";
import { openLetter } from "./letter";
import { dataURL, photo, type Letter } from "./files";
import { draftSong, occasions, shortSong, songProblem } from "./story.mjs";
import { emptyStory, StoryPrompts } from "./StoryPrompts";
import { Lyricist } from "./Lyricist";
import { Singer, type Take } from "./Singer";
import DemoVideo from "@/components/native/DemoVideo";
import VoiceNote from "./VoiceNote";
import "./letter.css";

const people=["Mom","Dad","My child","My partner","A friend","Someone else"];
const prompts=[
  "You always tilted the yellow umbrella over me on our walk home.",
  "You ran beside my bike long after I could balance.",
  "We folded paper stars and hid them in your books.",
  "We danced in the kitchen while the toast burned.",
  "Our five-minute calls always lasted an hour.",
  "We took the long way home to watch the sun go down.",
];
const saveKey="vts.pending-gift";
type Saved={expires:number;id:string;version:number;lyrics:string;index:number;to:string;from:string;note:string;memory:string;nickname:string;occasion:string;person:number;we:boolean;story:typeof emptyStory;guided:boolean;alternate:boolean;draft:string};
function readSaved():Saved|undefined{
  try{
    const data=JSON.parse(localStorage.getItem(saveKey)||"null");
    if(data?.expires>Date.now()&&/^[a-f0-9]{32}$/.test(data.id)&&data.index>=2&&data.index<tracks.length)return data;
    localStorage.removeItem(saveKey);
  }catch{}
}
const stages=["Who","Story","Music","Keepsake"];

export default function Gift({css,js,cover,birthday}:{css:string;js:string;cover:string;birthday?:"mom"|"anyone"}) {
  const [saved,setSaved]=useState<Saved>();
  const [resume,setResume]=useState<Saved>();
  const [remember,setRemember]=useState(false);
  useEffect(()=>setSaved(readSaved()),[]);
  const [step,setStep]=useState(0);
  const [person,setPerson]=useState(birthday==="anyone"?4:0);
  const [to,setTo]=useState(birthday==="mom"?"Mom":"");
  const [nickname,setNickname]=useState("");
  const [we,setWe]=useState(false);
  const [from,setFrom]=useState("");
  const [memory,setMemory]=useState("");
  const [note,setNote]=useState("");
  const [index,setIndex]=useState(2);
  const [occasion,setOccasion]=useState(birthday?"Birthday":occasions[0]);
  const forBirthday=occasion==="Birthday";
  const forMom=forBirthday&&person===0;
  const heading=forMom?"A birthday song for Mom":forBirthday?"Your personalized birthday song":"Give a memory a melody.";
  const intro=forMom?"Remember a birthday she made special for you? Turn that moment into a song from you or the whole family. Preview it before you buy.":forBirthday?"Start with their nickname and a joke only you two get. Add a birthday wish, pick a sound and preview the gift before you buy.":null;
  const [story,setStory]=useState(emptyStory);
  const [guided,setGuided]=useState(true);
  const [alternate,setAlternate]=useState(false);
  const [preferAI,setPreferAI]=useState(true);
  const [take,setTake]=useState<Take>();
  const [previous,setPrevious]=useState<Take>();
  const [timing,setTiming]=useState<{take:Take;times:number[]}>();
  const [singing,setSinging]=useState(false);
  const [ending,setEnding]=useState<{take:Take;url:string}>();
  const [editedDraft,setEditedDraft]=useState("");
  const [mood,setMood]=useState(0);
  const [sequence,setSequence]=useState<{words:string;starts:number[]}>();
  const [photos,setPhotos]=useState<string[]>([]);
  const [own,setOwn]=useState("");
  const [recorded,setRecorded]=useState("");
  const [edits,setEdits]=useState<string|null>(null);
  const [letter,setLetter]=useState<Letter>();
  const [busy,setBusy]=useState("");
  const [recording,setRecording]=useState(false);
  const [error,setError]=useState("");
  const [playing,setPlaying]=useState(false);
  const [elapsed,setElapsed]=useState(0);
  const audio=useRef<HTMLAudioElement>(null);
  const player=useRef<HTMLDivElement>(null);
  const [offer,setOffer]=useState<Offer>();
  const [offerFailed,setOfferFailed]=useState(false);
  const offerRequest=useRef(0);
  const [destination,setDestination]=useState<{id:string;recipient:boolean}>();
  const [signedIn,setSignedIn]=useState(false);
  const [job,setJob]=useState("");
  const track=tracks[index];

  const background=index>=2&&!own&&!job;
  const recipient=to.trim()||"someone special";
  const draft=draftSong({to:recipient,nickname,we,memory,note,occasion,idea:guided?story.idea:"",
    events:guided?story.active.map(i=>story.answers[i]):[]},alternate);
  const lyrics=edits??draft;
  const style="mood" in track?track.mood:"warm";
  const ai=!!offer?.singing && preferAI && background;
  const accepted=ai&&take?.lyrics===lyrics&&take.style===style?take:undefined;
  const finalTake=ending&&ending.take===accepted?ending.url:accepted?.url;
  const songLines=lyrics.split("\n").map(s=>s.trim()).filter(Boolean);
  const marks=timing&&timing.take===accepted?timing.times:[];
  const other=previous&&accepted&&previous.style===style&&previous.lyrics===lyrics?previous:undefined;
  function discard(id:string){
    try{if(readSaved()?.id===id)localStorage.removeItem(saveKey);}catch{setError("This browser blocked draft deletion.");}
    setSaved(undefined);setResume(undefined);setRemember(false);
  }
  function restore(){
    const s=readSaved();
    if(!s){setSaved(undefined);setError("This saved draft expired.");return;}
    setRemember(true);setResume(s);setTake(undefined);setPrevious(undefined);setPhotos([]);setSequence(undefined);setTo(s.to);setFrom(s.from);setNote(s.note);setMemory(s.memory);
    setNickname(s.nickname);setWe(s.we);setOccasion(s.occasion);setPerson(s.person);
    setStory(s.story);setGuided(s.guided);setAlternate(s.alternate);setEdits(s.lyrics);setEditedDraft(s.draft);
    setPreferAI(true);select(s.index);go(3);
  }
  function persist(id:string,version:number){
    if(!remember)return;
    const data={expires:Date.now()+12*3600000,id,version,lyrics,index,to,from,note,memory,nickname,occasion,person,we,story,guided,alternate,draft};
    try{localStorage.setItem(saveKey,JSON.stringify(data));setSaved(data);setResume(data);}
    catch{setRemember(false);setError("This browser couldn’t save the draft. Keep this tab open.");}
  }
  function chooseTake(t:Take){
    stop();setPrevious(accepted);setTake(t);
  }
  const personal=finalTake||recorded||own;
  const custom=!!(personal||job);
  const source=accepted?.receipt?"vocals":job||(personal?"upload":track.file);
  const photoWords=!custom&&index<2?track.lines:songLines;
  const wordKey=photoWords.join("\n");
  const photoLines=sequence?.words===wordKey&&sequence.starts.length===photos.length?sequence.starts:undefined;
  const stale=edits!==null&&editedDraft!==draft;
  const locked=singing||recording;
  const compact=ai&&edits===null&&!alternate&&songProblem(draft)?shortSong(draft,note):"";
  const editor=<>
    <label>{ai?"Lyrics to sing":!custom&&index<2?"Personal note":"Your verse"} for {recipient}<textarea required disabled={locked} rows={7} maxLength={1200} placeholder="One line per row" value={lyrics} onChange={e=>{stop();setEdits(e.target.value);setEditedDraft(draft);}}/></label>
    {note.trim()&&<small>{lyrics.includes(note.trim())?"Your exact message is in the lyrics.":"Your original message stays on the card."}
      {!lyrics.includes(note.trim())&&<button type="button" className="mg-link" disabled={locked} onClick={()=>{stop();setEdits(lyrics.trim()+"\n"+note.trim());setEditedDraft(draft);}}>Add it back to the song</button>}</small>}
    {ai&&step===2&&songProblem(lyrics)&&<small role="status">{songProblem(lyrics)}</small>}
    {compact&&<button type="button" className="mg-link" disabled={locked} onClick={()=>{stop();setEdits(compact);setEditedDraft(draft);}}>Try a shorter cut · Keep my message</button>}
    {stale&&<small role="status">Your answers changed. Your handwritten version is still here.</small>}
    <div className="mg-guide">
      {edits!==null?<button type="button" className="mg-link" disabled={locked} onClick={()=>{stop();setEdits(null);}}>Restore verse from my latest answers</button>:
        <button type="button" className="mg-link" disabled={locked} onClick={()=>{stop();setAlternate(!alternate);}}>{alternate?"Start with the memory":"Open with my refrain"}</button>}
      {stale&&<button type="button" className="mg-link" disabled={locked} onClick={()=>setEditedDraft(draft)}>Keep my edits</button>}
    </div>
  </>;

  useEffect(()=>{
    function route(){
      const recipient=location.hash.match(/^#open=([a-f0-9]{48})$/);
      const order=new URLSearchParams(location.search).get("order");
      if(recipient || (order&&/^[a-f0-9]{32}$/.test(order))){
        setDestination({id:recipient?.[1]||order!,recipient:!!recipient});
        return;
      }
      setDestination(undefined);
      setSignedIn(location.hash==="#signed-in");
      if(location.hash==="#signed-in")return;
      const song=location.hash.match(/^#song=([a-f0-9]{24})$/);
      if(song)setJob(song[1]);
      if(location.hash==="#child"){setPerson(2);setIndex(4);setMood(2);}
      if(location.hash==="#mother")setPerson(0);
      refreshOffer();
    }
    route();
    // Back from Waffo can restore the disabled checkout button from the browser cache.
    function restoreOrder(event:PageTransitionEvent){
      if(event.persisted && new URLSearchParams(location.search).has("order"))location.reload();
    }
    window.addEventListener("pageshow",restoreOrder);
    window.addEventListener("hashchange",route);
    return ()=>{
      window.removeEventListener("pageshow",restoreOrder);
      window.removeEventListener("hashchange",route);
    };
  },[]);
  function refreshOffer(){
    const request=++offerRequest.current;
    setOfferFailed(false);
    void fetch("/api/gifts/offer?mine",{cache:"no-store",signal:AbortSignal.timeout(12000)}).then(async r=>{
      if(!r.ok)throw Error();
      const data:Offer=await r.json();
      if(typeof data?.enabled!=="boolean" || (data.enabled && !(Number(data.price)>0)))throw Error();
      if(request===offerRequest.current)setOffer({...data,orders:data.orders??[]});
    }).catch(()=>{
      if(request!==offerRequest.current)return;
      setOffer(undefined);
      setOfferFailed(true);
    });
  }
  useEffect(()=>{
    if(letter && player.current)return openLetter(player.current,letter,!!offer?.enabled);
  },[letter,offer,destination]);
  function stop(){
    if(audio.current){audio.current.pause();audio.current.currentTime=0;}
    setPlaying(false);setElapsed(0);setError("");
  }
  function go(next:number){
    stop();setStep(next);
    requestAnimationFrame(()=>{document.getElementById("gift-question")?.focus({preventScroll:true});window.scrollTo({top:0,behavior:"instant"});});
  }
  function select(i:number){
    stop();setOwn("");setRecorded("");setJob("");setIndex(i);
    setMood(i===0?2:i===1?0:i-2);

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
      setSequence(undefined);setPhotos(next);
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
      setJob("");setOwn(song);setRecorded("");

    }catch{setError("Choose a playable MP3 file up to 10 MB.");}
    finally{setBusy("");}
  }

  async function preview(){
    if(busy||recording)return;
    if(accepted?.receipt&&!other?.receipt){setError("Prepare both previews first.");return;}
    if(ai&&!accepted){setError("Generate the current lyrics first.");return;}
    if(!lyrics.trim()){setError("Write a verse or restore the suggested one.");return;}
    stop();setBusy("Wrapping your song…");
    try{
      let song=job?songUrl(job):personal;
      if(!song){
        const response=await fetch(offer?.enabled?track.clip:track.file,{signal:AbortSignal.timeout(20000)});
        if(!response.ok||!response.headers.get("content-type")?.startsWith("audio/"))throw Error();
        song=await dataURL(await response.blob());
      }
      const words=songLines;
      const duration=custom?audio.current?.duration:track.seconds;
      if(!duration||!Number.isFinite(duration))throw Error();
      const builtIn=!custom&&index<2;
      setLetter({clips:accepted?.receipt&&other?.receipt?[accepted.receipt,other.receipt]:undefined,to:to.trim(),from:from.trim(),note:note.trim(),sung:!!accepted,song,cover,photos,photoLines,builtIn,verse:true,
        dedication:builtIn?words:undefined,lines:builtIn?track.lines:words,
        times:builtIn?track.times:accepted&&marks.length===words.length?marks:words.map((_,i)=>duration*i/words.length)});
      requestAnimationFrame(()=>window.scrollTo({top:0,behavior:"instant"}));
    }catch{setError("We couldn’t load the song. Try the preview again or choose another track. Your story is still here.");}
    finally{setBusy("");}
  }
  if(destination)return <Delivery key={destination.id} {...destination} css={css} js={js} cover={cover}/>;
  if(signedIn)return <main className="hero-band mg"><div className="shell mg-help"><h1>Return to your gift</h1><p>Switch back to the tab with your preview to finish checkout.</p><a href="/music-gift/">View my gifts</a></div></main>;
  if(letter)return <main id="main" className="mg mg-preview" data-clarity-mask="true">
    <div className="shell">
      <div className="mg-actions">
        <button type="button" className="mg-link" onClick={()=>{setLetter(undefined);refreshOffer();go(3);}}>← Edit gift</button>
        <span>{offer?.enabled?"Free preview · Up to 15 seconds":"Recipient preview · Open it as they will"}</span>
      </div>
      <div ref={player} />
      {offer?.enabled?<Buy offer={offer} letter={letter} source={source} restart={()=>{setLetter(undefined);setTake(undefined);setPrevious(undefined);go(3);}}/>:
        offer?.sharing?<ShareCard local={offer.local} letter={letter} source={source} css={css} js={js}/>:
        <><p className="mg-help" role="status">{offerFailed?<button type="button" className="mg-link" onClick={refreshOffer}>Retry gift pricing</button>:offer?"Online links are unavailable. Keep this page open or edit your gift.":"Checking sharing options…"}</p>
        {offer?.offline&&!job&&<Exports letter={letter} css={css} js={js}/>}</>}
    </div>
  </main>;
  return <main id="main" className="mg mg-create" data-clarity-mask="true">
    <div className="shell mg-layout">
      <section className="mg-intro">
        <p className="mg-kicker">{birthday ? "Music Gift" : "Personalized Music Gift"}</p>
        <h1>{step===0?heading:<>A song for <em>{recipient}.</em></>}</h1>
        <p className="mg-copy">{step===0?intro??"Turn a memory into lyrics. Add a voice, music and photos, then preview the gift.":step===1?"A small detail can bring a whole day back.":step===2?"Hear how your words feel with music.":"Ready for the finishing touches?"}</p>
        {step===0&&<p className="mg-copy mg-price" role="status">
          {offerFailed?<>Gift price unavailable. <button type="button" className="mg-link" onClick={refreshOffer}>Check again</button></>:
            !offer?"Checking gift price…":offer.enabled?<><strong>Preview free. Pay ${offer.price} once.</strong> Keep the full MP3 and share a 30-day gift link with a QR code.</>:
            offer.local?"Local studio · Download your gift to send it":offer.sharing?"Send a free gift link. It expires after 24 hours.":"Online gift links are unavailable."}
        </p>}
        {step===0&&<DemoVideo name="music-gift" title="A song for Mom" duration="0:34"/>}
        <div className="mg-sleeve">
          <div className={"mg-vinyl"+(playing?" mg-spin":"")}/>
          <figure><img src={photos[0]||cover} alt={photos.length?"Selected cover":"Illustrated gift cover"} />
            {step>0&&<figcaption>For {recipient}<span aria-hidden="true">♡</span></figcaption>}
          </figure>
        </div>
        {step>0&&note.trim()&&<blockquote className="mg-refrain">{note}</blockquote>}
        {!!offer?.orders.length&&<details className="mg-orders"><summary>My gifts ({offer.orders.length})</summary>
          {offer.orders.map(order=><a key={order.id} href={"/music-gift/?order="+order.id}>For {order.recipient} · {new Date(order.created).toLocaleDateString("en-US")} · {order.state==="pending"?"Check payment":"Open gift"}</a>)}
        </details>}
      </section>
      <form onSubmit={e=>{
        e.preventDefault();
        if(locked||busy)return;
        if(step===0&&(!to.trim()||!from.trim())){setError("Add both names.");return;}
        if(step===1&&(!memory.trim()||!note.trim())){setError("Add a memory and a short message.");return;}
        if(step>=2&&stale){setError("Choose whether to keep your edits or use the updated story.");return;}
        if(step===2&&!lyrics.trim()){setError("Add a verse first.");return;}
        if(step===3)void preview();else go(step+1);
      }}>
        <ol className="mg-progress">{stages.map((s,i)=><li key={s} aria-current={step===i?"step":undefined} className={i<=step?"filled":""}>{s}</li>)}</ol>
        <fieldset disabled={!!busy}>
          <legend id="gift-question" tabIndex={-1}>{["Who’s this song for?","What takes you back?","How should it sound?","Make it yours."][step]}</legend>
          {step===0&&<>
            {saved&&offer?.singing&&!job&&<div className="mg-singer">
              <strong>Unfinished song on this device</strong>
              <small>Restore the words and music settings. Photos and recordings weren’t saved.</small>
              <div className="mg-guide"><button type="button" className="btn btn--primary" onClick={restore}>Resume saved song</button>
                <button type="button" className="mg-link" onClick={()=>discard(saved.id)}>Delete draft</button></div>
            </div>}
            <div className="mg-options mg-people">{people.map((label,i)=><button key={label} type="button" aria-pressed={person===i} onClick={()=>{setPerson(i);if(!job&&!own&&!recorded)select(i===2?4:2);}}>{label}</button>)}</div>
            <div className="mg-options">{[to,from].map((value,i)=><label key={i}>{i?"From":"To"}
              <input required maxLength={32} autoComplete="off" value={value} placeholder={i?"Your name":"Name or nickname"} onChange={e=>(i?setFrom:setTo)(e.target.value)}/></label>)}</div>
            <strong>What’s the occasion?</strong>
            <div className="mg-tags">{occasions.map(o=><button type="button" key={o} aria-pressed={occasion===o} onClick={()=>setOccasion(o)}>{o}</button>)}</div>
            <label>What do you call them in the song? <span className="mg-opt">Optional</span>
              <input maxLength={24} autoComplete="off" value={nickname} placeholder={to.trim()||"Mama, Nana, Sunshine…"} onChange={e=>setNickname(e.target.value)}/></label>
            <strong>Who’s telling the story?</strong>
            <div className="mg-tags">{["Just me · I","Together · We"].map((s,i)=><button key={s} type="button" aria-pressed={we===!!i} onClick={()=>setWe(!!i)}>{s}</button>)}</div>
            {job&&<small>Your Voicetosong track is attached.</small>}
          </>}
          {step===1&&<>
            <div className="mg-options mg-modes">{["Guide me","Write freely"].map((title,i)=><button key={title} type="button" aria-pressed={guided===(i===0)} onClick={()=>setGuided(!i)}>{title}</button>)}</div>
            <label>One moment with {recipient}<textarea required maxLength={200} rows={3} value={memory} placeholder={forMom?"You stayed up late making that lopsided rocket cake for my eighth birthday.":forBirthday?"We always send the same terrible birthday pun at midnight.":prompts[person]} onChange={e=>setMemory(e.target.value)}/></label>
            {guided&&<StoryPrompts memory={memory} person={person} story={story} onChange={setStory}/>}
            <label>Which line do you want {recipient} to hear?<textarea required maxLength={240} rows={3} placeholder={forMom?"Today we’re lighting the candles for you, Mom.":forBirthday?"Here’s to another year of laughing together.":person===0?"Come a little closer, Mom. Today I’ll hold the umbrella.":"Something you’ve always meant to say…"} value={note} onChange={e=>setNote(e.target.value)}/></label>
            <small>This line stays in your draft as written. You can edit it before making music.</small>
          </>}
          {step===2&&<>
            {editor}
            {offer?.lyricist&&!songProblem(note)&&<Lyricist story={{name:nickname.trim()||recipient,memory,idea:guided?story.idea:"",
              events:guided?story.active.map(i=>story.answers[i]).filter(Boolean):[],we,occasion,note}}
              apply={text=>{stop();setEdits(text);setEditedDraft(draft);}}/>}
            {offer?.singing&&<div className="mg-options mg-modes">
              <button type="button" aria-pressed={ai} onClick={()=>{if(ai)return;setPreferAI(true);select(mood+2);}}>AI singing<span>Sing these lyrics</span></button>
              <button type="button" aria-pressed={!ai} onClick={()=>{setPreferAI(false);if(ai)select(mood+2);}}>My voice or MP3<span>Record or pick music</span></button>
            </div>}
            {!job&&location.hash.startsWith("#song=")&&<button type="button" className="mg-link" onClick={()=>{stop();setOwn("");setRecorded("");setJob(location.hash.slice(6));}}>Use my Voicetosong track</button>}
            {!ai&&<details open={occasion==="Birthday"||index<2}><summary>Birthday songs · Prerecorded vocals</summary>
            <div className="mg-options">{tracks.slice(0,2).map((t,i)=><button type="button" key={t.title} aria-pressed={!custom&&index===i} onClick={()=>select(i)}>{t.title}<span>{t.label}</span></button>)}</div>
            </details>}
            <strong>{ai?"Choose a sound for the singer":"Instrumentals · Sing your verse or add a message"}</strong>
            <div className="mg-options">{tracks.slice(2).map((t,i)=><button type="button" disabled={recording} key={t.title} aria-pressed={background&&index===i+2} onClick={()=>select(i+2)}><strong>{t.title}</strong><span>{t.label}</span></button>)}</div>
            {!ai&&<div className="mg-listen">
              <button type="button" disabled={recording} aria-label={playing?"Pause preview":"Play preview"} onClick={listen}>{playing?"Ⅱ":"▶"}</button>
              <div><strong>{job?"Your Voicetosong track":own?"Your MP3":recorded?"Your voice + music":track.title}</strong><progress max={15} value={elapsed} aria-label="Preview progress"/></div>
              <label className="mg-file">Use my MP3<input type="file" disabled={recording} accept=".mp3,audio/mpeg" onChange={e=>{
                const file=e.target.files?.[0];e.target.value="";if(file)void chooseSong(file);
              }}/></label>
            </div>}
            <small>{ai?"English or Mandarin · You’ll confirm your lyrics before we generate vocals.":background?"Add your own voice in the next step or let the instruments play.":custom?"Your verse appears on screen. The audio stays as recorded.":"Your story appears in a separate note. The song keeps its original lyrics."}</small>
          </>}
          <audio ref={audio} controls={!!accepted&&step===3} className="mg-song" src={job?songUrl(job):personal||track.clip} onError={()=>{if(job)setError("Your song couldn’t load. Use the browser where you made it, or choose another song.");}} preload={step>=2?"metadata":"none"} onPlay={()=>setPlaying(true)} onPause={()=>setPlaying(false)}
            onTimeUpdate={e=>{const a=e.currentTarget;if(!accepted&&a.currentTime>=15)a.pause();setElapsed(Math.max(0,Math.min(a.currentTime,15)));}}/>
          {step===3&&<>
            {!custom&&index<2&&<details><summary>Song lyrics · {track.title}</summary>{track.lines.map(line=><p key={line}>{line}</p>)}</details>}
            {ai?<details open={!accepted||stale}><summary>{accepted?"Edit lyrics · Changes need a new take":"Check your words"}</summary>{editor}</details>:editor}
            {ai&&!accepted&&<div>
              <label className="mg-invite"><input type="checkbox" disabled={locked} checked={remember} onChange={e=>{
                if(!e.target.checked&&resume)discard(resume.id);else setRemember(e.target.checked);
              }}/>Save this draft on this device</label>
              <small>When you generate, save one draft with names, story and lyrics. It expires after 12 hours. Reopen here to resume. The studio may need to sing again after 15 minutes.</small>
            </div>}
            {ai&&offer?.enabled&&<small>Two AI performances · Preview up to 15 seconds of each for free. Pay once to hear both full songs, pick one to send and add your own ending.</small>}
            {ai?<Singer pending={remember&&resume?.lyrics===lyrics&&resume.index===index?resume:undefined} onStart={persist} onFinish={id=>{if(remember)discard(id);}} onRecord={()=>{stop();setPreferAI(false);}} style={style} disabled={recording||stale} lyrics={lyrics} take={accepted} onTake={chooseTake} other={other} onStop={stop} onBusy={setSinging}/>:
              <small>{background?"Read or sing these lines to add your voice. Without a recording, only the instruments play.":!custom&&index<2?"Your note appears alongside the original song. To sing it yourself, choose an instrumental.":"Your verse appears on screen. The audio stays as recorded."}</small>}
            {!custom&&index<2&&<button type="button" className="mg-link" onClick={()=>select(mood+2)}>Sing my own verse instead</button>}
            {accepted&&!accepted.receipt&&<details className="mg-sync">
              <summary>Sync the lyrics by ear · {marks.length}/{songLines.length}</summary>
              <small>Play the song above. Tap each line as it starts. Incomplete timings use the automatic estimate.</small>
              {marks.length<songLines.length&&<button type="button" className="btn btn--secondary" disabled={locked} onClick={()=>{
                const t=audio.current?.currentTime??0;
                if(t<=(marks.at(-1)??-1)){setError("Move the player past the previous line first.");return;}
                setError("");setTiming({take:accepted,times:[...marks,t]});
              }}>Mark · {songLines[marks.length]}</button>}
              {marks.length===songLines.length&&<strong>All lines timed</strong>}
              {marks.length>0&&<div className="mg-guide">
                <button className="mg-link" type="button" onClick={()=>setTiming({take:accepted,times:marks.slice(0,-1)})}>Undo last line</button>
                <button className="mg-link" type="button" onClick={()=>setTiming(undefined)}>Use estimated timing</button>
              </div>}
            </details>}
            {accepted&&!accepted.receipt&&<div className="mg-guide">
              {!singing&&<VoiceNote ending track={accepted.url} onReady={url=>setEnding({take:accepted,url})} onBusy={v=>{if(v)stop();setRecording(v);}}/>}
              {ending?.take===accepted&&<button type="button" className="mg-link" disabled={locked} onClick={()=>{stop();setEnding(undefined);}}>Remove spoken ending</button>}
            </div>}
            {background&&!ai&&<VoiceNote track={track.file} onReady={setRecorded} onBusy={v=>{if(v)stop();setRecording(v);}}/>}
            {recorded&&<div className="mg-listen"><button type="button" disabled={recording} onClick={listen}>{playing?"Ⅱ":"▶"}</button><strong>Your voice + music</strong><button type="button" className="mg-link" disabled={recording} onClick={()=>{stop();setRecorded("");}}>Remove</button></div>}
            <small>Build a photo story · Start with the memory, then show what changed and the moment you want to keep.</small>
            <div className="mg-row"><label className="mg-file mg-add">+ Add photos<input type="file" multiple accept="image/jpeg,image/png,image/webp" disabled={locked||photos.length>=6} onChange={e=>{
              const files=Array.from(e.target.files||[]);e.target.value="";if(files.length)void addPhotos(files);
            }}/></label><small>{photos.length} of 6 · Optional</small></div>
            {photos.length>0&&<div className="mg-photos">{photos.map((url,i)=><button key={i} type="button" disabled={locked} aria-label={"Remove photo "+(i+1)} onClick={()=>{setSequence(undefined);setPhotos(photos.filter((_,n)=>i!==n));}}><img src={url} alt=""/>×</button>)}</div>}
            {photos.length>1&&photoWords.length>=photos.length&&<div className="mg-cues">
              <button type="button" className="mg-link" disabled={locked} onClick={()=>setSequence(photoLines?undefined:{words:wordKey,starts:photos.map((_,i)=>Math.floor(i*photoWords.length/photos.length))})}>{photoLines?"Use automatic photo changes":"Match photos to lyrics"}</button>
              {photoLines&&<><small>Photo 1 opens the gift. Choose when each new photo appears. Changing the words or photos resets these choices.</small>
                {photoLines.map((start,i)=>i>0&&<label key={i}>Photo {i+1} starts on
                  <select disabled={locked} value={start} onChange={e=>setSequence({words:wordKey,starts:photoLines.map((v,n)=>n===i?Number(e.target.value):v)})}>
                    {photoWords.map((line,n)=><option key={n} value={n} disabled={n<=photoLines[i-1]||n>=(photoLines[i+1]??photoWords.length)}>{n+1} · {line}</option>)}
                  </select></label>)}</>}
            </div>}
            <small>Only use photos and recordings you can share. They stay on this device until you create a link or check out.</small>
          </>}
          {error&&<p role="alert">{error}</p>}
          <div className="mg-next">
            {step>0&&<button type="button" className="mg-link" disabled={locked} onClick={()=>go(step-1)}>Back</button>}
            <button className="btn btn--primary btn--big" disabled={locked||(ai&&step===3&&(!accepted||(!!accepted.receipt&&!other?.receipt)))}>{busy||["Tell your story →","Choose the music →",ai?"Review & sing →":"See my verse →","Preview my gift"][step]}</button>
          </div>
          <small className="mg-free">{offerFailed?"Gift price unavailable":!offer?"Checking gift price…":offer.enabled?'Free lyrics & preview · $'+offer.price+' once to download and share':offer?.local?"Local studio · Download your gift to send it":offer?.sharing?"Free to send · Links last 24 hours":"Free to preview"}</small>
        </fieldset>
      </form>
    </div>
    {step===0&&!birthday&&<p className="shell mg-help">
      Celebrating a birthday? Turn a favorite family memory into a <a href="/birthday-song-for-mom/">birthday song for Mom</a> or
      write a <a href="/personalized-birthday-song/">personalized birthday song</a> with a friend’s name and an inside joke.
    </p>}
  </main>;
}

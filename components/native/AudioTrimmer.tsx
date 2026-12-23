"use client";
import { useEffect, useRef, useState } from "react";
import { encodeAudio } from "@/lib/audio/exports";
import { trimAudio, trimFrames } from "@/lib/audio/trim";
import { reportEvent } from "@/lib/events";
import "./audio-trimmer.css";

const RATE = 44100;
const MAX_BYTES = 30*1024*1024;
const MAX_SECONDS = 600;
type Source = { buffer: AudioBuffer; url: string; name: string; peaks: number[] };
type Output = { url:string; format:"wav"|"mp3"; seconds:number };
const fmt = (s:number) => s.toFixed(2);
function peaks(buffer:AudioBuffer) {
  const channel=buffer.getChannelData(0);
  const cells=120;
  return Array.from({length: cells},(_,n)=>{
    const from=Math.floor(n*channel.length/cells), to=Math.floor((n+1)*channel.length/cells);
    let peak=0;
    for(let i=from;i<to;i++) peak=Math.max(peak, Math.abs(channel[i]));
    return peak;
  });
}
export default function AudioTrimmer() {
  const [source,setSource]=useState<Source|null>(null);
  const [start,setStart]=useState("0");
  const [end,setEnd]=useState("0");
  const [busy,setBusy]=useState("");
  const [error,setError]=useState("");
  const [preview,setPreview]=useState("");
  const [output,setOutput]=useState<Output|null>(null);
  const urls=useRef(new Set<string>());
  const ctrl=useRef<AbortController|null>(null);
  const working=useRef(false);
  const fullLength=source?.buffer.duration ?? 0;
  const a=Number(start), b=Number(end);
  let valid=false;
  if (source && start.trim()!=="" && end.trim()!=="" && a>=0 && b>a && b<=fullLength+0.01) {
    try { trimFrames(source.buffer.length, source.buffer.sampleRate,a,b); valid=true; } catch {}
  }
  useEffect(()=>{
    const c=new AbortController(); ctrl.current=c; const set=urls.current;
    return ()=>{c.abort();set.forEach(u=>URL.revokeObjectURL(u));set.clear();};
  },[]);
  function keep(blob:Blob) {const u=URL.createObjectURL(blob);urls.current.add(u);return u;}
  function revoke(u:string) {if(u){URL.revokeObjectURL(u);urls.current.delete(u);}}
  function clearResults() {revoke(preview);revoke(output?.url??"");setPreview("");setOutput(null);}
  async function load(file?:File, sample=false) {
    if(working.current)return;
    working.current=true;setBusy("Reading audio…");setError("");
    try {
      const active=ctrl.current?.signal;
      if(!active)return;
      const blob=sample?await fetch("/sounds/sample-voice-8s.wav",{signal:active}).then(r=>{if(!r.ok)throw new Error("sample");return r.blob();}):file;
      if(!blob || !blob.size || blob.size>MAX_BYTES) throw new Error("size");
      const decoder=new OfflineAudioContext(2,1,RATE);
      const buffer=await decoder.decodeAudioData(await blob.arrayBuffer());
      if(active.aborted)return;
      if(!(buffer.duration>0) || buffer.duration>MAX_SECONDS)throw new Error("length");
      clearResults();revoke(source?.url??"");
      setSource({buffer,url:keep(blob),name:sample?"8-second sample voice":file!.name,peaks:peaks(buffer)});
      setStart("0");setEnd(fmt(buffer.duration));
    }catch(e){if(!ctrl.current?.signal.aborted)setError(e instanceof Error&&e.message==="size"?"Choose a nonempty audio file under 30 MB.":e instanceof Error&&e.message==="length"?"Choose an audio file up to 10 minutes long.":"Couldn’t read this audio. Try a playable MP3 or WAV.");}
    finally {working.current=false;setBusy("");}
  }
  function change(which:"start"|"end",v:string) {clearResults();setError("");if(which==="start")setStart(v);else setEnd(v);}
  async function render(format:"wav"|"mp3",isPreview=false) {
    if(!source||!valid||working.current||!ctrl.current)return;
    working.current=true;setBusy(isPreview?"Preparing selection…":"Trimming audio…");setError("");
    if(!isPreview)reportEvent("task_start",{tool:"audio-trimmer"});
    try{
      const selected=trimAudio(source.buffer,a,b);
      const signal=ctrl.current.signal;
      const blob=await encodeAudio(selected,format==="wav"?"wav":"mp3-128",signal,p=>setBusy("Encoding "+Math.round(p)+"%"));
      if(signal.aborted)return;
      if(isPreview){revoke(preview);setPreview(keep(blob));}
      else {revoke(output?.url??"");setOutput({url:keep(blob),format,seconds:selected.duration});reportEvent("task_complete",{tool:"audio-trimmer",format});}
    }catch{if(!ctrl.current.signal.aborted){setError("Couldn’t create the selected clip. Try a shorter selection or WAV.");if(!isPreview)reportEvent("task_error",{tool:"audio-trimmer",reason:"encode"});}}
    finally{working.current=false;setBusy("");}
  }
  return <div className="trimmer" data-clarity-mask="true" onPlayCapture={e=>e.currentTarget.querySelectorAll("audio").forEach(x=>{if(x!==e.target)x.pause();})}>
    <div className="trim-pick">
      <label className="effects-render trim-file">{source?"Replace audio":"Choose audio file"}<input type="file" accept="audio/*,.wav,.mp3,.m4a,.ogg" disabled={!!busy} onChange={e=>{const f=e.target.files?.[0];if(f)void load(f);e.target.value="";}}/></label>
      <button className="trim-secondary" disabled={!!busy} onClick={()=>void load(undefined,true)}>Try an 8-second sample</button>
      <small>Free · up to 30 MB and 10 minutes · processed on your device</small>
    </div>
    {source&&<>
      <div className="trim-source"><strong>{source.name}</strong><span>{fmt(fullLength)} s original</span><audio src={source.url} controls preload="metadata" aria-label="Original audio"/></div>
      <svg className="trim-wave" role="img" aria-label="Waveform showing selected range" viewBox="0 0 600 96" preserveAspectRatio="none">
        {valid&&<rect x={600*a/fullLength} y="0" width={600*(Math.min(b,fullLength)-a)/fullLength} height="96" fill="#d9e7ff"/>}
        {source.peaks.map((p,i)=><rect key={i} x={i*5+1} y={48-Math.max(2,40*p)} width="3" height={Math.max(4,80*p)} rx="1" fill={valid&&i/120*fullLength>=a&&i/120*fullLength<=b?"#2b59db":"#9baccc"}/>)}
      </svg>
      <div className="trim-range">
        <label>Start (seconds)<input type="number" min="0" max={fullLength} step=".01" value={start} disabled={!!busy} onChange={e=>change("start",e.target.value)}/>
          <input aria-label="Start slider" type="range" min="0" max={fullLength} step=".01" value={Number.isFinite(a)?Math.max(0,Math.min(a,fullLength)):0} disabled={!!busy} onChange={e=>change("start",e.target.value)}/></label>
        <label>End (seconds)<input type="number" min="0" max={Math.ceil(fullLength*100)/100} step=".01" value={end} disabled={!!busy} onChange={e=>change("end",e.target.value)}/>
          <input aria-label="End slider" type="range" min="0" max={Math.ceil(fullLength*100)/100} step=".01" value={Number.isFinite(b)?Math.max(0,Math.min(b,fullLength)):0} disabled={!!busy} onChange={e=>change("end",e.target.value)}/></label>
      </div>
      <div className="trim-row"><strong>{valid?fmt(Math.min(b,fullLength)-a)+" seconds selected":"Choose an end after the start."}</strong><button className="trim-secondary" disabled={!!busy} onClick={()=>{clearResults();setStart("0");setEnd(fmt(fullLength));}}>Reset range</button></div>
      <div className="trim-row"><button className="trim-secondary" disabled={!valid||!!busy} onClick={()=>void render("wav",true)}>Preview selection</button><button className="effects-render" disabled={!valid||!!busy} onClick={()=>void render("mp3")}>Trim as MP3</button><button className="trim-secondary" disabled={!valid||!!busy} onClick={()=>void render("wav")}>Trim as WAV</button></div>
      {preview&&<audio controls src={preview} aria-label="Preview selected range"/>}
      {output&&<div className="trim-result"><p>Ready · {fmt(output.seconds)} seconds · {output.format.toUpperCase()}</p><audio controls src={output.url} aria-label="Preview trimmed result"/><a className="effects-render" href={output.url} download={"trimmed."+output.format} onClick={()=>reportEvent("export",{tool:"audio-trimmer",format:output.format})}>Download {output.format.toUpperCase()}</a><p>Want to make a song with this clip? Save it first, then <a href="/#take">open the free Voice to Song tool</a>.</p></div>}
    </>}
    <div role="status" aria-live="polite">{busy}</div>
    {error&&<p role="alert">{error}</p>}
  </div>;
}

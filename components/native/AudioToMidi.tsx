"use client";
import { useEffect, useRef, useState } from "react";
import { ANALYSIS_RATE, MAX_SECONDS, MAX_BYTES, audioToNotes, notesToMidi, noteName, SAMPLE_NOTES, synthNotes, monoWav, type MidiNote } from "@/lib/audio/audio-midi";
import "./audio-to-midi.css";

type Source={name:string; samples:Float32Array; url:string};
type Result={notes:MidiNote[]; midi:string; preview:string};
const blob=(bytes:Uint8Array,type:string)=>new Blob([new Uint8Array(bytes)],{type});
function readDuration(file:File,signal:AbortSignal):Promise<number> {
  return new Promise((resolve,reject)=>{
    const audio=new Audio(),url=URL.createObjectURL(file);
    let done=false;
    const finish=(duration?:number)=>{
      if(done)return;done=true;clearTimeout(timer);signal.removeEventListener("abort",cancel);
      audio.onloadedmetadata=null;audio.onerror=null;audio.removeAttribute("src");audio.load();URL.revokeObjectURL(url);
      Number.isFinite(duration)&&duration!>0?resolve(duration!):reject(new Error("decode"));
    };
    const cancel=()=>finish();
    const timer=setTimeout(cancel,8000);
    signal.addEventListener("abort",cancel,{once:true});audio.preload="metadata";
    audio.onloadedmetadata=()=>finish(audio.duration);audio.onerror=cancel;
    audio.src=url;
  });
}
export default function AudioToMidi() {
  const [source,setSource]=useState<Source|null>(null);
  const [result,setResult]=useState<Result|null>(null);
  const [busy,setBusy]=useState("");
  const [error,setError]=useState("");
  const urls=useRef(new Set<string>());
  const run=useRef<AbortController|null>(null);
  const alive=useRef(true);
  const keep=(b:Blob)=>{const url=URL.createObjectURL(b);urls.current.add(url);return url;};
  const revoke=(url:string|undefined)=>{if(url){URL.revokeObjectURL(url);urls.current.delete(url);}};
  const clearResult=()=>{revoke(result?.midi);revoke(result?.preview);setResult(null);};
  const clearSource=()=>{clearResult();revoke(source?.url);setSource(null);};
  useEffect(()=>{alive.current=true;return()=>{alive.current=false;run.current?.abort();urls.current.forEach(URL.revokeObjectURL);urls.current.clear();};},[]);
  const isActive=(c:AbortController)=>alive.current&&!c.signal.aborted;
  async function load(file?:File) {
    if(run.current)return;
    const c=new AbortController();run.current=c;setBusy("Reading audio…");setError("");clearSource();
    try {
      let samples:Float32Array, name:string, original:Blob;
      if(!file) {
        samples=synthNotes(SAMPLE_NOTES,5.2);name="5-second melody sample";original=blob(monoWav(samples),"audio/wav");
      } else {
        if(file.size===0||file.size>MAX_BYTES)throw new Error("size");
        if(await readDuration(file,c.signal)>MAX_SECONDS)throw new Error("length");
        if(!isActive(c))return;
        const ctx=new OfflineAudioContext(1,1,ANALYSIS_RATE);
        const decoded=await ctx.decodeAudioData(await file.arrayBuffer());
        if(decoded.duration<=0||decoded.duration>MAX_SECONDS)throw new Error("length");
        // The louder channel is safer for isolated melodies than destructive stereo averaging.
        let channel=0,best=-1;
        for(let i=0;i<decoded.numberOfChannels;i++) {
          let energy=0;const values=decoded.getChannelData(i);
          for(let j=0;j<values.length;j+=4)energy+=values[j]*values[j];
          if(energy>best){best=energy;channel=i;}
        }
        samples=decoded.getChannelData(channel).slice();name=file.name;
        original=file;
      }
      if(isActive(c))setSource({name,samples,url:keep(original)});
    } catch(e) {
      if(isActive(c))setError(e instanceof Error&&e.message==="size"?"Choose a nonempty audio file up to 20 MB.":e instanceof Error&&e.message==="length"?"Choose a clip up to 60 seconds long.":"Couldn’t decode this audio. Try a playable MP3 or WAV.");
    } finally {if(run.current===c)run.current=null;if(alive.current)setBusy("");}
  }
  async function convert() {
    if(!source||run.current)return;
    const c=new AbortController();run.current=c;clearResult();setError("");setBusy("Finding melody… 0%");
    try {
      const notes=await audioToNotes(source.samples,p=>{if(isActive(c))setBusy("Finding melody… "+Math.round(p*100)+"%");},c.signal);
      if(!isActive(c))return;
      if(!notes.length){setError("No stable melody found. Try a clear single-note hum or instrument, without chords or drums.");return;}
      setResult({notes,midi:keep(blob(notesToMidi(notes),"audio/midi")),preview:keep(blob(monoWav(synthNotes(notes,source.samples.length/ANALYSIS_RATE)),"audio/wav"))});
    } catch {
      if(isActive(c))setError("Couldn’t convert this clip. Try a shorter recording with one clear melody.");
    } finally {if(run.current===c)run.current=null;if(alive.current)setBusy("");}
  }
  const duration=source?source.samples.length/ANALYSIS_RATE:0;
  return <div className="midi-tool" data-clarity-mask="true" onPlayCapture={e=>e.currentTarget.querySelectorAll("audio").forEach(audio=>{if(audio!==e.target)audio.pause();})}>
    <div className="midi-picker">
      <label className="effects-render midi-file">{source?"Replace audio":"Choose audio file"}<input aria-label="Choose audio file" type="file" accept="audio/*,.wav,.mp3,.m4a,.ogg" disabled={!!busy} onChange={e=>{const file=e.target.files?.[0];if(file)void load(file);e.target.value="";}}/></label>
      <button className="midi-secondary" disabled={!!busy} onClick={()=>void load()}>Try a melody sample</button>
      <small>Free · 20 MB / 60 seconds max · no audio uploads</small>
    </div>
    <p className="midi-hint"><strong>Best for one melody at a time.</strong> Hum, sing, or play one instrument note at a time. Chords, drums and full mixes are not separated; results need a human check.</p>
    {source&&<>
      <div className="midi-source"><strong>{source.name}</strong><span>{duration.toFixed(2)} seconds</span><audio aria-label="Original audio" controls preload="metadata" src={source.url}/></div>
      <div className="midi-actions"><button className="effects-render" disabled={!!busy} onClick={()=>void convert()}>Convert to MIDI</button><button className="midi-secondary" disabled={!!busy} onClick={()=>{clearSource();setError("");}}>Clear audio</button>{busy.startsWith("Finding")&&<button className="midi-secondary" onClick={()=>run.current?.abort()}>Cancel conversion</button>}</div>
    </>}
    <div role="status" aria-live="polite">{busy}</div>
    {error&&<p role="alert">{error}</p>}
    {result&&<div className="midi-result">
      <h2>Detected melody</h2><p>{result.notes.length} notes · {duration.toFixed(2)} seconds · standard MIDI file</p>
      <svg className="midi-roll" role="img" aria-label="Timeline of detected note pitches and rests" viewBox="0 0 600 140" preserveAspectRatio="none">
        {Array.from({length:9},(_,i)=><line key={i} x1={0} x2={600} y1={i*17.5} y2={i*17.5} stroke="#dbe3f6"/>)}
        {result.notes.map((n,i)=><rect key={i} x={n.start/duration*600} y={(84-n.pitch)*2.8} width={Math.max(1,(n.end-n.start)/duration*600)} height={4.5} rx={1.5} fill="#295edb"><title>{noteName(n.pitch)} at {n.start.toFixed(2)} seconds</title></rect>)}
      </svg>
      <label className="midi-preview">Listen to the detected notes (synth preview, not the original sound)<audio aria-label="Detected melody preview" controls src={result.preview}/></label>
      <p>Notes: {result.notes.slice(0,16).map(n=>noteName(n.pitch)).join(" · ")}{result.notes.length>16?" · …":""}</p>
      <a className="effects-render" href={result.midi} download="detected-melody.mid">Download MIDI</a>
      <p>Import the .mid file into your music editor, adjust any missed notes, and choose your own virtual instrument.</p>
    </div>}
  </div>;
}

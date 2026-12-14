"use client";

import { useEffect, useRef, useState } from "react";
import { encodeMp3 } from "@/lib/encode-mp3";
import { dataURL } from "./files";

async function blend(voice: Blob, track: string, ending:boolean) {
  if(!track){
    const voiceBuffer=await new OfflineAudioContext(1,1,44100).decodeAudioData(await voice.arrayBuffer());
    if(voiceBuffer.duration<1)throw Error("short");
    return dataURL(await encodeMp3(voiceBuffer,()=>{}));
  }
  const res=await fetch(track,{signal:AbortSignal.timeout(20000)});
  if(!res.ok)throw Error();
  const decoder=new OfflineAudioContext(2,1,44100);
  const [vocals,music]=await Promise.all([voice.arrayBuffer(),res.arrayBuffer()].map(async data=>decoder.decodeAudioData(await data)));
  if(vocals.duration<1)throw Error("short");
  const context=new OfflineAudioContext(2,ending?music.length+vocals.length+22050:44100*24,44100);
  if(ending){
    const song=context.createBufferSource(),message=context.createBufferSource();
    song.buffer=music;
    message.buffer=vocals;
    song.connect(context.destination);
    message.connect(context.destination);
    song.start();
    message.start(music.duration+.15);
    return dataURL(await encodeMp3(await context.startRendering(),()=>{}));
  }
  const bus=context.createDynamicsCompressor();
  bus.connect(context.destination);
  const backing=context.createBufferSource(), take=context.createBufferSource();
  backing.buffer=music;
  take.buffer=vocals;
  const level=context.createGain();
  level.gain.value=.25;
  const end=Math.min(vocals.duration+.4,22);
  level.gain.setValueAtTime(.25,end);
  level.gain.linearRampToValueAtTime(.72,end+1);
  backing.connect(level).connect(bus);
  take.connect(bus);
  backing.start();
  take.start(.15);
  const mixed=await context.startRendering();
  return dataURL(await encodeMp3(mixed,()=>{}));
}

export default function VoiceNote({track,onReady,onBusy,ending=false}:{track:string;ending?:boolean;onReady:(url:string)=>void;onBusy:(busy:boolean)=>void}){
  const limit=track?23:15;
  const [mode,setMode]=useState<"idle"|"asking"|"recording"|"mixing">("idle");
  const [seconds,setSeconds]=useState(0);
  const [error,setError]=useState("");
  const current=useRef(0);
  const mic=useRef<MediaRecorder|null>(null);
  const timer=useRef<number>(0);
  function release(){
    clearInterval(timer.current);
    mic.current?.stream.getTracks().forEach(t=>t.stop());
    mic.current=null;
  }
  useEffect(()=>()=>{current.current++;release();},[]);
  function reset(){
    current.current++;
    release();
    setMode("idle");onBusy(false);
  }
  async function start(){
    const ticket=++current.current;
    setError("");setMode("asking");onBusy(true);
    let stream:MediaStream|undefined;
    try{
      stream=await navigator.mediaDevices.getUserMedia({audio:true});
      if(ticket!==current.current){stream.getTracks().forEach(t=>t.stop());return;}
      const recorder=new MediaRecorder(stream);
      mic.current=recorder;
      const parts:Blob[]=[];
      recorder.ondataavailable=e=>{if(e.data.size)parts.push(e.data);};
      recorder.onerror=()=>{if(ticket===current.current){setError("Recording stopped. Please try again.");reset();}};
      recorder.onstop=async()=>{
        if(ticket!==current.current)return;
        release();setMode("mixing");
        try{
          const url=await blend(new Blob(parts,{type:recorder.mimeType}),track,ending);
          if(ticket===current.current)onReady(url);
        }catch(e){
          if(ticket===current.current)setError(e instanceof Error && e.message==="short"?"Try at least a second of speech.":"We couldn’t mix that take. Record again or keep the song as it is.");
        }finally{if(ticket===current.current)reset();}
      };
      recorder.start();setSeconds(0);setMode("recording");
      const since=Date.now();
      timer.current=window.setInterval(()=>{
        const s=Math.floor((Date.now()-since)/1000);
        setSeconds(s);
        if(s>=limit&&recorder.state==="recording")recorder.stop();
      },200);
    }catch{
      stream?.getTracks().forEach(t=>t.stop());
      if(ticket===current.current){setError("Allow microphone access in this browser, or keep the song as it is.");reset();}
    }
  }
  return <div>
    <button type="button" className="mg-link" disabled={mode==="mixing"} onClick={()=>{
      if(mode==="asking")reset();
      else if(mode==="recording"){if(mic.current?.state==="recording")mic.current.stop();}
      else void start();
    }}>{mode==="asking"?"Waiting for the mic · Cancel":mode==="recording"?"Stop recording · "+seconds+" / "+limit+" s":mode==="mixing"?"Preparing your voice…":!track?"Record a reply · up to 15 s":ending?"Add a spoken ending · up to 23 s":"Record a dedication · up to 23 s"}</button>
    {error&&<p role="alert">{error}</p>}
  </div>;
}

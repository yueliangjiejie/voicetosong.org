"use client";

import { useEffect, useRef, useState } from "react";
import { reportEvent } from "@/lib/events";
import { encodeAudio } from "@/lib/audio/exports";

type Clip = { name: string; url: string; audio: AudioBuffer };
const rate = 44100;
const time = (s: number) => s < 1 ? "<1s" : Math.floor(s / 60) + ":" + String(Math.floor(s % 60)).padStart(2, "0");

export default function AudioJoiner() {
  const [clips, setClips] = useState<Clip[]>([]);
  const [result, setResult] = useState("");
  const [busy, setBusy] = useState("Loading audio tools…");
  const [error, setError] = useState("");
  const urls = useRef(new Set<string>());
  const controller = useRef<AbortController | null>(null);
  const total = clips.reduce((sum, c) => sum + c.audio.duration, 0);

  useEffect(() => {
    const active = urls.current;
    const work = new AbortController();
    controller.current = work;
    setBusy("");
    return () => {
      work.abort();
      active.forEach(url => URL.revokeObjectURL(url));
      active.clear();
    };
  }, []);

  function remember(blob: Blob) {
    const url = URL.createObjectURL(blob);
    urls.current.add(url);
    return url;
  }
  function release(url: string) {
    URL.revokeObjectURL(url);
    urls.current.delete(url);
  }
  function update(next: Clip[]) {
    if (result) release(result);
    setResult("");
    setError("");
    setClips(next);
  }
  function move(index: number, by: number) {
    const next = clips.slice();
    next.splice(index + by, 0, ...next.splice(index, 1));
    update(next);
  }

  async function add(files: File[]) {
    if (busy || !files.length) return;
    setBusy("Reading audio…");
    const next = clips.slice();
    const signal = controller.current!.signal;
    let seconds = total;
    let message = "";
    try {
      const decoder = new OfflineAudioContext(2, 1, rate);
      for (const file of files) {
        if (file.size >= 30 * 1024 * 1024) { message = "Choose files under 30 MB each."; break; }
        const audio = await decoder.decodeAudioData(await file.arrayBuffer());
        if (signal.aborted) return;
        if (seconds + audio.duration > 600) { message = "Keep the combined length under 10 minutes."; break; }
        seconds += audio.duration;
        next.push({audio, name:file.name, url:remember(file)});
      }
    } catch {
      message = "Couldn’t read a clip. Try a playable MP3 or WAV file.";
    } finally {
      if (next.length !== clips.length) update(next);
      setError(message);
      setBusy("");
    }
  }

  async function join() {
    const signal = controller.current!.signal;
    setError("");
    reportEvent("task_start", { tool: "audio-joiner" });
    setBusy("Joining…");
    try {
      const length = clips.reduce((n,c) => n + c.audio.length, 0);
      const mix = new AudioBuffer({sampleRate:rate, numberOfChannels:2, length});
      let offset = 0;
      for (const {audio} of clips) {
        for (let ch = 0; ch < 2; ch++) {
          mix.getChannelData(ch).set(audio.getChannelData(Math.min(ch, audio.numberOfChannels - 1)), offset);
        }
        offset += audio.length;
      }
      const mp3 = await encodeAudio(mix, "mp3-128", signal, pct => setBusy("Encoding " + Math.round(pct) + "%"));
      if (!signal.aborted) {
        setResult(remember(mp3));
        reportEvent("task_complete", { tool: "audio-joiner" });
      }
    } catch {
      if (signal.aborted) return;
      reportEvent("task_error", { tool: "audio-joiner", reason: "encode" });
      setError("Couldn’t export this mix. Try fewer or shorter clips and join again.");
    } finally {
      setBusy("");
    }
  }

  return <div className="join-studio" data-clarity-mask="true" onPlayCapture={e=>{
    e.currentTarget.querySelectorAll("audio").forEach(a=>{if(a!==e.target)a.pause()});
  }}>
    <div className="join-drop" onDragOver={e => e.preventDefault()} onDrop={e => {
      e.preventDefault();
      void add(Array.from(e.dataTransfer.files));
    }}>
      <label className="effects-render">{busy || (clips.length ? "+ Add more clips" : "Choose audio files")}
        <input type="file" accept="audio/*" multiple disabled={!!busy} onChange={e=>{
          void add(Array.from(e.target.files ?? []));
          e.target.value = "";
        }}/>
      </label>
      <p>Or drop files here · Under 30 MB each · 10 minutes total</p>
    </div>
    {error && <p role="alert">{error}</p>}
    <ol>{clips.map((clip,i) => <li key={clip.url}>
      <div><strong>{i+1}. {clip.name}</strong> <small>{time(clip.audio.duration)}</small></div>
      <audio src={clip.url} controls preload="metadata" aria-label={"Preview " + clip.name}/>
      <div className="join-actions">
        <button disabled={!!busy || i===0} aria-label={"Move "+clip.name+" up"} onClick={()=>move(i,-1)}>↑</button>
        <button disabled={!!busy || i===clips.length-1} aria-label={"Move "+clip.name+" down"} onClick={()=>move(i,1)}>↓</button>
        <button disabled={!!busy} aria-label={"Remove "+clip.name} onClick={()=>{
          release(clip.url);
          update(clips.filter(c=>c!==clip));
        }}>Remove</button>
      </div>
    </li>)}</ol>
    <div className="join-bottom">
      <span role="status">{busy || (clips.length<2 ? "Add at least two clips to start." : clips.length+" clips · "+time(total))}</span>
      {result ? <><audio controls src={result} aria-label="Preview joined audio"/><a className="effects-render" href={result} download="joined.mp3" onClick={() => reportEvent("export", { tool: "audio-joiner", format: "mp3" })}>Download MP3</a></>
        : <button className="effects-render" disabled={!!busy || clips.length<2} onClick={join}>Join as MP3</button>}
    </div>
    {result && <p>Sending a group greeting? Download the MP3 first, then <a className="quiet-link" href="/music-gift/"
      onClick={() => reportEvent("join_to_gift")}>add photos and a note in Music Gift</a>. Choose Use my MP3 to attach your file (up to 10 MB).</p>}
  </div>;
}

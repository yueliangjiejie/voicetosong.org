"use client";

import { useState } from "react";
import { decodeAudio } from "@/lib/audio/decode";
import { estimateKey } from "@/lib/audio/key";
import { reportEvent } from "@/lib/events";

export default function KeyFinder() {
  const [result,setResult] = useState<ReturnType<typeof estimateKey>>(null);
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState("");
  async function analyze(file: File) {
    setResult(null);
    setError("");
    if (file.size > 30_000_000) return setError("Choose a file up to 30 MB.");
    setBusy(true);
    reportEvent("task_start", {tool:"key-finder"});
    try {
      const {buffer} = await decodeAudio(await file.arrayBuffer());
      const guess = estimateKey(buffer.getChannelData(0),buffer.sampleRate);
      if (guess) {
        setResult(guess);
        reportEvent("task_complete", {tool:"key-finder"});
      } else {
        setError("No clear key. Try a longer passage with chords and a melody.");
        reportEvent("task_error", {tool:"key-finder",reason:"unclear_key"});
      }
    } catch {
      setError("Couldn’t read this file. Try a WAV or MP3 recording.");
      reportEvent("task_error", {tool:"key-finder",reason:"decode"});
    } finally { setBusy(false); }
  }
  return <section className="effects-tool effects-workspace">
    <div className="effects-input">
      <h2>Choose a song</h2>
      <p>Use a passage with several chords. Your file stays on this device.</p>
      <input id="find-key" type="file" accept="audio/*" disabled={busy} onChange={e=>{
        const file=e.target.files?.[0]; e.target.value="";
        if(file) void analyze(file);
      }}/>
      <label className="effects-file-button" htmlFor="find-key">{busy?"Listening…":"Choose audio file"}</label>
      <span className="effects-file-name">MP3, WAV, M4A or OGG · up to 30 MB</span>
    </div>
    <div className="effects-settings" aria-live="polite">
      <span className="effects-step">Estimated key</span>
      <h2 className="detected-key">{result?.key ?? (busy?"Checking the notes…":error?"Try another clip":"Waiting for a song")}</h2>
      {error && <p role="alert">{error}</p>}
      {result && <p>{result.close?"Close match":"Also try"} · {result.alternative}</p>}
      <p>Check the last chord by ear. A song can change keys.</p>
      {result ? <a className="quiet-link" href={"/song-key-changer/?from=" + result.root + "#editor"}
        onClick={() => reportEvent("key_to_transpose")}>Transpose from {result.key} ↗</a> :
        <a className="quiet-link" href="/song-key-changer/">Transpose a song ↗</a>}
      {result && <p>Choose your file again in the editor. Only the starting note carries over.</p>}
    </div>
  </section>;
}

"use client";
import { useEffect, useRef, useState } from "react";
import { micLevel } from "@/lib/audio/mic-level";
import { reportEvent } from "@/lib/events";
import { mayReport } from "@/lib/shipsite-events";
import "./mic-test.css";

type State = "idle" | "requesting" | "live" | "recording" | "ready" | "error";
type Level = ReturnType<typeof micLevel>;
const quiet: Level = { peak: -96, rms: -96, clipping: false };
function explain(error: unknown) {
  const name = (error as DOMException)?.name;
  if (name === "NotAllowedError" || name === "SecurityError") return "Microphone access was not granted. Check this site's microphone permission in your browser, then try again.";
  if (name === "NotFoundError" || name === "OverconstrainedError") return "No matching microphone was found. Connect a microphone or choose the default device.";
  if (name === "NotReadableError" || name === "AbortError") return "The microphone is busy or disconnected. Close other recording apps, check the cable, and retry.";
  return "The microphone test could not start. Try a supported browser or use a saved recording instead.";
}
export default function MicTest({onComplete}: {onComplete?: () => void}) {
  const [state, setState] = useState<State>("idle");
  const [message, setMessage] = useState("");
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  const [device, setDevice] = useState("");
  const [music, setMusic] = useState(false);
  const [processing, setProcessing] = useState("");
  const [level, setLevel] = useState<Level>(quiet);
  const [maxPeak, setMaxPeak] = useState(-96);
  const [clipped, setClipped] = useState(false);
  const [remaining, setRemaining] = useState(5);
  const [url, setUrl] = useState("");
  const generation = useRef(0);
  const stream = useRef<MediaStream | null>(null);
  const context = useRef<AudioContext | null>(null);
  const recorder = useRef<MediaRecorder | null>(null);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);
  const meter = useRef<ReturnType<typeof setInterval> | null>(null);
  const localUrl = useRef("");
  const audio = useRef<HTMLAudioElement>(null);
  const completed = useRef(false);
  const mounted = useRef(true);
  const emit = (name: string) => { if (mayReport()) reportEvent(name, { surface: onComplete ? "recorder" : "tool" }); };
  function release() {
    ++generation.current;
    if (timer.current) clearInterval(timer.current);
    if (meter.current) clearInterval(meter.current);
    timer.current = meter.current = null;
    const rec = recorder.current; recorder.current = null;
    if (rec) {
      rec.ondataavailable = rec.onstop = rec.onerror = null;
      if (rec.state !== "inactive") try { rec.stop(); } catch {}
    }
    const active = stream.current; stream.current = null;
    active?.getTracks().forEach(track => { track.onended = null; track.stop(); });
    const ctx = context.current; context.current = null;
    if (ctx && ctx.state !== "closed") void ctx.close().catch(() => {});
  }
  function clearClip() {
    audio.current?.pause();
    if (localUrl.current) URL.revokeObjectURL(localUrl.current);
    localUrl.current = "";
    setUrl("");
  }
  function stop() {
    release(); clearClip(); setState("idle"); setMessage("Microphone stopped. You can test again.");
  }
  useEffect(() => {
    mounted.current = true;
    // Never keep the microphone open when leaving this tab or this route.
    const hidden = () => { if (document.visibilityState === "hidden") stop(); };
    const leave = () => { release(); if(localUrl.current) URL.revokeObjectURL(localUrl.current); localUrl.current = ""; };
    document.addEventListener("visibilitychange", hidden); window.addEventListener("pagehide", leave);
    return () => { mounted.current = false; leave(); document.removeEventListener("visibilitychange", hidden); window.removeEventListener("pagehide", leave); };
  }, []);
  async function start(selected = device, raw = music) {
    release(); clearClip(); completed.current = false; setLevel(quiet); setMaxPeak(-96); setClipped(false);
    setMessage(""); setProcessing(""); setState("requesting");
    const token = generation.current;
    emit("mic_test_requested");
    try {
      if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder || !window.AudioContext) throw new Error("unsupported");
      const constraints: MediaTrackConstraints = { ...(selected ? {deviceId:{exact:selected}} : {}) };
      if (raw) Object.assign(constraints, {echoCancellation:{ideal:false}, noiseSuppression:{ideal:false}, autoGainControl:{ideal:false}});
      const live = await navigator.mediaDevices.getUserMedia({ audio: constraints });
      if (!mounted.current || token !== generation.current) { live.getTracks().forEach(t=>t.stop()); return; }
      stream.current = live;
      const track = live.getAudioTracks()[0];
      if (!track) throw new DOMException("No microphone", "NotFoundError");
      track.onended = () => { if(token===generation.current) { release(); setState("error"); setMessage("Microphone disconnected. Reconnect it and test again."); emit("mic_test_error"); } };
      const ctx = new AudioContext(); context.current = ctx;
      await ctx.resume();
      if (token !== generation.current) return;
      const analyser = ctx.createAnalyser(); analyser.fftSize = 2048;
      ctx.createMediaStreamSource(live).connect(analyser); // No connection to speakers.
      const samples = new Float32Array(analyser.fftSize);
      meter.current = setInterval(() => {
        analyser.getFloatTimeDomainData(samples);
        const next = micLevel(samples); setLevel(next);
        setMaxPeak(previous => Math.max(previous, next.peak));
        if(next.clipping) setClipped(true);
      }, 100);
      const settings = track.getSettings();
      const features = [["echo cancellation",settings.echoCancellation],["noise suppression",settings.noiseSuppression],["automatic gain",settings.autoGainControl]] as const;
      setProcessing(features.map(([name,value])=>name+": "+(value===true?"on":value===false?"off":"not reported")).join(" · "));
      setState("live"); emit("mic_test_granted");
      try {
        const list = await navigator.mediaDevices.enumerateDevices();
        if(token===generation.current) { setDevices(list.filter(d=>d.kind==="audioinput" && d.deviceId)); setDevice(settings.deviceId || selected); }
      } catch {}
    } catch (error) {
      if(token!==generation.current) return;
      release(); setState("error"); setMessage(explain(error)); emit("mic_test_error");
    }
  }
  function record() {
    if (state!=="live" || !stream.current || recorder.current) return;
    const token = generation.current;
    try {
      const rec = new MediaRecorder(stream.current);
      recorder.current = rec;
      const chunks: Blob[] = [];
      rec.ondataavailable = e => { if(e.data.size) chunks.push(e.data); };
      rec.onerror = () => { if(token===generation.current) { release(); setState("error"); setMessage("The test recording failed. Please try again."); emit("mic_test_error"); } };
      rec.onstop = () => {
        if(token!==generation.current) return;
        const clip = new Blob(chunks, {type:rec.mimeType || chunks[0]?.type});
        release();
        if (!clip.size) { setState("error"); setMessage("No audio was captured. Try another microphone."); emit("mic_test_error"); return; }
        localUrl.current = URL.createObjectURL(clip);
        setUrl(localUrl.current); setState("ready"); setMessage("Microphone released. Play the recording and listen for a clear voice."); emit("mic_test_recorded");
      };
      rec.start(); setState("recording"); setRemaining(5);
      const began = performance.now();
      timer.current = setInterval(()=>{
        const seconds = Math.max(0, 5 - (performance.now()-began)/1000);
        setRemaining(Math.ceil(seconds));
        if(seconds===0 && rec.state==="recording") { if(timer.current) clearInterval(timer.current); timer.current=null; rec.stop(); }
      },100);
    } catch { release(); setState("error"); setMessage("Could not record this microphone. Try again."); emit("mic_test_error"); }
  }
  const active = state==="live" || state==="recording";
  const strength = clipped ? "Peak may be clipping. Move back or lower input gain." : maxPeak < -45 ? "Very quiet or no signal yet. Speak or sing normally." : maxPeak < -24 ? "Quiet signal. Move a little closer." : "Signal detected. Listen for clarity and background noise.";
  return <div className="mic-check" data-mic-test-state={state}>
    <p className="mic-privacy">Free · no sign-up · test audio stays on your device</p>
    {(state==="idle" || state==="error" || state==="ready") && <label className="mic-mode"><input type="checkbox" checked={music} onChange={e=>setMusic(e.target.checked)}/> Prefer music input (request less automatic voice processing)</label>}
    <div className="mic-actions">
      {(state==="idle" || state==="error" || state==="ready") && <button type="button" className="mic-primary" onClick={()=>void start()}>{state==="idle"?"Test my microphone":"Test again"}</button>}
      {(state==="requesting" || active) && <button type="button" className="mic-secondary" onClick={stop}>{state==="requesting"?"Cancel microphone request":"Stop test"}</button>}
      {state==="ready" && <button type="button" className="mic-secondary" onClick={stop}>Clear sample</button>}
      {state==="live" && <button type="button" className="mic-primary" onClick={record}>Record 5-second sample</button>}
    </div>
    {state==="requesting" && <p role="status">Allow microphone access in your browser. Waiting for permission…</p>}
    {active && <>
      {devices.length>0 && <label className="mic-device" data-clarity-mask="true">Microphone<select value={device} disabled={state==="recording"} onChange={e=>{setDevice(e.target.value);void start(e.target.value);}}><option value="">System default</option>{devices.map((d,i)=><option key={d.deviceId} value={d.deviceId}>{d.label||"Microphone "+(i+1)}</option>)}</select></label>}
      <div className="mic-meter"><span>Input level</span><meter min={-96} max={0} value={level.rms} aria-label="RMS input level in dBFS"/><strong data-testid="mic-level">{Math.round(level.rms)} dBFS</strong></div>
      <p className="mic-diagnostic">{strength}</p>
      <p className="mic-small">Peak: {Math.round(maxPeak)} dBFS · {processing}. Digital levels only; room noise and microphone quality are best checked by listening.</p>
      {state==="recording" && <p role="status">Recording test sample… {remaining}s</p>}
    </>}
    {!!url && <><p className="mic-diagnostic">{strength}</p><audio data-clarity-mask="true" ref={audio} controls src={url} preload="metadata" aria-label="Play your microphone test" onEnded={()=>{if(!completed.current){ completed.current=true; emit("mic_test_completed"); onComplete?.(); }}} onError={()=>setMessage("This browser could not play the sample. Try another browser.")}/><p className="mic-small">Listen for a clear voice, distortion, hum or room noise. This is not a calibrated noise or sound-quality score.</p></>}
    {message && <p role={state==="error"?"alert":"status"}>{message}</p>}
    <p className="mic-small">The browser may ask for microphone permission. Nothing is uploaded and no song generation or paid credit is used. For another device or processing mode, stop the test and try again.</p>
  </div>;
}

"use client";

import { useEffect, useRef, useState } from "react";
import { notes } from "@/lib/audio/key";
import { decodeAudio } from "@/lib/audio/decode";
import { encodeAudio, type ExportFormat } from "@/lib/audio/exports";
import { localStore, type SavedPreset, type LibraryItem, type EffectSettings } from "@/lib/audio/local-store";
import SpeedLivePreview from "./SpeedLivePreview";
import { renderSpeed, renderPitch } from "@/lib/audio/speed-engine";
import AudioLocalLibrary from "./AudioLocalLibrary";
import { reportEvent } from "@/lib/events";

export type EffectMode = "sped-up" | "nightcore" | "slowed-reverb" | "speed" | "pitch";

const presets = {
  "sped-up": { rate: 1.25, filename: "sped-up", heading: "More pace. More energy.", detail: "Pitch rises in proportion to speed: about 3.9 semitones at 125%, about 7 at 150%." },
  nightcore: { rate: 1.25, filename: "nightcore", heading: "Faster. Brighter. Higher.", detail: "Speed and pitch rise together, with a light brightness boost." },
  "slowed-reverb": { rate: 0.8, filename: "slowed-reverb", heading: "Slower. Deeper. Wider.", detail: "Speed and pitch fall together, with a soft reverb." },
  speed: { rate: 1, filename: "speed-changed", heading: "Set your own pace.", detail: "This speed control also changes pitch." },
  pitch: { rate: 1, filename: "pitch-changed", heading: "Move the pitch, keep the time.", detail: "Shift pitch while keeping the original speed." },
} as const;

function makeImpulse(context: BaseAudioContext): AudioBuffer {
  const length = Math.round(context.sampleRate * 2.2);
  const impulse = context.createBuffer(2, length, context.sampleRate);
  for (let channel = 0; channel < 2; channel += 1) {
    const data = impulse.getChannelData(channel);
    let seed = 12345 + channel;
    for (let i = 0; i < length; i += 1) {
      seed = (Math.imul(seed, 1664525) + 1013904223) | 0;
      const fade = Math.pow(1 - i / length, 2.5);
      data[i] = ((seed >>> 0) / 4294967296 * 2 - 1) * fade;
    }
  }
  return impulse;
}

async function renderEffect(input: AudioBuffer, mode: EffectMode, rate: number, volume = 1, bass = 0, room = 0): Promise<AudioBuffer> {
  const tail = (mode === "slowed-reverb" || mode === "nightcore") && room > 0 ? 2.2 : 0;
  const sampleRate = input.sampleRate;
  const context = new OfflineAudioContext(2, Math.ceil((input.duration / rate + tail) * sampleRate), sampleRate);
  const source = context.createBufferSource();
  source.buffer = input;
  source.playbackRate.value = rate;

  const color = context.createBiquadFilter();
  if (mode === "nightcore") {
    color.type = "highshelf";
    color.frequency.value = 3500;
    color.gain.value = 2.5;
  } else if (mode === "slowed-reverb") {
    color.type = "lowpass";
    color.frequency.value = 7200;
  } else {
    color.type = "allpass";
  }
  source.connect(color);
  const dry = context.createGain();
  dry.gain.value = mode === "slowed-reverb" ? 0.8 : mode === "nightcore" ? 0.95 : 1;
  const low = context.createBiquadFilter();
  low.type = "lowshelf"; low.frequency.value = 180; low.gain.value = mode === "nightcore" ? bass : 0;
  color.connect(low);
  const master = context.createGain(); master.gain.value = mode === "nightcore" || mode === "slowed-reverb" ? volume : 1;
  master.connect(context.destination);
  low.connect(dry);
  dry.connect(master);

  if (tail > 0) {
    const reverb = context.createConvolver();
    reverb.buffer = makeImpulse(context);
    const wet = context.createGain();
    wet.gain.value = room;
    low.connect(reverb);
    reverb.connect(wet);
    wet.connect(master);
  }
  source.start();
  return context.startRendering();
}

export default function AudioEffectsTool({ mode, keyChange = false }: { mode: EffectMode; keyChange?: boolean }) {
  const maxMinutes = 10;
  const hasLivePreview = true;
  const stretchMode = mode === "speed" || mode === "pitch";
  const previewContext = useRef<AudioContext | null>(null);
  const [keepPitch, setKeepPitch] = useState(true);
  const [decodedBuffer, setDecodedBuffer] = useState<AudioBuffer | null>(null);
  const [dragging, setDragging] = useState(false);
  const [invalidFile, setInvalidFile] = useState(false);
  const [rate, setRate] = useState<number>(presets[mode].rate);
  const [volume, setVolume] = useState(mode === "slowed-reverb" ? 1 : 0.8);
  const [bass, setBass] = useState(0);
  const [room, setRoom] = useState(mode === "slowed-reverb" ? 0.28 : 0);
  const liveNodes = useRef<{ gain: GainNode; bass: BiquadFilterNode; wet: GainNode } | null>(null);
  const [pitch, setSemitones] = useState(0);
  const [fromKey, setFromKey] = useState(0);
  const [toKey, setToKey] = useState(2);
  const [down, setDown] = useState(false);
  const up = (toKey - fromKey + 12) % 12;
  const semitones = keyChange ? (down && up ? up - 12 : up) : pitch;
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const [resultUrl, setResultUrl] = useState<string | null>(null);
  const [error, setError] = useState("");
  const resultRef = useRef<string | null>(null);
  const previewRef = useRef<HTMLAudioElement | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [duration, setDuration] = useState(0);
  const [decodedRate, setDecodedRate] = useState(48000);
  const [position, setPosition] = useState(0);
  const [original, setOriginal] = useState(false);
  const [reading, setReading] = useState(false);
  const [phase, setPhase] = useState("");
  const [format, setFormat] = useState<ExportFormat>("mp3-128");
  const [trimStart, setTrimStart] = useState(0);
  const [trimEnd, setTrimEnd] = useState(0);
  const [finished, setFinished] = useState<Omit<LibraryItem, "id" | "version" | "createdAt"> | null>(null);
  const controller = useRef<AbortController | null>(null);
  const [queue, setQueue] = useState<File[]>([]);
  const [batch, setBatch] = useState<Record<string, { state: string; error?: string; result?: Omit<LibraryItem, "id" | "version" | "createdAt"> }>>({});
  const [zipBusy, setZipBusy] = useState(false);
  useEffect(() => () => { controller.current?.abort(); }, []);

  const timeLabel = (seconds: number) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, "0")}`;
  const [peaks, setPeaks] = useState<number[]>([]);

  useEffect(() => {
    if (!file) { setPreviewUrl(null); setPeaks([]); setDuration(0); setDecodedBuffer(null); setReading(false); return; }
    const url = URL.createObjectURL(file);
    let cancelled = false;
    setPreviewUrl(url);
    setPeaks([]); setDuration(0); setDecodedBuffer(null); setPosition(0); setOriginal(false); setReading(true);
    void file.arrayBuffer().then((data) => decodeAudio(data)).then(({ buffer }) => {
      if (cancelled) return;
      if (buffer.duration > maxMinutes * 60) {
        setError(`This audio is ${(buffer.duration / 60).toFixed(1)} minutes long. Choose a file up to ${maxMinutes} minutes and 30 MB.`);
        setInvalidFile(true);
        setPreviewUrl(null);
        return;
      }
      setDuration(buffer.duration); setDecodedBuffer(stretchMode ? buffer : null); setDecodedRate(buffer.sampleRate);
      const samples = buffer.getChannelData(0);
      const step = Math.max(1, Math.floor(samples.length / 180));
      setPeaks(Array.from({ length: 180 }, (_, i) => {
        let peak = 0;
        for (let j = i * step; j < Math.min(samples.length, (i + 1) * step); j += 16) peak = Math.max(peak, Math.abs(samples[j]));
        return peak;
      }));
    }).catch(() => { if (!cancelled) { setInvalidFile(true); setPreviewUrl(null); setError("This file could not be decoded. Try an MP3 or WAV."); } })
      .finally(() => { if (!cancelled) setReading(false); }).catch(() => { if (!cancelled) { setReading(false); } });
    return () => { cancelled = true; URL.revokeObjectURL(url); };
  }, [file, mode, maxMinutes, hasLivePreview]);

  useEffect(() => {
    const audio = previewRef.current;
    if (!audio || !previewUrl || (mode !== "nightcore" && mode !== "slowed-reverb")) return;
    const context = new AudioContext();
    const source = context.createMediaElementSource(audio);
    const color = context.createBiquadFilter();
    color.type = mode === "slowed-reverb" ? "lowpass" : "highshelf";
    color.frequency.value = mode === "slowed-reverb" ? 7200 : 3500;
    color.gain.value = mode === "slowed-reverb" ? 0 : 2.5;
    const gain = context.createGain();
    gain.gain.value = mode === "slowed-reverb" ? 0.8 : 0.95;
    const low = context.createBiquadFilter();
    low.type = "lowshelf"; low.frequency.value = 180;
    const master = context.createGain();
    const reverb = context.createConvolver(); reverb.buffer = makeImpulse(context);
    const wet = context.createGain();
    source.connect(color).connect(low);
    low.connect(gain).connect(master);
    low.connect(reverb).connect(wet).connect(master);
    master.connect(context.destination);
    liveNodes.current = { gain: master, bass: low, wet };
    master.gain.value = mode === "nightcore" || mode === "slowed-reverb" ? volume : 1; low.gain.value = mode === "nightcore" ? bass : 0; wet.gain.value = room;
    previewContext.current = context;
    return () => { liveNodes.current = null; previewContext.current = null; void context.close(); };
  }, [previewUrl, mode]);

  useEffect(() => {
    const nodes = liveNodes.current;
    if (nodes) { nodes.gain.gain.value = mode === "nightcore" || mode === "slowed-reverb" ? volume : 1; nodes.bass.gain.value = mode === "nightcore" ? bass : 0; nodes.wet.gain.value = room; }
  }, [volume, bass, room, mode]);

  useEffect(() => {
    const audio = previewRef.current;
    if (audio) { audio.preservesPitch = false; audio.playbackRate = original ? 1 : rate; }
  }, [rate, semitones, previewUrl, original, mode]);


  useEffect(() => () => { if (resultRef.current) URL.revokeObjectURL(resultRef.current); }, []);

  useEffect(() => {
    controller.current?.abort();
    setRate(presets[mode].rate); setVolume(mode === "slowed-reverb" ? 1 : 0.8); setBass(0); setRoom(mode === "slowed-reverb" ? 0.28 : 0);
    setKeepPitch(true); setSemitones(0); setTrimStart(0); setTrimEnd(0); setFinished(null); setFile(null); setQueue([]); setBatch({}); setError(""); setInvalidFile(false); setReading(false);
    let stopped = false;
    // An explicit guide preset takes precedence over saved defaults for this visit only.
    const params = new URLSearchParams(window.location.search);
    const percent = Number(params.get("rate"));
    const shift = params.get("shift");
    if (keyChange) {
      const from = Number(params.get("from"));
      const root = Number.isInteger(from) && from >= 0 && from < 12 && !shift ? from : 0;
      setFromKey(shift === "ag" ? 9 : root);
      setToKey(shift === "ag" ? 7 : (root + 2) % 12);
      setDown(shift === "ag");
    } else if (mode === "pitch" && shift === "-2") {
      setSemitones(-2);
    } else if (mode === "slowed-reverb" && percent === 90 && params.get("room") === "15") {
      setRate(0.9);
      setRoom(0.15);
    } else if (Number.isInteger(percent) && (
      (mode === "speed" && percent >= 50 && percent <= 200) ||
      ((mode === "nightcore" || mode === "sped-up") && percent >= 105 && percent <= 150)
    )) {
      setRate(percent / 100);
    } else void localStore<SavedPreset>("presets", "list").then(rows => {
      const saved = rows.find(row => row.mode === mode && row.isDefault);
      if (saved && !stopped) { const v = saved.settings; setRate(v.rate); setVolume(v.volume); setBass(v.bass); setRoom(v.room); setSemitones(v.semitones); setKeepPitch(v.keepPitch ?? true); }
    }).catch(() => {});

    if (resultRef.current) URL.revokeObjectURL(resultRef.current);
    resultRef.current = null;
    setResultUrl(null);
    return () => { stopped = true; };
  }, [mode, keyChange]);

  const clearResult = () => {
    if (resultRef.current) URL.revokeObjectURL(resultRef.current);
    resultRef.current = null;
    setResultUrl(null); setFinished(null);
    setError("");
  };

  // One tool_job per finished job, reported at the visitor's first action after the
  // result (or the failure): play, download, settings, another file, retry, or leaving.
  const pendingJob = useRef<{ outcome: string; reason: string; ms: number; dur: number; fmt: string } | null>(null);
  const jobStart = useRef(0);
  const flushRef = useRef<(lane: string) => void>(() => {});
  flushRef.current = (lane: string) => {
    const job = pendingJob.current;
    if (!job) return;
    pendingJob.current = null;
    reportEvent("tool_job", { outcome: job.outcome, reason: job.reason, ms: job.ms, lane, dur_s: Math.round(job.dur * 10) / 10, fmt: job.fmt });
  };
  useEffect(() => {
    const onLeave = () => flushRef.current("leave");
    window.addEventListener("pagehide", onLeave);
    return () => window.removeEventListener("pagehide", onLeave);
  }, []);

  const currentSettings: EffectSettings = { rate, volume, bass, room, semitones, ...(mode === "speed" ? { keepPitch } : {}) };
  const applySettings = (value: EffectSettings) => {
    if (busy) return;
    flushRef.current("adjust");
    setRate(value.rate); setVolume(value.volume); setBass(value.bass); setRoom(value.room); setSemitones(value.semitones); setKeepPitch(value.keepPitch ?? true);
    setOriginal(false); clearResult();
  };
  const resetSettings = () => applySettings({ rate: presets[mode].rate, volume: mode === "slowed-reverb" ? 1 : 0.8, bass: 0, room: mode === "slowed-reverb" ? 0.28 : 0, semitones: 0, keepPitch: true });
  const cancel = () => {
    controller.current?.abort(); setPhase("Cancelled. Any non-interruptible browser render is finishing in the background.");
    setProgress(0);
  };
  const processFile = async (input: File, signal: AbortSignal, full = false) => {
    if (input.size >= 30_000_000) throw new Error("Please use a file under 30 MB.");
    setPhase("Reading audio"); setProgress(0);
    const data = await input.arrayBuffer();
    signal.throwIfAborted();
    let decoded: AudioBuffer;
    try { ({ buffer: decoded } = await decodeAudio(data)); } catch { throw new Error("This file could not be decoded. Try an MP3, WAV, M4A or OGG file."); }
    signal.throwIfAborted();
    if (decoded.duration > maxMinutes * 60) throw new Error(`Please use a file up to ${maxMinutes} minutes.`);
    const start = full ? 0 : trimStart;
    const end = full || !trimEnd ? decoded.duration : Math.min(trimEnd, decoded.duration);
    if (!Number.isFinite(start) || !Number.isFinite(end) || start < 0 || end <= start || start >= decoded.duration) throw new Error("Choose a valid trim range: start must be before end.");
    const first = Math.round(start * decoded.sampleRate), last = Math.round(end * decoded.sampleRate);
    const cut = new AudioBuffer({ length: last - first, sampleRate: decoded.sampleRate, numberOfChannels: decoded.numberOfChannels });
    for (let c = 0; c < cut.numberOfChannels; c++) cut.copyToChannel(decoded.getChannelData(c).subarray(first, last), c);
    setPhase("Processing audio");
    const rendered = mode === "speed"
      ? await renderSpeed(cut, rate, keepPitch, signal)
      : mode === "pitch" ? await renderPitch(cut, semitones, signal) : await renderEffect(cut, mode, rate, volume, bass, room);
    signal.throwIfAborted();
    const processed = rendered;
    signal.throwIfAborted(); setPhase(format === "wav" ? "Writing WAV" : "Encoding MP3");
    const blob = await encodeAudio(processed, format, signal, setProgress);
    signal.throwIfAborted();
    const ext = format === "wav" ? "wav" : "mp3";
    const name = `${input.name.replace(/\.[^.]+$/, "")}-${presets[mode].filename}-${mode === "pitch" ? `${semitones}st` : `${Math.round(rate * 100)}pct${mode === "speed" ? keepPitch ? "-keep-pitch" : "-tape" : ""}`}.${ext}`;
    return { blob, name, duration: processed.duration, format, mode, settings: currentSettings };
  };
  const runEffect = async () => {
    if (!file || busy || invalidFile || reading) return;
    flushRef.current("retry");
    jobStart.current = Date.now();
    reportEvent("task_start", { tool: keyChange ? "song-key-changer" : mode });
    clearResult(); setFinished(null); setBusy(true);
    const active = new AbortController(); controller.current = active;
    try {
      const result = await processFile(file, active.signal);
      if (controller.current !== active) return;
      const url = URL.createObjectURL(result.blob); resultRef.current = url; setResultUrl(url); setFinished(result);
      setProgress(100); setPhase("Ready to download");
      reportEvent("audio_effect_render", { mode, format });
      reportEvent("task_complete", { tool: keyChange ? "song-key-changer" : mode });
      pendingJob.current = { outcome: "ok", reason: "", ms: Math.max(0, Date.now() - jobStart.current), dur: result.duration, fmt: format };
    } catch (cause) {
      if (!active.signal.aborted) {
        const message = cause instanceof Error ? cause.message : "";
        setError(message || "Audio processing failed. Try a shorter MP3 or WAV.");
        pendingJob.current = { outcome: "failed", reason: /up to \d+ minutes/.test(message) ? "too_long" : /under 30 MB/.test(message) ? "too_large" : "render", ms: Math.max(0, Date.now() - jobStart.current), dur: 0, fmt: format };
      }
    } finally { if (controller.current === active) { controller.current = null; setBusy(false); } }
  };
  const runBatch = async (selected = queue) => {
    if (busy || !selected.length) return;
    setBusy(true); const active = new AbortController(); controller.current = active;
    for (let i = 0; i < selected.length; i++) {
      if (active.signal.aborted) break;
      const input = selected[i];
      setBatch(rows => ({ ...rows, [input.name]: { state: "processing" } }));
      try {
        const result = await processFile(input, active.signal, true);
        setBatch(rows => ({ ...rows, [input.name]: { state: "done", result } }));
      } catch (e) {
        setBatch(rows => ({ ...rows, [input.name]: { state: active.signal.aborted ? "cancelled" : "failed", error: active.signal.aborted ? "Cancelled" : e instanceof Error ? e.message : "Processing failed" } }));
      }
    }
    if (active.signal.aborted) setBatch(rows => {
      const next = { ...rows }; for (const input of selected) if (!next[input.name] || next[input.name].state === "waiting") next[input.name] = { state: "cancelled" }; return next;
    });
    if (controller.current === active) { controller.current = null; setBusy(false); }
  };
  const downloadBlob = (blob: Blob, name: string) => {
    const url = URL.createObjectURL(blob); const link = document.createElement("a"); link.href = url; link.download = name; link.click(); setTimeout(() => URL.revokeObjectURL(url), 30000);
  };

  const selectFile = (next: File | null) => {
    flushRef.current("another");
    if (!next) return;
    clearResult(); setInvalidFile(false); setPhase(""); setTrimStart(0); setTrimEnd(0);
    if (next.size >= 30_000_000) { setFile(null); setError("Please use a file under 30 MB."); return; }
    setFile(next);
  };
  return (
    <section className={`effects-tool${hasLivePreview ? " effects-sped-up" : ""}${mode === "slowed-reverb" ? " effects-slowed-studio" : ""}${stretchMode ? " effects-speed-studio" : ""}`} aria-label="Audio effects editor">
      <div className="effects-workspace">
        <div className={`effects-input${dragging ? " is-dragging" : ""}`} onDragOver={e => { if (stretchMode) { e.preventDefault(); setDragging(true); } }} onDragLeave={() => setDragging(false)} onDrop={e => { if (!stretchMode) return; e.preventDefault(); setDragging(false); if (e.dataTransfer.files.length !== 1) { setError("Drop one audio file for the editor, or use Batch exports below."); return; } selectFile(e.dataTransfer.files[0]); }}>
          <span className="effects-step">01 / YOUR AUDIO</span>
          <h2>{hasLivePreview ? "Upload your audio" : "Choose a track. Shape the mood."}</h2>
          <p>Your audio stays in this browser. Use a recording you own or have permission to edit.</p>
          <input id="effects-file" type="file" accept="audio/*,.mp3,.wav,.m4a,.ogg"
            onChange={e => { selectFile(e.target.files?.[0] ?? null); e.target.value = ""; }} />
          <label className="effects-file-button" htmlFor="effects-file">{stretchMode && file ? "Change file" : "Choose audio file"}</label>
          <span className="effects-file-name">{file ? <><strong>{file.name}</strong>{stretchMode ? <span>{reading ? "Reading audio…" : `${timeLabel(duration)} · ${(file.size / 1048576).toFixed(1)} MB`}</span> : null}</> : `MP3, WAV, M4A or OGG · up to ${maxMinutes} minutes / 30 MB`}</span>
        </div>
        {stretchMode ? <div className="speed-preview-slot">
          {decodedBuffer && previewUrl ? <SpeedLivePreview key={previewUrl} buffer={decodedBuffer} sourceUrl={previewUrl} rate={mode === "pitch" ? 1 : rate} keepPitch={keepPitch} pitch={mode === "pitch" ? semitones : undefined} start={trimStart} end={trimEnd} peaks={peaks} busy={busy} /> : <div className="speed-preview-placeholder"><strong>Hear the change as you adjust</strong><p>Choose or drop an audio file. Your live preview and original player appear here.</p></div>}
        </div> : previewUrl ? <div className="effects-live-preview">
          <div className="effects-preview-heading"><strong>Live audio preview</strong><span>{original && mode === "sped-up" ? "Original · 100%" : `${Math.round(rate * 100)}% speed`}</span></div>
          {peaks.length ? <svg viewBox="0 0 720 96" role="img" aria-label="Audio waveform; use the playback position slider below for keyboard seeking" onClick={event => { if (!previewRef.current || !duration) return; const rect = event.currentTarget.getBoundingClientRect(); const at = Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width)) * duration; previewRef.current.currentTime = at; setPosition(at); }}>
            {peaks.map((peak, i) => <line key={i} x1={i * 4 + 2} x2={i * 4 + 2} y1={48 - Math.max(1, peak * 44)} y2={48 + Math.max(1, peak * 44)} style={{ stroke: i / 180 <= position / duration ? "#153aa7" : "#809aff" }} />)}
          </svg> : null}
          {mode === "sped-up" ? <>
            <label className="effects-seek-label" htmlFor="effects-seek">Playback position <span>{timeLabel(position)} / {timeLabel(duration)}</span></label>
            <input id="effects-seek" type="range" min="0" max={duration || 1} step="0.1" value={position} disabled={!duration} onChange={e => { const at = Number(e.target.value); if (previewRef.current) previewRef.current.currentTime = at; setPosition(at); }} />
            <div className="effects-quick-controls" role="group" aria-label="Compare audio speed">
              <button type="button" aria-pressed={original} onClick={() => setOriginal(true)}>Original · 100%</button>
              <button type="button" aria-pressed={!original} onClick={() => setOriginal(false)}>Edited · {Math.round(rate * 100)}%</button>
            </div>
          </> : null}
          <audio key={previewUrl} onTimeUpdate={e => { const audio = e.currentTarget; setPosition(audio.currentTime); if (trimEnd > 0 && audio.currentTime >= trimEnd) { audio.pause(); audio.currentTime = trimStart; } }} onSeeking={e => { if (e.currentTarget.currentTime < trimStart) e.currentTarget.currentTime = trimStart; }} ref={previewRef} onPlay={() => { flushRef.current("play"); if (previewRef.current && previewRef.current.currentTime < trimStart) previewRef.current.currentTime = trimStart; void previewContext.current?.resume(); }} controls src={previewUrl} preload="metadata" aria-label="Live audio effect preview"
            onLoadedMetadata={() => { if (previewRef.current) { previewRef.current.preservesPitch = false; previewRef.current.playbackRate = original ? 1 : rate; } }} />
          <p>{mode === "nightcore" ? "Press play, then adjust speed, volume, bass and reverb in real time. Pitch rises with speed; a light brightness boost is included." : mode === "slowed-reverb" ? "Press play, then adjust the slower speed and reverb mix while listening." : "Press play, then move the speed slider to hear changes immediately."}</p>
        </div> : null}
        <div className="effects-settings">
          <fieldset className="audio-settings-fields" disabled={busy}>
          <span className="effects-step">02 / SETTINGS</span>
          <h2>{keyChange ? "Choose your keys" : presets[mode].heading}</h2>
          {keyChange ? <>
            <a className="quiet-link" href="/key-finder/">Need the original key?</a>
            <div className="key-pair">
              <label>Original key
                <select value={fromKey} onChange={e => { setFromKey(Number(e.target.value)); clearResult(); }}>
                  {notes.map((note, i) => <option key={note} value={i}>{note}</option>)}
                </select>
              </label>
              <label>Target key
                <select value={toKey} onChange={e => { setToKey(Number(e.target.value)); clearResult(); }}>
                  {notes.map((note, i) => <option key={note} value={i}>{note}</option>)}
                </select>
              </label>
            </div>
            <p>Open a worked example in a new tab. Try <a href="/transpose-c-to-d/" target="_blank" rel="noopener">C major to D major</a> or <a href="/transpose-a-minor-to-g-minor/" target="_blank" rel="noopener">A minor to G minor</a>.</p>
            <div className="effects-quick-controls" role="group" aria-label="Transpose direction">
              <button type="button" aria-pressed={!down} onClick={() => { setDown(false); clearResult(); }}>Up +{up}</button>
              <button type="button" aria-pressed={down} onClick={() => { setDown(true); clearResult(); }}>Down {up ? up - 12 : 0}</button>
            </div>
            <p role="status">{up ? `${notes[fromKey]} → ${notes[toKey]} · ${semitones > 0 ? "+" : ""}${semitones} semitones` : "Same key · No pitch change"}. Tempo and major or minor mode stay the same.</p>
          </> : mode !== "pitch" ? <>
            <label htmlFor="effects-rate">Speed <strong>{mode === "sped-up" ? `${Math.round(rate * 100)}%` : `${rate.toFixed(2)}×`}</strong></label>
            <input id="effects-rate" type="range" min={mode === "speed" || mode === "slowed-reverb" ? "0.5" : hasLivePreview ? "1.05" : "0.5"} max={mode === "speed" ? "2" : mode === "slowed-reverb" ? "0.95" : hasLivePreview ? "1.5" : "2"} step="0.01" value={rate} disabled={busy}
              onChange={(event) => { setRate(Number(event.target.value)); setOriginal(false); if (!invalidFile) clearResult(); }} />
            {mode === "sped-up" ? <div className="effects-speed-scale"><span>Gentle · 105%</span><span>Fast · 150%</span></div> : null}
          </> : mode === "pitch" ? <>
            <label htmlFor="effects-pitch">Pitch <strong>{semitones > 0 ? "+" : ""}{semitones} semitones</strong></label>
            <input id="effects-pitch" type="range" min="-12" max="12" step="0.1" value={semitones} disabled={busy}
              onChange={(event) => { setSemitones(Number(event.target.value)); clearResult(); }} />
          </> : null}
          {mode === "pitch" && !keyChange ? <>
            <div className="effects-speed-scale"><span>Lower · −12</span><span>Higher · +12</span></div>
            <div className="effects-quick-controls" role="group" aria-label="Adjust pitch">
              <button type="button" onClick={() => { setSemitones(v => Math.max(-12, Math.round((v - 1) * 10) / 10)); clearResult(); }}>−1 semitone</button>
              <button type="button" onClick={() => { setSemitones(0); clearResult(); }}>Reset · 0</button>
              <button type="button" onClick={() => { setSemitones(v => Math.min(12, Math.round((v + 1) * 10) / 10)); clearResult(); }}>+1 semitone</button>
            </div>
            <p>Original speed and duration. Drag for 0.1-semitone tuning, or use the buttons for whole steps.</p>
          </> : null}
          {mode === "speed" ? <>
            <div className="effects-speed-scale"><span>Slower · 0.5×</span><span>Faster · 2×</span></div>
            <div className="effects-quick-controls" role="group" aria-label="Common playback speeds">
              {[0.75, 1, 1.25, 1.5].map(value => <button key={value} type="button" aria-pressed={rate === value} onClick={() => { setRate(value); clearResult(); }}>{value}×</button>)}
              <button type="button" onClick={resetSettings}>Reset</button>
            </div>
            <label className="speed-pitch-toggle" htmlFor="speed-keep-pitch"><span>Keep the pitch</span><input id="speed-keep-pitch" type="checkbox" role="switch" checked={keepPitch} onChange={e => { setKeepPitch(e.target.checked); clearResult(); }} /></label>
            <p>{keepPitch ? "Original key, different tempo." : "Tape mode: pitch falls when slowed and rises when sped up."}</p>
            {duration > 0 ? <p className="speed-duration">Original {timeLabel(duration)} → Export about {timeLabel(Math.max(0, (trimEnd || duration) - trimStart) / rate)}</p> : null}
          </> : null}
          {mode === "slowed-reverb" ? <div className="nightcore-controls">
            <label htmlFor="slowed-room">Reverb mix <strong>{Math.round(room * 100)}%</strong></label>
            <input id="slowed-room" type="range" min="0" max="0.5" step="0.01" value={room} disabled={busy} onChange={e => { setRoom(Number(e.target.value)); clearResult(); }} />
            <label htmlFor="slowed-volume">Output volume <strong>{Math.round(volume * 100)}%</strong></label>
            <input id="slowed-volume" type="range" min="0" max="1" step="0.01" value={volume} disabled={busy} onChange={e => { setVolume(Number(e.target.value)); clearResult(); }} />
            <div className="effects-quick-controls" role="group" aria-label="Slowed + Reverb presets">
              {([[0.9, 0.15, "Subtle 90%"], [0.8, 0.28, "Classic 80%"], [0.7, 0.4, "Deep 70%"], [0.6, 0.45, "Night 60%"]] as const).map(([presetRate, presetRoom, presetLabel]) => (
                <button key={presetLabel} type="button" disabled={busy} aria-pressed={rate === presetRate && room === presetRoom}
                  onClick={() => { setRate(presetRate); setRoom(presetRoom); setVolume(1); setOriginal(false); if (!invalidFile) clearResult(); }}>{presetLabel}</button>
              ))}
              <button type="button" disabled={busy} onClick={() => { setRate(0.8); setRoom(0.28); setVolume(1); if (!invalidFile) clearResult(); }}>Reset effect</button>
            </div>
            {duration > 0 ? <p>Original {timeLabel(duration)} · Export about {timeLabel(duration / rate + 2.2)}</p> : null}
            <p>Lower speed also lowers pitch. A soft low-pass filter rounds the highs; reverb adds a 2.2-second tail.</p>
          </div> : null}
          {mode === "nightcore" ? <div className="nightcore-controls">
            <label htmlFor="nightcore-volume">Volume <strong>{Math.round(volume * 100)}%</strong></label>
            <input id="nightcore-volume" type="range" min="0" max="1" step="0.01" value={volume} disabled={busy} onChange={e => { setVolume(Number(e.target.value)); clearResult(); }} />
            <label htmlFor="nightcore-bass">Bass boost <strong>{bass} dB</strong></label>
            <input id="nightcore-bass" type="range" min="0" max="6" step="0.5" value={bass} disabled={busy} onChange={e => { setBass(Number(e.target.value)); clearResult(); }} />
            <label htmlFor="nightcore-room">Reverb mix <strong>{Math.round(room * 100)}%</strong></label>
            <input id="nightcore-room" type="range" min="0" max="0.5" step="0.01" value={room} disabled={busy} onChange={e => { setRoom(Number(e.target.value)); clearResult(); }} />
            <p>Start playback, then shape your sound. Reverb adds a 2.2-second tail to the export. If bass sounds distorted, lower volume or bass boost.</p>
          </div> : null}
          {mode === "sped-up" ? <>
            <div className="effects-quick-controls" role="group" aria-label="Speed presets">
              {[1.1, 1.25, 1.5].map(value => <button type="button" key={value} disabled={busy} aria-pressed={rate === value} onClick={() => { setRate(value); setOriginal(false); if (!invalidFile) clearResult(); }}>{Math.round(value * 100)}%</button>)}
              <button type="button" disabled={busy} onClick={() => { setRate(1.25); setOriginal(false); if (!invalidFile) clearResult(); }} aria-label="Reset speed to 125%">Reset</button>
            </div>
            {duration > 0 ? <p>Original: {timeLabel(duration)} · Estimated export: {timeLabel(duration / rate)}. Export always uses {Math.round(rate * 100)}%, even while comparing the original.</p> : null}
            {reading ? <p role="status">Reading audio and building waveform…</p> : null}
          </> : null}
          {mode !== "speed" && !keyChange ? <p>{presets[mode].detail}</p> : null}
          <details open={stretchMode ? true : undefined} className="audio-export-options"><summary>Export format &amp; trim · {format === "wav" ? "WAV" : format === "mp3-320" ? "MP3 320 kbps" : "MP3 128 kbps"}</summary>
            <label htmlFor="audio-format">Export format</label>
            <select id="audio-format" value={format} onChange={e => { setFormat(e.target.value as ExportFormat); clearResult(); }}>
              <option value="mp3-128">MP3 · 128 kbps</option><option value="mp3-320">MP3 · 320 kbps</option><option value="wav">WAV · PCM 16-bit</option>
            </select>
            {mode !== "speed" && !keyChange ? <p>New features are free to test.</p> : null}
            {duration > 0 ? <p>Estimated size: {((format === "wav" ? decodedRate * 2 * 2 : format === "mp3-320" ? 40000 : 16000) * ((Math.max(0, (trimEnd || duration) - trimStart)) / (mode === "pitch" ? 1 : rate) + ((mode === "nightcore" || mode === "slowed-reverb") && room > 0 ? 2.2 : 0)) / 1048576).toFixed(1)} MB</p> : null}
            <details className="audio-trim" hidden={mode === "speed" && !file}><summary>Trim a section (optional)</summary>
              <label htmlFor="trim-start">Trim start (seconds)</label><input id="trim-start" type="number" min="0" max={duration || undefined} step="0.1" value={trimStart} onChange={e => { setTrimStart(Number(e.target.value)); clearResult(); }} />
              <label htmlFor="trim-end">Trim end (seconds; 0 = full track)</label><input id="trim-end" type="number" min="0" max={duration || undefined} step="0.1" value={trimEnd} onChange={e => { setTrimEnd(Number(e.target.value)); clearResult(); }} />
            </details>
            {mode !== "speed" && !keyChange ? <button type="button" onClick={resetSettings}>Reset effect settings</button> : null}
          </details>
          </fieldset>
          <button className="effects-render" type="button" disabled={!file || busy || invalidFile || reading} onClick={runEffect}>
            {busy ? `${phase} · ${progress}%` : `Create ${format === "wav" ? "WAV" : "MP3"}`}
          </button>
          {busy ? <button type="button" onClick={cancel}>Cancel processing</button> : null}
          <p role="status">{busy ? `${phase}${phase === "Encoding MP3" ? ` · ${progress}%` : "…"}` : phase}</p>
          {mode === "pitch" ? <p>Start with small changes and listen for artifacts before downloading.</p> : null}
          {error ? <div className="effects-error-block" role="alert">
            <p className="effects-error">{error}</p>
            <button className="effects-retry" type="button" onClick={() => {
              setError("");
              if (invalidFile || !file) { setInvalidFile(false); setFile(null); document.getElementById("effects-file")?.click(); return; }
              void runEffect();
            }}>Try again</button>
          </div> : null}
        </div>
      </div>
      <div className="effects-result" aria-live="polite" hidden={hasLivePreview && !resultUrl}>
        <div>
          <span className="effects-step">03 / LISTEN & KEEP</span>
          <h2>Your version, ready when you are.</h2>
          <p>{resultUrl ? "Listen before downloading your finished audio." : "Your finished audio will appear here after processing."}</p>
        </div>
        {resultUrl ? (
          <div className="effects-result-actions">
            <audio controls src={resultUrl} aria-label="Preview edited audio" />
            <a href={resultUrl} download={finished?.name || "audio.mp3"}
              onClick={() => { flushRef.current("download"); reportEvent("export", { tool: keyChange ? "song-key-changer" : mode, format: finished?.format || "mp3" }); reportEvent("audio_effect_download", { mode }); }}>Download {finished?.format === "wav" ? "WAV" : "MP3"}</a>
          </div>
        ) : null}
      </div>
      <section className="audio-batch" aria-label="Batch processing">
        <h2>Batch exports</h2><p>Up to 10 files, processed one at a time with current settings and format. Batch exports use each whole track; single-track trimming does not apply.</p>
        <input aria-label="Select batch audio files" type="file" multiple accept="audio/*,.mp3,.wav,.m4a,.ogg" disabled={busy} onChange={e => {
          const files = Array.from(e.target.files || []);
          if (files.length > 10) { setError("Choose up to 10 batch files."); return; }
          if (new Set(files.map(f => f.name)).size !== files.length) { setError("Batch filenames must be unique. Rename duplicate files first."); return; }
          setQueue(files); setBatch(Object.fromEntries(files.map(f => [f.name, { state: "waiting" }])));
        }} />
        <button type="button" disabled={busy || !queue.length} onClick={() => void runBatch()}>Process batch</button>
        <button type="button" disabled={busy || !queue.some(f => batch[f.name]?.state === "failed" || batch[f.name]?.state === "cancelled")} onClick={() => void runBatch(queue.filter(f => ["failed", "cancelled"].includes(batch[f.name]?.state)))}>Retry failed / cancelled</button>
        <ul>{queue.map(input => <li key={input.name}><strong>{input.name}</strong><span>{batch[input.name]?.state} {batch[input.name]?.error}</span>{batch[input.name]?.result ? <button type="button" onClick={() => { const r = batch[input.name].result!; downloadBlob(r.blob, r.name); }}>Download</button> : null}</li>)}</ul>
        <button type="button" disabled={busy || zipBusy || !Object.values(batch).some(row => row.result)} onClick={() => void (async () => {
          setZipBusy(true);
          try {
            const { zip } = await import("fflate"); const files: Record<string, Uint8Array> = {};
            for (const [index, row] of Object.values(batch).entries()) if (row.result) files[`${index + 1}-${row.result.name}`] = new Uint8Array(await row.result.blob.arrayBuffer());
            const bytes = await new Promise<Uint8Array>((resolve, reject) => zip(files, { level: 0 }, (error, data) => error ? reject(error) : resolve(data)));
            downloadBlob(new Blob([new Uint8Array(bytes)], { type: "application/zip" }), "voicetosong-batch.zip");
          } catch { setError("Could not make ZIP. Download finished files individually; ZIP needs extra memory."); } finally { setZipBusy(false); }
        })()}>{zipBusy ? "Building ZIP…" : "Download finished files as ZIP"}</button>
      </section>
      {!keyChange && <AudioLocalLibrary mode={mode} settings={currentSettings} apply={applySettings} result={finished} />}
    </section>
  );
}

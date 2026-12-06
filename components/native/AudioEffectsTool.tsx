"use client";

import { useEffect, useRef, useState } from "react";
import { encodeAudio, type ExportFormat } from "@/lib/audio/exports";
import { localStore, type SavedPreset, type LibraryItem, type EffectSettings } from "@/lib/audio/local-store";
import SpeedLivePreview from "./SpeedLivePreview";
import { renderSpeed, renderPitch } from "@/lib/audio/speed-engine";
import AudioProAccess, { useAudioPro } from "./AudioProAccess";
import AudioLocalLibrary from "./AudioLocalLibrary";
import { peakProtection } from "@/lib/audio/peak-protection.mjs";
import { reportEvent } from "@/lib/events";

export type EffectMode = "sped-up" | "nightcore" | "slowed-reverb" | "speed" | "pitch";

const presets = {
  "sped-up": { rate: 1.25, filename: "sped-up", heading: "More pace. More energy.", detail: "Speed and pitch rise together." },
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
  if (mode === "nightcore" || mode === "slowed-reverb") master.connect(peakProtection(context)).connect(context.destination);
  else master.connect(context.destination);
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

export default function AudioEffectsTool({ mode }: { mode: EffectMode }) {
  const pro = useAudioPro();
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
  const [semitones, setSemitones] = useState(0);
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
  const decodeRequest = useRef(0);
  const decodeLock = useRef(false);
  const [phase, setPhase] = useState("");
  const [format, setFormat] = useState<ExportFormat>("mp3-128");
  const [trimStart, setTrimStart] = useState(0);
  const [trimEnd, setTrimEnd] = useState(0);
  const [finished, setFinished] = useState<Omit<LibraryItem, "id" | "version" | "createdAt"> | null>(null);
  const controller = useRef<AbortController | null>(null);
  const [queue, setQueue] = useState<File[]>([]);
  const [batch, setBatch] = useState<Record<string, { state: string; error?: string; result?: Omit<LibraryItem, "id" | "version" | "createdAt"> }>>({});
  const [batchOptions, setBatchOptions] = useState<Record<string, { settings: EffectSettings; format: ExportFormat }>>({});
  const [loop, setLoop] = useState(false);
  const [zipBusy, setZipBusy] = useState(false);
  useEffect(() => () => { controller.current?.abort(); }, []);

  const timeLabel = (seconds: number) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, "0")}`;
  const [peaks, setPeaks] = useState<number[]>([]);

  useEffect(() => {
    if (!file) { decodeRequest.current++; decodeLock.current = false; setPreviewUrl(null); setPeaks([]); setDuration(0); setDecodedBuffer(null); setReading(false); return; }
    const url = URL.createObjectURL(file);
    const request = ++decodeRequest.current;
    let cancelled = false;
    setPreviewUrl(url);
    setPeaks([]); setDuration(0); setDecodedBuffer(null); setPosition(0); setOriginal(false); setReading(true);
    const context = new AudioContext();
    void file.arrayBuffer().then((data) => context.decodeAudioData(data)).then((buffer) => {
      if (cancelled || request !== decodeRequest.current) return;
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
    }).catch(() => { if (!cancelled && request === decodeRequest.current) { setInvalidFile(true); setPreviewUrl(null); setError("This file could not be decoded. Try an MP3 or WAV."); } })
      .finally(() => { if (!cancelled && request === decodeRequest.current) { decodeLock.current = false; setReading(false); } void context.close(); });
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
    master.connect(peakProtection(context)).connect(context.destination);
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
    void localStore<SavedPreset>("presets", "list").then(rows => {
      const saved = rows.find(row => row.mode === mode && row.isDefault);
      if (saved && !stopped) { const v = saved.settings; setRate(v.rate); setVolume(v.volume); setBass(v.bass); setRoom(v.room); setSemitones(v.semitones); setKeepPitch(v.keepPitch ?? true); }
    }).catch(() => {});

    if (resultRef.current) URL.revokeObjectURL(resultRef.current);
    resultRef.current = null;
    setResultUrl(null);
    return () => { stopped = true; };
  }, [mode]);

  const clearResult = () => {
    if (resultRef.current) URL.revokeObjectURL(resultRef.current);
    resultRef.current = null;
    setResultUrl(null); setFinished(null);
    setError("");
  };

  const currentSettings: EffectSettings = { rate, volume, bass, room, semitones, ...(mode === "speed" ? { keepPitch } : {}) };
  const applySettings = (value: EffectSettings) => {
    if (busy) return;
    setRate(value.rate); setVolume(value.volume); setBass(value.bass); setRoom(value.room); setSemitones(value.semitones); setKeepPitch(value.keepPitch ?? true);
    setOriginal(false); clearResult();
  };
  const resetSettings = () => applySettings({ rate: presets[mode].rate, volume: mode === "slowed-reverb" ? 1 : 0.8, bass: 0, room: mode === "slowed-reverb" ? 0.28 : 0, semitones: 0, keepPitch: true });
  const cancel = () => {
    controller.current?.abort(); setPhase("Cancelled. Any non-interruptible browser render is finishing in the background.");
    setProgress(0);
  };
  const processFile = async (input: File, signal: AbortSignal, full = false, job = { settings: currentSettings, format }) => {
    const { rate, volume, bass, room, semitones } = job.settings;
    const keepPitch = job.settings.keepPitch ?? true;
    const outputFormat = job.format;
    if (input.size >= 30_000_000) throw new Error("Please use a file under 30 MB.");
    setPhase("Reading audio"); setProgress(0);
    const context = new AudioContext();
    let decoded: AudioBuffer;
    try { decoded = await context.decodeAudioData(await input.arrayBuffer()); } finally { void context.close(); }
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
    signal.throwIfAborted(); setPhase(outputFormat === "wav" ? "Writing WAV" : "Encoding MP3");
    const blob = await encodeAudio(processed, outputFormat, signal, setProgress);
    signal.throwIfAborted();
    const ext = outputFormat === "wav" ? "wav" : "mp3";
    const name = `${input.name.replace(/\.[^.]+$/, "")}-${presets[mode].filename}-${mode === "pitch" ? `${semitones}st` : `${Math.round(rate * 100)}pct${mode === "speed" ? keepPitch ? "-keep-pitch" : "-tape" : ""}`}.${ext}`;
    return { blob, name, duration: processed.duration, format: outputFormat, mode, settings: job.settings };
  };
  const runEffect = async () => {
    if (format !== "mp3-128" && !pro.allowed) { setError("PRO access is required for this export format. MP3 128 kbps remains free."); return; }
    if (!file || busy || invalidFile || reading) return;
    clearResult(); setFinished(null); setBusy(true);
    const active = new AbortController(); controller.current = active;
    try {
      const result = await processFile(file, active.signal);
      if (controller.current !== active) return;
      const url = URL.createObjectURL(result.blob); resultRef.current = url; setResultUrl(url); setFinished(result);
      setProgress(100); setPhase("Ready to download");
      reportEvent("audio_effect_render", { mode, format });
    } catch (cause) {
      if (!active.signal.aborted) setError(cause instanceof Error ? cause.message : "Audio processing failed. Try a shorter MP3 or WAV.");
    } finally { if (controller.current === active) { controller.current = null; setBusy(false); } }
  };
  const runBatch = async (selected = queue) => {
    if (busy || !selected.length || !pro.allowed) return;
    setBusy(true); const active = new AbortController(); controller.current = active;
    for (let i = 0; i < selected.length; i++) {
      if (active.signal.aborted) break;
      const input = selected[i];
      setBatch(rows => ({ ...rows, [input.name]: { state: "processing" } }));
      try {
        const result = await processFile(input, active.signal, true, batchOptions[input.name] ?? { settings: currentSettings, format });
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
    if (!next || busy || decodeLock.current) return;
    decodeLock.current = true;
    clearResult(); setInvalidFile(false); setPhase(""); setTrimStart(0); setTrimEnd(0); setLoop(false);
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
          <input id="effects-file" type="file" accept="audio/*,.mp3,.wav,.m4a,.ogg" disabled={busy}
            onChange={e => { selectFile(e.target.files?.[0] ?? null); e.target.value = ""; }} />
          <label className="effects-file-button" htmlFor="effects-file">{stretchMode && file ? "Change file" : "Choose audio file"}</label>
          <span className="effects-file-name">{file ? <><strong>{file.name}</strong>{stretchMode ? <span>{reading ? "Reading audio…" : `${timeLabel(duration)} · ${(file.size / 1048576).toFixed(1)} MB`}</span> : null}</> : `MP3, WAV, M4A or OGG · up to ${maxMinutes} minutes / 30 MB`}</span>
        </div>
        {stretchMode ? <div className="speed-preview-slot">
          {decodedBuffer && previewUrl ? <SpeedLivePreview key={previewUrl} buffer={decodedBuffer} sourceUrl={previewUrl} rate={mode === "pitch" ? 1 : rate} keepPitch={keepPitch} pitch={mode === "pitch" ? semitones : undefined} start={trimStart} end={trimEnd} peaks={peaks} busy={busy} loop={loop} /> : <div className="speed-preview-placeholder"><strong>Hear the change as you adjust</strong><p>Choose or drop an audio file. Your live preview and original player appear here.</p></div>}
        </div> : previewUrl ? <div className="effects-live-preview">
          <div className="effects-preview-heading"><strong>Live audio preview</strong><span>{original && mode === "sped-up" ? "Original · 100%" : `${Math.round(rate * 100)}% speed`}</span></div>
          {peaks.length ? <svg viewBox="0 0 720 96" role="img" aria-label="Audio waveform; use the playback position slider below for keyboard seeking" onClick={event => { if (!previewRef.current || !duration) return; const rect = event.currentTarget.getBoundingClientRect(); const at = Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width)) * duration; previewRef.current.currentTime = at; setPosition(at); }}>
            <rect x={trimStart / duration * 720} y="0" width={Math.max(0, ((trimEnd || duration) - trimStart) / duration * 720)} height="96" fill="#245bff" opacity="0.08" />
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
          <audio key={previewUrl} onTimeUpdate={e => { const audio = e.currentTarget; setPosition(audio.currentTime); if (trimEnd > 0 && audio.currentTime >= trimEnd) { if (!loop) audio.pause(); audio.currentTime = trimStart; } }} onSeeking={e => { if (e.currentTarget.currentTime < trimStart) e.currentTarget.currentTime = trimStart; }} ref={previewRef} onPlay={() => { if (previewRef.current && previewRef.current.currentTime < trimStart) previewRef.current.currentTime = trimStart; void previewContext.current?.resume(); }} loop={loop && trimEnd === 0} controls src={previewUrl} preload="metadata" aria-label="Live audio effect preview"
            onLoadedMetadata={() => { if (previewRef.current) { previewRef.current.preservesPitch = false; previewRef.current.playbackRate = original ? 1 : rate; } }} />
          <p>{mode === "nightcore" ? "Press play, then adjust speed, volume, bass and reverb in real time. Pitch rises with speed; a light brightness boost is included." : mode === "slowed-reverb" ? "Press play, then adjust the slower speed and reverb mix while listening." : "Press play, then move the speed slider to hear changes immediately. Speed and pitch rise together."}</p>
        </div> : null}
        <div className="effects-settings">
          {pro.allowed && duration > 0 ? <div className="audio-range-editor" role="group" aria-label="Select audio section">
            <strong>Selected section · {timeLabel(trimStart)}–{timeLabel(trimEnd || duration)}</strong>
            <label htmlFor="range-start">Start</label>
            <input id="range-start" aria-label="Section start" type="range" min="0" max={Math.max(0, (trimEnd || duration) - 0.1)} step="0.1" value={trimStart} disabled={busy} onChange={e => { setTrimStart(Number(e.target.value)); clearResult(); }} />
            <label htmlFor="range-end">End</label>
            <input id="range-end" aria-label="Section end" type="range" min={Math.min(duration, trimStart + 0.1)} max={duration} step="0.1" value={trimEnd || duration} disabled={busy} onChange={e => { setTrimEnd(Number(e.target.value)); clearResult(); }} />
            <label><input id="section-loop" type="checkbox" checked={loop} disabled={busy} onChange={e => setLoop(e.target.checked)} /> Loop selected section while listening</label>
            <button type="button" disabled={busy} onClick={() => { setTrimStart(0); setTrimEnd(0); setLoop(false); clearResult(); }}>Use whole track</button>
            <p>Selection uses original track time and applies to single-file export. Batch exports use whole tracks.</p>
          </div> : null}
          <fieldset className="audio-settings-fields" disabled={busy}>
          <span className="effects-step">02 / SETTINGS</span>
          <h2>{presets[mode].heading}</h2>
          {mode !== "pitch" ? <>
            <label htmlFor="effects-rate">Speed <strong>{mode === "sped-up" ? `${Math.round(rate * 100)}%` : `${rate.toFixed(2)}×`}</strong></label>
            <input id="effects-rate" type="range" min={mode === "speed" || mode === "slowed-reverb" ? "0.5" : hasLivePreview ? "1.05" : "0.5"} max={mode === "speed" ? "2" : mode === "slowed-reverb" ? "0.95" : hasLivePreview ? "1.5" : "2"} step="0.01" value={rate} disabled={busy}
              onChange={(event) => { setRate(Number(event.target.value)); setOriginal(false); if (!invalidFile) clearResult(); }} />
            {mode === "sped-up" ? <div className="effects-speed-scale"><span>Gentle · 105%</span><span>Fast · 150%</span></div> : null}
          </> : mode === "pitch" ? <>
            <label htmlFor="effects-pitch">Pitch <strong>{semitones > 0 ? "+" : ""}{semitones} semitones</strong></label>
            <input id="effects-pitch" type="range" min="-12" max="12" step="0.1" value={semitones} disabled={busy}
              onChange={(event) => { setSemitones(Number(event.target.value)); clearResult(); }} />
          </> : null}
          {mode === "pitch" ? <>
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
            <div className="effects-quick-controls"><button type="button" disabled={busy} onClick={() => { setRate(0.8); setRoom(0.28); setVolume(1); if (!invalidFile) clearResult(); }}>Reset effect</button></div>
            {duration > 0 ? <p>Original {timeLabel(duration)} · Export about {timeLabel(duration / rate + 2.2)}</p> : null}
            <p>Lower speed also lowers pitch. A soft low-pass filter rounds the highs. Reverb above zero adds a 2.2-second tail; preview and export include soft peak protection.</p>
          </div> : null}
          {mode === "nightcore" ? <div className="nightcore-controls">
            <label htmlFor="nightcore-volume">Volume <strong>{Math.round(volume * 100)}%</strong></label>
            <input id="nightcore-volume" type="range" min="0" max="1" step="0.01" value={volume} disabled={busy} onChange={e => { setVolume(Number(e.target.value)); clearResult(); }} />
            <label htmlFor="nightcore-bass">Bass boost <strong>{bass} dB</strong></label>
            <input id="nightcore-bass" type="range" min="0" max="6" step="0.5" value={bass} disabled={busy} onChange={e => { setBass(Number(e.target.value)); clearResult(); }} />
            <label htmlFor="nightcore-room">Reverb mix <strong>{Math.round(room * 100)}%</strong></label>
            <input id="nightcore-room" type="range" min="0" max="0.5" step="0.01" value={room} disabled={busy} onChange={e => { setRoom(Number(e.target.value)); clearResult(); }} />
            <p>Start playback, then shape your sound. Reverb adds a 2.2-second tail to the export. Soft peak protection is applied to preview and export. If bass sounds saturated, lower volume or bass boost.</p>
          </div> : null}
          {mode === "sped-up" ? <>
            <div className="effects-quick-controls" role="group" aria-label="Speed presets">
              {[1.1, 1.25, 1.5].map(value => <button type="button" key={value} disabled={busy} aria-pressed={rate === value} onClick={() => { setRate(value); setOriginal(false); if (!invalidFile) clearResult(); }}>{Math.round(value * 100)}%</button>)}
              <button type="button" disabled={busy} onClick={() => { setRate(1.25); setOriginal(false); if (!invalidFile) clearResult(); }} aria-label="Reset speed to 125%">Reset</button>
            </div>
            {duration > 0 ? <p>Original: {timeLabel(duration)} · Estimated export: {timeLabel(duration / rate)}. Export always uses {Math.round(rate * 100)}%, even while comparing the original.</p> : null}
            {reading ? <p role="status">Reading audio and building waveform…</p> : null}
          </> : null}
          {mode !== "speed" ? <p>{presets[mode].detail}</p> : null}
          <details open={stretchMode ? true : undefined} className="audio-export-options"><summary>Export format &amp; trim · {format === "wav" ? "WAV" : format === "mp3-320" ? "MP3 320 kbps" : "MP3 128 kbps"}</summary>
            <label htmlFor="audio-format">Export format</label>
            <select id="audio-format" value={format} onChange={e => { setFormat(e.target.value as ExportFormat); clearResult(); }}>
              <option value="mp3-128">MP3 · 128 kbps</option><option disabled={!pro.allowed} value="mp3-320">MP3 · 320 kbps</option><option disabled={!pro.allowed} value="wav">WAV · PCM 16-bit</option>
            </select>
            {mode !== "speed" ? <p>New features are free to test. Higher bitrate and WAV cannot restore quality missing from the source.</p> : null}
            {duration > 0 ? <p>Estimated size: {((format === "wav" ? decodedRate * 2 * 2 : format === "mp3-320" ? 40000 : 16000) * ((Math.max(0, (trimEnd || duration) - trimStart)) / (mode === "pitch" ? 1 : rate) + ((mode === "nightcore" || mode === "slowed-reverb") && room > 0 ? 2.2 : 0)) / 1048576).toFixed(1)} MB</p> : null}
            <details className="audio-trim" hidden={mode === "speed" && !file}><summary>Trim a section (optional)</summary>
              <label htmlFor="trim-start">Trim start (seconds)</label><input id="trim-start" type="number" min="0" max={duration || undefined} step="0.1" value={trimStart} onChange={e => { setTrimStart(Number(e.target.value)); clearResult(); }} />
              <label htmlFor="trim-end">Trim end (seconds; 0 = full track)</label><input id="trim-end" type="number" min="0" max={duration || undefined} step="0.1" value={trimEnd} onChange={e => { setTrimEnd(Number(e.target.value)); clearResult(); }} />
            </details>
            {mode !== "speed" ? <button type="button" onClick={resetSettings}>Reset effect settings</button> : null}
          </details>
          </fieldset>
          <button className="effects-render" type="button" disabled={!file || busy || invalidFile || reading} onClick={runEffect}>
            {busy ? `${phase}${phase === "Encoding MP3" ? ` · ${progress}%` : "…"}` : `Create ${format === "wav" ? "WAV" : "MP3"}`}
          </button>
          {busy ? <button type="button" onClick={cancel}>Cancel processing</button> : null}
          <p role="status">{busy ? `${phase}${phase === "Encoding MP3" ? ` · ${progress}%` : "…"}` : phase}</p>
          {mode === "pitch" ? <p>Preview and export shift pitch at the original speed. Start with small changes and listen for artifacts before downloading.</p> : null}
          {error ? <p className="effects-error" role="alert">{error}</p> : null}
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
              onClick={() => reportEvent("audio_effect_download", { mode })}>Download {finished?.format === "wav" ? "WAV" : "MP3"}</a>
          </div>
        ) : null}
      </div>
      <section className="audio-batch" aria-label="Batch processing">
        <h2>Batch exports</h2><p>Up to 10 files, processed one at a time. Each file keeps the settings and format captured when added. Adjust the editor, then apply its settings to an individual file below. Batch exports use whole tracks; single-track trimming does not apply.</p>
        <input aria-label="Select batch audio files" type="file" multiple accept="audio/*,.mp3,.wav,.m4a,.ogg" disabled={busy} onChange={e => {
          const files = Array.from(e.target.files || []);
          if (files.length > 10) { setError("Choose up to 10 batch files."); return; }
          if (new Set(files.map(f => f.name)).size !== files.length) { setError("Batch filenames must be unique. Rename duplicate files first."); return; }
          setQueue(files); setBatchOptions(Object.fromEntries(files.map(f => [f.name, { settings: { ...currentSettings }, format }]))); setBatch(Object.fromEntries(files.map(f => [f.name, { state: "waiting" }])));
        }} />
        <button type="button" disabled={!pro.allowed || busy || !queue.length} onClick={() => void runBatch()}>Process batch</button>
        <button type="button" disabled={!pro.allowed || busy || !queue.some(f => batch[f.name]?.state === "failed" || batch[f.name]?.state === "cancelled")} onClick={() => void runBatch(queue.filter(f => ["failed", "cancelled"].includes(batch[f.name]?.state)))}>Retry failed / cancelled</button>
        <ul>{queue.map(input => <li key={input.name}><strong>{input.name}</strong><span>{mode === "pitch" ? `${batchOptions[input.name]?.settings.semitones ?? 0} semitones` : `${(batchOptions[input.name]?.settings.rate ?? presets[mode].rate).toFixed(2)}×`}{mode === "speed" ? batchOptions[input.name]?.settings.keepPitch ? " · keep pitch" : " · tape" : ""} · {batchOptions[input.name]?.format || format}</span><button type="button" disabled={busy} onClick={() => { setBatchOptions(rows => ({ ...rows, [input.name]: { settings: { ...currentSettings }, format } })); setBatch(rows => ({ ...rows, [input.name]: { state: "waiting" } })); }}>Use editor settings</button><button type="button" disabled={busy} onClick={() => { const options = batchOptions[input.name]; if (options) { applySettings(options.settings); setFormat(options.format); } }}>Load settings into editor</button><span>{batch[input.name]?.state} {batch[input.name]?.error}</span>{batch[input.name]?.result ? <button type="button" onClick={() => { const r = batch[input.name].result!; downloadBlob(r.blob, r.name); }}>Download</button> : null}</li>)}</ul>
        <button type="button" disabled={!pro.allowed || busy || zipBusy || !Object.values(batch).some(row => row.result)} onClick={() => void (async () => {
          setZipBusy(true);
          try {
            const { zip } = await import("fflate"); const files: Record<string, Uint8Array> = {};
            for (const [index, row] of Object.values(batch).entries()) if (row.result) files[`${index + 1}-${row.result.name}`] = new Uint8Array(await row.result.blob.arrayBuffer());
            const bytes = await new Promise<Uint8Array>((resolve, reject) => zip(files, { level: 0 }, (error, data) => error ? reject(error) : resolve(data)));
            downloadBlob(new Blob([new Uint8Array(bytes)], { type: "application/zip" }), "voicetosong-batch.zip");
          } catch { setError("Could not make ZIP. Download finished files individually; ZIP needs extra memory."); } finally { setZipBusy(false); }
        })()}>{zipBusy ? "Building ZIP…" : "Download finished files as ZIP"}</button>
      </section>
      <AudioProAccess state={pro} />
      <AudioLocalLibrary advanced={pro.allowed} mode={mode} settings={currentSettings} apply={applySettings} result={finished} />
    </section>
  );
}

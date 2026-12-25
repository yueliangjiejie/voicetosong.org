"use client";
import { encodeMp3, encodeVoiceMp3, isSilent } from "@/lib/encode-mp3";
import { melody, type Lead } from "@/lib/audio/melody";
import { takeLogin, watchSignIn } from "@/components/AccountArea";
import { AppHook } from "@/components/native/AppHook";
import { mayReport } from "@/lib/shipsite-events";
import { reportEvent } from "@/lib/events";

import { useCallback, useEffect, useRef, useState } from "react";
import { uiStringsFor } from "@/lib/ui-strings";
import { BUILTIN_VOICES } from "@/lib/voices";
import type { UiStrings } from "@/lib/ui-strings";
import { renderCopy } from "./PageSections";
import MicTestDialog from "./MicTestDialog";
import { UpgradePrompt, ResultOffer } from "./UpgradePrompt";
import tiers from "@/backend/tiers.json";

type Phase = "idle" | "working" | "success" | "error";

// A press always answers visibly: the primary button keeps its working state
// (disabled, aria-busy, its working label) for at least this long, so a press
// whose request fails within a few milliseconds never flashes past and then
// reads exactly like a press that did nothing at all.
const MIN_BUSY_MS = 600;
const holdBusy = (since: number) =>
  new Promise<void>((resolve) => {
    const left = MIN_BUSY_MS - (Date.now() - since);
    if (left > 0) setTimeout(resolve, left);
    else resolve();
  });
// A suspended audio context can otherwise hold the whole mix open indefinitely.
async function timedMixStep<T>(work: Promise<T>): Promise<T> {
  let timer: number | undefined;
  try {
    return await Promise.race([work, new Promise<never>((_, reject) => {
      timer = window.setTimeout(() => reject(new Error("mix_failed")), 30_000);
    })]);
  } finally {
    window.clearTimeout(timer);
  }
}

// Takes whose normalized PCM WAV exceeds this leave as a real MP3 of the same
// selected clip (mono, smallest of 64/80/96 kbps that validates). Below it the
// WAV is already a small, proven payload — the exact bytes the existing
// checks and the cross-version resume identity rely on — and is sent as-is.
const VOICE_COMPRESS_BYTES = 2 * 1024 * 1024;
// A dropped upload is never blindly resent: every retry first asks the server
// whether the attempt already arrived, and the same compressed segment is
// resent a bounded number of times — up to two probe-first resends per press,
// four submissions per attempt in total — before the tool stops and says so.
const ATTEMPT_MAX_RESENDS = 2;
const ATTEMPT_MAX_SUBMITS = 4;
type Ticket = { cancelled: boolean; upload?: XMLHttpRequest };

// The upload itself can outlast the mix on a slow connection. Measure the
// multipart transfer, then wait for the job id before marking it accepted.
function sendTake(form: FormData, ticket: Ticket, progress: (percent: number) => void) {
  return new Promise<XMLHttpRequest>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    ticket.upload = xhr;
    xhr.open("POST", "/api/generate");
    xhr.responseType = "json";
    let timer: number;
    // Bound inactivity, not the total time of a large but advancing upload.
    const watch = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => xhr.abort(), 120_000);
    };
    xhr.upload.onprogress = e => {
      watch();
      if (e.lengthComputable && e.total) progress(Math.floor(100 * e.loaded / e.total));
    };
    xhr.upload.onload = () => { watch(); progress(100); };
    xhr.onload = () => resolve(xhr);
    xhr.onerror = xhr.onabort = () => reject(new Error("upload_interrupted"));
    xhr.onloadend = () => { window.clearTimeout(timer); delete ticket.upload; };
    xhr.send(form);
    watch();
  });
}

// The weak-network recovery probe (GET /api/generate?attempt_id=…): asks
// whether the server has already received this attempt. The server answers
// only for the current visitor's own attempt (its anonymous cookie or
// signed-in account), so a copied id can never attach to someone else's job.
// 404 simply means "nothing received — a resend is an ordinary first
// submit", and a probe that cannot reach the server proves nothing either
// way ("" as well). It creates, counts and uploads nothing.
async function probeAttempt(attempt: string, ticket: Ticket): Promise<string> {
  if (!/^[a-f0-9]{16}$/.test(attempt)) return "";
  try {
    const res = await fetch(`/api/generate?attempt_id=${attempt}`, {
      cache: "no-store",
      signal: AbortSignal.timeout(10_000),
    });
    if (ticket.cancelled) return "";
    if (!res.ok) return "";
    const body = (await res.json().catch(() => null)) as { job?: { id?: string } } | null;
    const id = String(body?.job?.id ?? "");
    return /^[a-f0-9]{8,32}$/.test(id) ? id : "";
  } catch {
    return "";
  }
}

// A send just failed: give the link a moment (the browser's online event, a
// tab return, or a short backoff) before the recovery probe, so the probe
// rides a restored connection instead of failing into the same outage.
function waitForNetwork(ticket: Ticket) {
  return new Promise<void>((resolve) => {
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", wake);
      window.removeEventListener("online", wake);
      resolve();
    };
    const wake = () => {
      if (document.visibilityState === "visible" && navigator.onLine !== false) finish();
    };
    const timer = window.setTimeout(finish, 4000);
    document.addEventListener("visibilitychange", wake);
    window.addEventListener("online", wake);
    if (ticket.cancelled) finish();
  });
}
type Wait = {
  reason: "bridge_busy" | "bridge_offline" | "bridge_rendering";
  since: string;
  waited_ms: number;
  tries: number;
  next_retry_at: string | null;
  retry_now: boolean;
  message: string;
};
// The one job this device last started (kept across a refresh).
const SAVED_JOB_KEY = "voicetosong.job";
type SavedJob = { id: string; startedAt: number; elapsedFrom?: number; take?: string; completed?: boolean; source?: "record" | "upload" | "example" };
async function takeHash(file: Blob) {
  const bytes = await crypto.subtle.digest("SHA-256", await file.arrayBuffer());
  return Array.from(new Uint8Array(bytes), b => b.toString(16).padStart(2, "0")).join("");
}
const saveJob = (job: SavedJob) => {
  try {
    localStorage.setItem(SAVED_JOB_KEY, JSON.stringify({ ...job, at: Date.now() }));
  } catch {
    /* storage off: the job still runs, only the restore is lost */
  }
};
const clearSavedJob = (onlyId?: string) => {
  try {
    if (!onlyId || JSON.parse(sessionStorage.getItem("vts.checkout.song") || "null")?.id === onlyId)
      sessionStorage.removeItem("vts.checkout.song");
    if ((!onlyId && !location.hash.startsWith("#mp3=")) || (onlyId && JSON.parse(localStorage.getItem(SAVED_JOB_KEY) || "null")?.id === onlyId))
      localStorage.removeItem(SAVED_JOB_KEY);
  } catch {
    /* nothing to clear */
  }
};
const loadSavedJob = (): SavedJob | null => {
  try {
    // Only ordinary visits use this fallback. Payment returns use their receipt exclusively.
    for (const [store, key] of [[sessionStorage, "vts.checkout.song"], [localStorage, SAVED_JOB_KEY]] as const) {
      const raw = store.getItem(key);
      if (!raw) continue;
      const j = JSON.parse(raw) as SavedJob & { at?: number };
      if (!j?.id || typeof j.id !== "string") continue;
      if (!j.at || Date.now() - j.at > 60 * 60 * 1000) {
        store.removeItem(key);
        continue;
      }
      return { id: j.id, startedAt: j.startedAt || j.at, elapsedFrom: j.elapsedFrom, take: j.take, completed: j.completed, source: j.source };
    }
    return null;
  } catch {
    return null;
  }
};
type JobView = {
  status: string;
  duration_seconds?: number;
  stage?: string;
  error?: string;
  result?: { audio_url: string; duration_seconds: number; style?: string } | null;
  waiting?: Wait | null;
  can_retry?: boolean;
  used?: { voice?: string; style?: string; voice_source?: string } | null;
};
type ApiErr = { error?: string; message?: string; allowance?: { used: number; limit: number; period: string; resets_at?: string | null } | null };
type Me = {
  signed_in?: boolean;
  email?: string;
  plan?: string;
  allowance?: { used: number; limit: number; period: string; resets_at?: string | null } | null;
  limits?: { upload_length_seconds?: number } | null;
};
type LibraryVoice = { id: string; name: string; licence?: string; available?: boolean };
type Msg = {
  kind: "error" | "info" | "notice";
  variant?: "empty" | "not_connected" | "provider" | "quota" | "offline";
  title: string;
  body?: string;
  actions?: "upgrade" | "retry";
} | null;
type VoiceFile = { sample: boolean; file: File; name: string; seconds: number; sizeMB: string; url: string };
type Result = { url: string; seconds: number; style: string; sample: boolean; used?: { voice?: string; style?: string; voice_source?: string } | null };

function clock(totalSeconds: number) {
  const s = Math.max(0, Math.round(totalSeconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}
type Dl = { state: "locked" | "busy" | "ready" | "error"; note?: string; incomplete?: boolean };

// The site's own catalogue (lib/voices.ts) is the library before the engine
// answers, so the picker always names each built-in style as synthetic. Voices
// read from a connected engine catalogue are appended by the fetch below.
const LIBRARY_FALLBACK: LibraryVoice[] = BUILTIN_VOICES.map((v) => ({
  id: v.id,
  name: v.label,
  licence: `${v.licenceLabel} · ${v.source}`,
}));

function fmtTime(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

const sleep = (ms: number) => new Promise<void>((resolve) => window.setTimeout(resolve, ms));

// Seconds of silence before the first audible sample of a take (a recording
// usually opens with a short gap), capped so a quiet take never loses its start.
function leadingSilence(buf: AudioBuffer): number {
  const floor = 0.012;
  for (let c = 0; c < buf.numberOfChannels; c += 1) {
    const data = buf.getChannelData(c);
    const step = Math.max(1, Math.floor(buf.sampleRate / 1000));
    for (let i = 0; i < data.length; i += step) {
      if (Math.abs(data[i]) > floor) return Math.min(1.5, i / buf.sampleRate);
    }
  }
  return 0;
}

async function decodeAudio(file: Blob): Promise<AudioBuffer> {
  const Ctx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctx) throw new Error("no-audio-context");
  const data = await file.arrayBuffer().catch(() => { throw new Error("read-failed"); });
  if (!data.byteLength) throw new Error("empty-file");
  const mp4 = data.byteLength >= 8 && new DataView(data).getUint32(4) === 0x66747970; // ftyp
  const ctx = new Ctx();
  try {
    return await ctx.decodeAudioData(data);
  } catch {
    if (!mp4 || typeof AudioDecoder === "undefined") throw new Error("decode-failed");
  } finally {
    void ctx.close();
  }
  try {
    const { decodeM4a } = await import("@/lib/audio/decode-m4a");
    return await decodeM4a(file);
  } catch (error) {
    if (error instanceof Error && error.message === "decoded-too-large") throw error;
    throw new Error("decode-failed");
  }
}

// Encode a decoded AudioBuffer as a real PCM16 WAV Blob: a recording or an
// upload the browser can decode is normalized to WAV before it goes to the
// server, so the server's strict WAV validation measures real bytes.
function encodeWavPcm16(buffer: AudioBuffer): Blob {
  const channels = Math.min(2, buffer.numberOfChannels);
  const rate = buffer.sampleRate;
  const frames = buffer.length;
  const bytesPerSample = 2;
  const blockAlign = channels * bytesPerSample;
  const dataBytes = frames * blockAlign;
  const out = new ArrayBuffer(44 + dataBytes);
  const view = new DataView(out);
  const writeStr = (off: number, s: string) => {
    for (let i = 0; i < s.length; i += 1) view.setUint8(off + i, s.charCodeAt(i));
  };
  writeStr(0, "RIFF");
  view.setUint32(4, 36 + dataBytes, true);
  writeStr(8, "WAVE");
  writeStr(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, channels, true);
  view.setUint32(24, rate, true);
  view.setUint32(28, rate * blockAlign, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, 16, true);
  writeStr(36, "data");
  view.setUint32(40, dataBytes, true);
  const chans: Float32Array[] = [];
  for (let c = 0; c < channels; c += 1) chans.push(buffer.getChannelData(c));
  let off = 44;
  for (let i = 0; i < frames; i += 1) {
    for (let c = 0; c < channels; c += 1) {
      let s = chans[c][i];
      s = s < -1 ? -1 : s > 1 ? 1 : s;
      view.setInt16(off, s < 0 ? s * 0x8000 : s * 0x7fff, true);
      off += 2;
    }
  }
  return new Blob([out], { type: "audio/wav" });
}

function drawWaveform(canvas: HTMLCanvasElement | null, buffer: AudioBuffer): void {
  if (!canvas) return;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const w = canvas.width;
  const h = canvas.height;
  ctx.clearRect(0, 0, w, h);
  const data = buffer.getChannelData(0);
  const bars = 88;
  const step = Math.max(1, Math.floor(data.length / bars));
  const peaks: number[] = [];
  for (let i = 0; i < bars; i += 1) {
    let peak = 0;
    const end = Math.min((i + 1) * step, data.length);
    for (let j = i * step; j < end; j += 8) {
      const v = Math.abs(data[j]);
      if (v > peak) peak = v;
    }
    peaks.push(peak);
  }
  const top = Math.max(0.02, ...peaks);
  const barW = Math.floor(w / bars);
  ctx.fillStyle = "#f2c14e";
  for (let i = 0; i < bars; i += 1) {
    const barH = Math.max(2, Math.round((peaks[i] / top) * (h - 8)));
    const x = i * barW;
    const y = Math.round((h - barH) / 2);
    ctx.fillRect(x, y, Math.max(2, barW - 2), barH);
  }
}

function newAttemptId() {
  if (typeof crypto !== "undefined" && typeof crypto.getRandomValues === "function") {
    const bytes = crypto.getRandomValues(new Uint8Array(8));
    return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
  }
  return Math.random().toString(16).slice(2, 18);
}

type TakeSource = "record" | "upload" | "example";
type LongTake = { file: File; buffer: AudioBuffer; source: TakeSource };

function ClipPicker({ take, limit, onUse, onCancel }: {
  take: LongTake; limit: number; onUse: (clip: AudioBuffer) => void; onCancel: () => void;
}) {
  const { buffer } = take;
  const [start, setStart] = useState(0);
  const [length, setLength] = useState(limit);
  const [playing, setPlaying] = useState(false);
  const [error, setError] = useState(false);
  const canvas = useRef<HTMLCanvasElement>(null);
  const player = useRef<AudioBufferSourceNode | null>(null);
  const audio = useRef<AudioContext | null>(null);
  const seconds = Math.min(length, limit, buffer.duration - start);
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    heading.current?.focus({ preventScroll: true });
    heading.current?.parentElement?.scrollIntoView({ block: "center" });
    drawWaveform(canvas.current, buffer);
    return () => { void audio.current?.close(); };
  }, [buffer]);

  function stop() {
    player.current?.stop();
    player.current = null;
    setPlaying(false);
  }
  function previewClip() {
    if (playing) return stop();
    setError(false);
    try {
      const ctx = audio.current ??= new AudioContext();
      const source = ctx.createBufferSource();
      source.buffer = buffer;
      source.connect(ctx.destination);
      source.onended = () => { if (player.current === source) stop(); };
      player.current = source;
      source.start(0, start, seconds);
      setPlaying(true);
      void ctx.resume().catch(() => { stop(); setError(true); });
    } catch { setError(true); }
  }
  function confirmClip() {
    stop();
    const offset = Math.round(start * buffer.sampleRate);
    const frames = Math.min(buffer.length - offset, Math.round(seconds * buffer.sampleRate));
    const clip = new AudioBuffer({ length: frames, sampleRate: buffer.sampleRate, numberOfChannels: Math.min(2, buffer.numberOfChannels) });
    for (let ch = 0; ch < clip.numberOfChannels; ch++) {
      clip.getChannelData(ch).set(buffer.getChannelData(ch).subarray(offset, offset + frames));
    }
    onUse(clip);
  }
  return (
    <section className="clip-picker" aria-labelledby="clip-title">
      <h2 id="clip-title" tabIndex={-1} ref={heading}>Choose your favorite part</h2>
      <p>Your audio is {fmtTime(buffer.duration)}. Select up to {limit} seconds, then tap <strong>Use this clip</strong> to continue.</p>
      <div className="clip-wave" aria-hidden="true">
        <canvas ref={canvas} width={600} height={64} />
        <div style={{left: start / buffer.duration * 100 + "%", width: seconds / buffer.duration * 100 + "%"}} />
      </div>
      <label htmlFor="clip-start">Start <strong>{start.toFixed(1)}s</strong></label>
      <input id="clip-start" type="range" min="0" max={Math.floor((buffer.duration - 1) * 10) / 10} step="0.1" value={start}
        onChange={e => { stop(); setStart(Number(e.target.value)); }} />
      <label htmlFor="clip-length">Length <strong>{seconds.toFixed(1)}s</strong></label>
      <input id="clip-length" type="range" min="1" max={Math.min(limit, Math.floor((buffer.duration - start) * 10) / 10)} step="0.1" value={seconds}
        onChange={e => { stop(); setLength(Number(e.target.value)); }} />
      <p className="clip-selection">Selected {start.toFixed(1)}s – {(start + seconds).toFixed(1)}s</p>
      <div className="clip-actions">
        <button type="button" className="btn btn--secondary" onClick={previewClip}>{playing ? "Stop preview" : "Preview clip"}</button>
        <button type="button" className="btn btn--primary" onClick={confirmClip}>Use this clip</button>
        <button type="button" className="link-quiet" onClick={onCancel}>Cancel</button>
      </div>
      {error && <p role="alert">Preview unavailable. Try again or choose another recording.</p>}
    </section>
  );
}

const PlayIcon = () => (
  <svg viewBox="0 0 16 16" width="13" height="13" aria-hidden="true" focusable="false">
    <path d="M4 2.5l8.5 5.5L4 13.5z" fill="currentColor" />
  </svg>
);
const PauseIcon = () => (
  <svg viewBox="0 0 16 16" width="13" height="13" aria-hidden="true" focusable="false">
    <path d="M3.5 2.5h3v11h-3zM9.5 2.5h3v11h-3z" fill="currentColor" />
  </svg>
);

export default function VoiceToSongTool({
  pricingHref,
  lead,
  memo = false,
  home = false,
  hasExampleSong = false,
}: {
  lead?: Lead;
  memo?: boolean;
  home?: boolean;
  hasExampleSong?: boolean;
  pricingHref: string;
}) {
  const [mounted, setMounted] = useState(false);
  const portuguese = mounted && /^pt\b/i.test(navigator.language);
  const strings = uiStringsFor(portuguese ? "pt" : "en");
  const fromShare = () => new URLSearchParams(location.search).get("from") === "share";
  const previewAudio = useRef<HTMLAudioElement>(null);
  const [previewTrack, setPreviewTrack] = useState("");
  const preview = async (track: "original" | "song") => {
    const audio = previewAudio.current;
    if (!audio) return;
    if (previewTrack === track && !audio.paused) { audio.pause(); return; }
    audio.src = track === "original" ? "/sounds/sample-voice-8s.wav" : "/sounds/sample-song-8s.mp3";
    try {
      await audio.play();
      setPreviewTrack(track);
      reportEvent("sample_preview", { track });
    } catch (err) {
      if ((err as Error).name !== "AbortError") setPreviewTrack("unavailable");
    }
  };
  const [phase, setPhase] = useState<Phase>("idle");
  const leadName = lead === "speech" ? "Pitched speech" : lead === "instrument" ? "Instrumental melody" : "Layered hum";
  const [style, setStyle] = useState("pop");
  const [planCode, setPlanCode] = useState("");
  const [voiceChoice, setVoiceChoice] = useState("own");
  const [library, setLibrary] = useState<LibraryVoice[] | null>(LIBRARY_FALLBACK);
  const [longTake, setLongTake] = useState<LongTake | null>(null);
  const [voice, setVoice] = useState<VoiceFile | null>(null);
  const fileSequence = useRef(0);
  const restoreMix = useRef<SavedJob | null>(null);
  const playedJob = useRef<string | null>(null);
  const [reading, setReading] = useState(false);
  const [picker, setPicker] = useState<"choosing" | "cancelled" | null>(null);
  // A rejected or ignored take, said beside the upload control itself.
  const [fileError, setFileError] = useState<string | null>(null);
  const [demoLoading, setDemoLoading] = useState(false);
  const runningRef = useRef(false);
  const micRequest = useRef<{ start: number; timer: number } | null>(null);
  const [micState, setMicState] = useState<keyof UiStrings["mic"] | null>(null);
  const requestingMic = micState === "pending" || micState === "waiting";
  const [micTestOpen, setMicTestOpen] = useState(false);
  const micTestCompleted = useRef(false);
  const micTestRecordStarted = useRef(false);
  const micTestSongCompleted = useRef(false);
  const [recording, setRecording] = useState(false);
  const [recordSecs, setRecordSecs] = useState(0);
  const [voicePlaying, setVoicePlaying] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const [jobId, setJobId] = useState<string | null>(null);
  const [chipNow, setChipNow] = useState(-1);
  const [preflight, setPreflight] = useState<string | null>(null);
  // Why a take left as original audio instead of a compressed clip (encode
  // failure or silence): one plain notice beside the take until it changes.
  const [voiceNote, setVoiceNote] = useState<string | null>(null);
  const [upload, setUpload] = useState({ percent: 0, at: 0 });
  // The staged upload status while the first stage chip is active:
  // compressing the selected clip, sending its bytes, then the server's
  // receive confirmation as a stage of its own. 100% of bytes is "sent",
  // never "received"; "recovering" asks the server whether a cut-off
  // attempt already arrived.
  const [uploadPhase, setUploadPhase] = useState<"compressing" | "uploading" | "confirming" | "recovering" | null>(null);
  const [playError, setPlayError] = useState<"voice" | "song" | null>(null);
  const [pct, setPct] = useState(0);
  const [elapsed, setElapsed] = useState(0);
  const [msg, setMsg] = useState<Msg>(null);
  const messageRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (msg?.actions === "retry") messageRef.current?.scrollIntoView({ block: "nearest" });
  }, [msg]);
  const [result, setResult] = useState<Result | null>(null);
  const [downloadRequested, setDownloadRequested] = useState(false);
  const [giftAvailable, setGiftAvailable] = useState(false);
  useEffect(() => {
    if (!result) return;
    void fetch("/api/gifts/offer").then(r => r.json()).then(o => setGiftAvailable(o.enabled === true || o.sharing === true)).catch(() => setGiftAvailable(false));
  }, [result]);
  const [songPlaying, setSongPlaying] = useState(false);
  const [songAt, setSongAt] = useState(0);
  const [songDur, setSongDur] = useState(0);
  const [dl, setDl] = useState<Dl>({ state: "locked" });
  const [shared, setShared] = useState(false);
  const [shareLink, setShareLink] = useState<string | null>(null);
  const [blocker, setBlocker] = useState<string | null>(null);
  const [allowance, setAllowance] = useState<{ used: number; limit: number; period: string; resets_at?: string | null } | null>(null);

  const fileRef = useRef<HTMLInputElement | null>(null);
  const attachPicker = useCallback((input: HTMLInputElement | null) => {
    fileRef.current = input;
    if (!input) return;
    // Returning to the tab alone does not mean the system picker was cancelled.
    const cancel = () => {
      setPicker("cancelled");
      if (mayReport()) reportEvent("file_picker_cancelled");
    };
    input.addEventListener("cancel", cancel);
    return () => {
      input.removeEventListener("cancel", cancel);
      fileRef.current = null;
    };
  }, []);
  useEffect(() => {
    if (!micState || micState === "pending") return;
    const row = fileRef.current?.closest(".tool-row");
    const top = row?.getBoundingClientRect().top;
    if (top !== undefined && top >= 0 && top < innerHeight) row?.scrollIntoView({ block: "nearest" });
  }, [micState]);
  const voiceCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const songCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const voiceAudioRef = useRef<HTMLAudioElement | null>(null);
  const songAudioRef = useRef<HTMLAudioElement | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const recordTimerRef = useRef<number | null>(null);
  const cancelRef = useRef<Ticket>({ cancelled: false });
  const mixBufferRef = useRef<AudioBuffer | null>(null);
  const voiceUrlRef = useRef<string | null>(null);
  const resultRef = useRef<HTMLDivElement | null>(null);
  const phaseRef = useRef<Phase>("idle");
  // The plan's "Events" rules: an in-memory attempt id carried by every task
  // event, established before the first byte of a submission leaves and kept
  // across retries of the same take and style, so the server can answer with
  // the job it already has (starts beyond the first still carry retry:true).
  const attemptIdRef = useRef<string | null>(null);
  // The style the current attempt was created for: changing it starts a new
  // attempt and retires any unconfirmed old receipt.
  const attemptStyleRef = useRef<string | null>(null);
  // Submissions of the current attempt, bound to its id. The same compressed
  // segment is resent a bounded number of times per attempt before the tool
  // stops and says so, instead of looping on a broken link.
  const attemptTriesRef = useRef<{ id: string; tries: number } | null>(null);
  const startCountRef = useRef(0);
  const startedAtRef = useRef(0);
  // Keep the displayed duration across retries without changing attempt metrics or poll deadlines.
  const elapsedFromRef = useRef(0);
  const updateElapsed = useCallback(() => {
    setElapsed(Math.max(0, Math.round((Date.now() - elapsedFromRef.current) / 1000)));
  }, []);
  const sourceRef = useRef<TakeSource>("upload");
  // Which server step the current job is in, so an error names where it broke.
  const stepRef = useRef<string>("upload");
  const jobIdRef = useRef<string | null>(null);
  // The job a failed run keeps, so its retry resumes the same job (poll or mix
  // upload) instead of generating a second one and spending the allowance again.
  const mixJobRef = useRef<{ id: string; songSeconds: number } | null>(null);
  // The quota prompt (and its paywall_shown report) fires once per show, not on every press.
  const quotaShownRef = useRef<string | null>(null);

  useEffect(() => {
    phaseRef.current = phase;
    if (phase !== "working") return;
    const tick = window.setInterval(updateElapsed, 1000);
    return () => window.clearInterval(tick);
  }, [phase, updateElapsed]);

  const [me, setMe] = useState<Me | null>(null);
  const [connected, setConnected] = useState<boolean | null>(null);
  const [wait, setWait] = useState<Wait | null>(null);
  const [offlineSince, setOfflineSince] = useState<number | null>(null);
  const [retrying, setRetrying] = useState(false);
  const [payment, setPayment] = useState<"checking" | "pending" | "paid" | "cancelled" | "unavailable" | null>(null);
  const receipt = useRef("");
  const canDownload = payment ? payment === "paid" : me?.plan === "creator" || me?.plan === "studio";
  const leaveCheckout = () => {
    if (!receipt.current) return;
    receipt.current = "";
    setPayment(null);
    history.replaceState(history.state, "", location.pathname + location.search + "#take");
  };
  const songLimit = me?.limits?.upload_length_seconds ?? 180;
  // Ceiling the server enforces on the decoded take (from /api/generate/status); 28 s on the short-window engine.
  const [takeLimit, setTakeLimit] = useState<number>(0);
  const maxAudioSecondsRef = useRef(0);
  maxAudioSecondsRef.current = Math.min(songLimit, takeLimit || 28);
  // The server's byte ceiling on the take (from /api/generate/status); 20 MB by default.
  const [maxBytes, setMaxBytes] = useState<number>(0);
  const maxBytesRef = useRef(0);
  maxBytesRef.current = maxBytes;
  // What the tool really enforces per take (the stricter of the engine's 28 s
  // window and the plan's limit), shown as it is enforced, not the nominal plan.
  const takeCap = takeLimit > 0 ? Math.min(songLimit, takeLimit) : 28;

  useEffect(() => {
    let alive = true;
    fetch("/api/auth/me")
      .then((r) => (r.ok ? r.json() : null))
      .then((j: Me | null) => {
        if (alive && j) {
          setMe(j);
          if (j.allowance) setAllowance(j.allowance);
        }
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);

  useEffect(
    () => () => {
      cancelRef.current.cancelled = true;
      cancelRef.current.upload?.abort();
      if (micRequest.current) window.clearTimeout(micRequest.current.timer);
      micRequest.current = null;
      if (recordTimerRef.current !== null) window.clearInterval(recordTimerRef.current);
      const recorder = recorderRef.current;
      if (recorder) {
        recorder.onstop = null;
        recorder.stream.getTracks().forEach(t => t.stop());
      }
      if (voiceUrlRef.current) URL.revokeObjectURL(voiceUrlRef.current);
    },
    [],
  );

  // Browser permission dialogs cannot be dismissed by the page. Invalidate
  // this request so even a late grant cannot start recording after cancellation.
  const cancelMic = useCallback((reason: "cancel" | "upload") => {
    const request = micRequest.current;
    if (request) {
      window.clearTimeout(request.timer);
      micRequest.current = null;
      reportEvent("mic_cancelled", { reason, wait_ms: Date.now() - request.start });
    }
    setMicState(reason === "cancel" ? "cancelled" : null);
  }, []);

  const acceptFile = useCallback(
    async (file: File, source: TakeSource, clip?: AudioBuffer) => {
      if (phaseRef.current === "working") {
        // Never a silent click: the click is answered next to the control.
        setFileError(strings.uploadBusy);
        return;
      }
      cancelMic("upload");
      voiceAudioRef.current?.pause();
      previewAudio.current?.pause();
      setPlayError(null);
      setVoicePlaying(false);
      setPicker(null);
      const selection = ++fileSequence.current;
      setLongTake(null);
      setFileError(null);
      setReading(true);
      let measuredBytes = file.size;
      let byteLimit = 20 * 1024 * 1024;
      try {
        if (!file.size) throw new Error("empty-file");
        if (file.size > byteLimit) throw new Error("too-big");
        let buffer = clip ?? await decodeAudio(file);
        if (selection !== fileSequence.current) return;
        if (buffer.duration < 1) throw new Error("too-short");
        // Limit by the decoded take, not the file header (ACE-Step window: 28 s solo voice).
        const maxTake = maxAudioSecondsRef.current;
        if (maxTake && buffer.duration > maxTake) {
          setLongTake({ file, buffer, source });
          reportEvent("clip_picker_shown", { tool: "voice-to-song" });
          return;
        }
        if (lead) {
          const samples = melody(buffer.getChannelData(0), buffer.sampleRate, lead);
          if (!samples) throw new Error("no-melody");
          buffer = new AudioBuffer({length: samples.length, sampleRate: buffer.sampleRate, numberOfChannels: 1});
          buffer.getChannelData(0).set(samples);
        }
        // Everything the engine receives is a real PCM16 WAV re-encoded from
        // the decoded AudioBuffer — correct extension, MIME and duration — so
        // the server's strict validation decodes exactly what was measured
        // here. M4A previews also use this WAV to avoid a different AAC timeline.
        const wavBlob = encodeWavPcm16(buffer);
        byteLimit = maxBytesRef.current || byteLimit;
        measuredBytes = wavBlob.size;
        if (wavBlob.size > byteLimit) throw new Error("too-big");
        const wavFile = new File([wavBlob], `${file.name.replace(/\.[^.]+$/, "") || "voice"}.wav`, { type: "audio/wav" });
        const pending = restoreMix.current;
        if (pending) {
          const hash = await takeHash(wavFile);
          if (selection !== fileSequence.current) return;
          if (hash !== pending.take) {
            setFileError("Select the same recording to finish this song, or start over.");
            return;
          }
        }
        // Only replace a playable take and its resumable job once the new audio is ready.
        const url = URL.createObjectURL(clip || lead || /\.m4a$/i.test(file.name) ? wavFile : file);
        leaveCheckout();
        if (voiceUrlRef.current) URL.revokeObjectURL(voiceUrlRef.current);
        voiceUrlRef.current = url;
        sourceRef.current = source;
        setVoiceNote(null);
        attemptIdRef.current = null;
        setJobId(null);
        setMsg(null);
        setResult(null);
        setShared(false);
        setShareLink(null);
        setDl({ state: "locked" });
        setPaywall(null);
        jobIdRef.current = null;
        mixBufferRef.current = null;
        setPhase("idle");
        if (pending) {
          mixJobRef.current = { id: pending.id, songSeconds: Math.round(buffer.duration) };
          restoreMix.current = null;
        } else {
          mixJobRef.current = null;
          clearSavedJob();
        }
        reportEvent("upload", { source, tool: "voice-to-song", seconds: Math.round(buffer.duration), bytes: wavBlob.size });
        if (clip) reportEvent("clip_selected", { tool: "voice-to-song", seconds: Math.round(buffer.duration) });
        setVoice({
          sample: source === "example",
          file: wavFile,
          name: file.name,
          seconds: buffer.duration,
          sizeMB: (wavBlob.size / 1048576).toFixed(1),
          url,
        });
        requestAnimationFrame(() => {
          drawWaveform(voiceCanvasRef.current, buffer);
          if (clip && selection === fileSequence.current) {
            fileRef.current?.closest(".tool-card")?.querySelector<HTMLButtonElement>("[data-tool-primary]")?.focus();
          }
        });
      } catch (error) {
        if (selection !== fileSequence.current) return;
        const code = error instanceof Error ? error.message : "";
        let reason = "processing_failed";
        let message = strings.readErrorBody;
        if (code === "empty-file") {
          reason = "empty_file";
          message = portuguese ? "Arquivo vazio. Escolha outra gravação." : "This file is empty. Choose another recording.";
        } else if (code === "read-failed") {
          reason = "file_read_failed";
          message = portuguese ? "Salve o áudio no dispositivo e selecione-o novamente." : "Couldn’t read this file. Save it to your device and select it again.";
        } else if (code === "decode-failed") {
          reason = "decode_failed";
          message = portuguese ? "Não foi possível abrir o áudio. Exporte como MP3 ou WAV e tente de novo." : "Couldn’t decode this audio. Export it as MP3 or WAV and try again.";
        } else if (code === "too-short") {
          reason = "too_short";
          message = portuguese ? "Grave pelo menos um segundo." : "Record at least one second.";
        } else if (code === "decoded-too-large") {
          reason = "too_large";
          message = portuguese ? "Áudio longo demais. Corte um trecho menor e tente de novo." : "This recording is too long to open here. Trim it to a shorter clip and try again.";
        } else if (code === "too-big") {
          reason = "too_large";
          const size = (Math.ceil(measuredBytes / 1048576 * 10) / 10).toFixed(1);
          message = portuguese
            ? `Áudio de ${size} MB. Encurte ou escolha outro de até ${byteLimit / 1048576} MB.`
            : `This ${file.size === measuredBytes ? "file" : "decoded clip"} is ${size} MB. Choose a smaller file or shorten it first (up to ${byteLimit / 1048576} MB).`;
        } else if (code === "no-melody") {
          reason = "no_melody";
          message = "No clear pitch found. Try a sustained, louder voice without background music.";
        }
        reportEvent("task_error", { attempt_id: newAttemptId(), reason, operation: "upload" });
        if (source === "record" && code === "too-short") setMicState("short");
        else setFileError(message);
      } finally {
        if (selection === fileSequence.current) setReading(false);
      }
    },
    [strings, cancelMic, lead, portuguese],
  );

  const stopRecording = useCallback(() => {
    if (recordTimerRef.current !== null) {
      window.clearInterval(recordTimerRef.current);
      recordTimerRef.current = null;
    }
    const rec = recorderRef.current;
    if (rec && rec.state === "recording") rec.stop();
  }, []);

  const startRecording = useCallback(async () => {
    if (micRequest.current || recorderRef.current?.state === "recording") return;
    previewAudio.current?.pause();
    setPicker(null);
    setMsg(null);
    setFileError(null);
    setPhase("idle");
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      setMicState("unsupported");
      reportEvent("mic_error", { reason: "unsupported", wait_ms: 0 });
      return;
    }
    const request = { start: Date.now(), timer: 0 };
    micRequest.current = request;
    setMicState("pending");
    reportEvent("mic_requested", { mic_test_completed: micTestCompleted.current });
    request.timer = window.setTimeout(() => {
      if (micRequest.current !== request) return;
      setMicState("waiting");
      reportEvent("mic_waiting", { wait_ms: Date.now() - request.start });
    }, 3000);
    let stream: MediaStream | undefined;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (micRequest.current !== request) {
        stream.getTracks().forEach(t => t.stop());
        return;
      }
      reportEvent("mic_granted", { wait_ms: Date.now() - request.start });
      const mimeType = MediaRecorder.isTypeSupported("audio/webm") ? "audio/webm" : "audio/mp4";
      const rec = new MediaRecorder(stream, { mimeType });
      chunksRef.current = [];
      rec.ondataavailable = (e) => {
        if (e.data.size > 0) chunksRef.current.push(e.data);
      };
      rec.onstop = () => {
        rec.stream.getTracks().forEach((t) => t.stop());
        setRecording(false);
        const blob = new Blob(chunksRef.current, { type: mimeType });
        if (blob.size > 2000) {
          const ext = mimeType.includes("webm") ? "webm" : "m4a";
          void acceptFile(new File([blob], `voice-recording.${ext}`, { type: mimeType }), "record");
        } else {
          setMicState("short");
        }
      };
      recorderRef.current = rec;
      rec.start();
      if (micTestCompleted.current && !micTestRecordStarted.current) {
        micTestRecordStarted.current = true;
        if (mayReport()) reportEvent("mic_test_inline_record_started");
      }
      setMicState(null);
      setRecording(true);
      setRecordSecs(0);
      const startedAt = Date.now();
      recordTimerRef.current = window.setInterval(() => {
        const secs = Math.round((Date.now() - startedAt) / 1000);
        setRecordSecs(secs);
        if (secs >= maxAudioSecondsRef.current) stopRecording();
      }, 500);
    } catch (error) {
      stream?.getTracks().forEach(t => t.stop());
      if (micRequest.current !== request) return;
      const name = error instanceof Error ? error.name : "";
      const reason = name === "NotAllowedError" || name === "SecurityError" ? "denied"
        : name === "NotFoundError" || name === "OverconstrainedError" ? "missing"
        : name === "NotReadableError" || name === "AbortError" ? "busy" : "failed";
      setMicState(reason);
      reportEvent(reason === "denied" ? "mic_denied" : "mic_error", { reason, wait_ms: Date.now() - request.start });
    } finally {
      window.clearTimeout(request.timer);
      if (micRequest.current === request) micRequest.current = null;
    }
  }, [stopRecording, acceptFile]);

  // The store writes Remaining/Limit/Period headers (never Used), so derive
  // used from them; a JSON body may carry the allowance directly (401/402).
  const readAllowance = (res: Response | XMLHttpRequest, body?: { allowance?: Me["allowance"] | null } | null) => {
    if (body?.allowance && typeof body.allowance.used === "number") {
      setAllowance(body.allowance);
      return;
    }
    const header = (name: string) => res instanceof Response ? res.headers.get(name) : res.getResponseHeader(name);
    const remaining = header("X-Allowance-Remaining");
    const lim = header("X-Allowance-Limit");
    const period = header("X-Allowance-Period");
    if (remaining !== null && lim !== null) {
      const limit = Number(lim);
      setAllowance(prev => ({ used: Math.max(0, limit - Number(remaining)), limit, period: period || "day", resets_at: prev?.period === period ? prev.resets_at : null }));
    }
  };

  // After a failure, ask the server for the current allowance again, so the
  // tool's counters and its repeat-submit guard follow the real state.
  const refreshAllowance = () => {
    fetch("/api/auth/me")
      .then((r) => (r.ok ? r.json() : null))
      .then((j: Me | null) => {
        if (j) setMe(j);
        if (j?.allowance) setAllowance(j.allowance);
        if (j?.signed_in && quotaShownRef.current === "sign_in") {
          quotaShownRef.current = null;
          setMsg(prev => prev?.actions === "upgrade" ? null : prev);
          setPhase(prev => prev === "error" ? "idle" : prev);
        }
      })
      .catch(() => {});
  };

  const loadDemo = async () => {
    if (demoLoading || reading || phaseRef.current === "working") return;
    setDemoLoading(true);
    try {
      await loadDemoFile();
    } finally {
      setDemoLoading(false);
    }
  };

  const planName = () => {
    const p = me?.plan ?? "free";
    if (p === "creator") return "Creator";
    if (p === "studio") return "Studio";
    return "Free";
  };

  // The upgrade prompt (the growth action of 2026-12-11): shown where a visitor
  // stops without a result, or when a free plan limit is hit. It records
  // paywall_shown itself, once per show, with its reason and the page path.
  const [paywall, setPaywall] = useState<{ reason: string; code?: string } | null>(null);
  const attemptId = () => (attemptIdRef.current ??= newAttemptId());
  const authState = () =>
    me?.signed_in ? (me?.plan === "creator" || me?.plan === "studio" ? "paid" : "free") : "anon";
  const voiceChoiceLabel = () => (voiceChoice === "own" ? "my_voice" : "library");
  const planCodeNow = () => me?.plan ?? "free";
  const inputMethodLabel = () => (recording || voice?.name.startsWith("voice-recording") ? "record" : "upload");

  const failFrom = (status: number, body: ApiErr) => {
    const err = String(body?.error ?? "");
    clearSavedJob();
    setPhase("error");
    if (err === "api_key_missing" || err === "bridge_offline") {
      setBlocker(err);
      setConnected(false);
      setPhase("idle");
      reportEvent("task_error", { attempt_id: attemptId(), reason: err, operation: "preflight" });
      setMsg({ kind: "notice", title: strings.notConnectedTitle, body: strings.notConnectedBody });
      return;
    }
    if (status === 429 || err === "site_daily_cap") {
      setMsg({ kind: "error", title: strings.siteCapTitle, body: strings.siteCapBody });
      return;
    }
    if (status === 401 && err === "login_required") {
      // The refusal names the real allowance when it can; otherwise ask for it.
      readAllowance(status === 401 ? new Response() : new Response(), body as { allowance?: Me["allowance"] } | undefined);
      if (!body?.allowance) refreshAllowance();
      quotaShownRef.current = "sign_in";
      reportEvent("sign_in_prompt", { where: "tool", reason: "sign_in", page: typeof window === "undefined" ? "/" : window.location.pathname });
      setMsg({
        kind: "error",
        title: strings.quotaAnonTitle,
        body: strings.quotaAnonBody(allowance?.limit ?? 1),
        actions: "upgrade",
      });
      return;
    }
    if (status === 402 && err === "quota_exhausted") {
      // The free plan's songs per period are used up (anonymous: one a day, signed in: 30 a month).
      // The prompt records paywall_shown (reason free_limit_usage) with the page path.
      if (body?.allowance) readAllowance(new Response(), body as { allowance?: Me["allowance"] });
      else refreshAllowance();
      quotaShownRef.current = "free_limit_usage";
      setPaywall({ reason: "free_limit_usage" });
      setMsg({
        kind: "error",
        title: strings.quotaUserTitle,
        body: `${strings.quotaUserBody(planName(), allowance?.limit ?? 30)} ${strings.quotaWaitBody}`,
        actions: "upgrade",
      });
      return;
    }
    reportEvent("task_error", { attempt_id: attemptId(), reason: err || "provider_error", operation: stepRef.current });
    // A technical failure (bridge offline, 5xx, timeout, an engine code like
    // 524/950/1014) is never a sales moment: show the reason and the retry only.
    refreshAllowance();
    setMsg({
      kind: "error",
      title: strings.providerErrorTitle,
      body: strings.reason(err || "provider_error"),
      actions: "retry",
    });
  };

  const checkStudio = useCallback(async (ticket?: Ticket) => {
    const probe = async () => {
      const res = await fetch("/api/generate/status", { cache: "no-store", signal: AbortSignal.timeout(8000) });
      return res.ok ? res.json() : null;
    };
    let j = await probe().catch(() => null);
    // Only retry the read on submit. The bridge caches negative probes for five seconds.
    if (ticket && !ticket.cancelled && (!j || j.keyState === "unverified")) {
      setPreflight(strings.stageRechecking);
      await sleep(j ? 5100 : 750);
      if (ticket.cancelled) return null;
      j = await probe().catch(() => null);
    }
    if (!j || ticket?.cancelled || (!ticket && phaseRef.current !== "idle")) return null;
    if (typeof j.max_audio_seconds === "number") setTakeLimit(j.max_audio_seconds);
    if (typeof j.max_upload_bytes === "number") setMaxBytes(j.max_upload_bytes);
    const ready = j.connected === true && j.ready !== false;
    setConnected(ready);
    setBlocker(ready ? null : "bridge_offline");
    return ready;
  }, [strings.stageRechecking]);

  useEffect(() => {
    void checkStudio();
  }, [checkStudio]);

  // The job's own error code from a failed status poll, so the catch can say why.
  const jobErrorCode = useRef<string | null>(null);
  // A foreground notification wakes the existing loop, never a second fetch.
  const pollJob = async (
    id: string, ticket: Ticket, startedAt: number, creep: (seconds: number) => void, immediate = false,
  ): Promise<JobView | null> => {
    let lostAt = 0;
    const lost = () => {
      if (!lostAt) { lostAt = Date.now(); setOfflineSince(lostAt); }
      // A short outage must not end a still-recoverable server job.
      if (Date.now() - startedAt >= 10 * 60 * 1000) throw new Error("status_unreachable");
    };
    for (;;) {
      if (!immediate) await new Promise<void>(resolve => {
        const wake = () => {
          if (document.visibilityState === "visible") done();
        };
        const done = () => {
          clearTimeout(timer);
          document.removeEventListener("visibilitychange", wake);
          window.removeEventListener("online", wake);
          window.removeEventListener("pageshow", wake);
          resolve();
        };
        const timer = window.setTimeout(done, lostAt && Date.now() - lostAt > 30_000 ? 8000 : 3000);
        document.addEventListener("visibilitychange", wake);
        window.addEventListener("online", wake);
        window.addEventListener("pageshow", wake);
      });
      immediate = false;
      if (ticket.cancelled) return null;
      creep(Math.round((Date.now() - startedAt) / 1000));
      let res: Response;
      try {
        res = await fetch(`/api/generate/${id}`, { cache: "no-store", signal: AbortSignal.timeout(15_000) });
      } catch {
        if (ticket.cancelled) return null;
        lost();
        continue;
      }
      if (ticket.cancelled) return null;
      if (!res.ok) {
        if (res.status === 404 || res.status === 403) {
          jobErrorCode.current = "job-gone";
          throw new Error("job-gone");
        }
        lost();
        continue;
      }
      const j = await res.json().catch(() => null) as JobView | null;
      if (ticket.cancelled) return null;
      if (!j?.status) { lost(); continue; }
      if (lostAt) { lostAt = 0; setOfflineSince(null); }
      readAllowance(res);
      setWait(j.waiting ?? null);
      if (j.status === "working" && (j.stage === "backing_pending" || j.waiting)) setChipNow(1);
      if (j.status === "failed" || j.status === "error") {
        jobErrorCode.current = j.error || "provider_error";
        throw new Error(jobErrorCode.current);
      }
      if (j.result || j.stage === "awaiting_mix") return j;
      if (Date.now() - startedAt > 10 * 60 * 1000) throw new Error("timeout");
    }
  };

  const restore = async (saved: SavedJob) => {
    const ticket = { cancelled: false };
    cancelRef.current = ticket;
    setJobId(saved.id);
    jobIdRef.current = saved.id;
    startedAtRef.current = saved.startedAt;
    elapsedFromRef.current = saved.elapsedFrom ?? saved.startedAt;
    updateElapsed();
    setChipNow(-1);
    sourceRef.current = saved.source ?? "upload";
    mixStep.current = "";
    phaseRef.current = "working";
    setPicker(null);
    setDragOver(false);
    setPhase("working");
    setMsg(null);
    setOfflineSince(null);
    jobErrorCode.current = null;
    try {
      const job = await pollJob(saved.id, ticket, Date.now(), w => setPct(Math.min(55, 14 + w * 0.6)), true);
      if (!job || ticket.cancelled) return;
      if (job.result) {
        finish(job.result, saved.completed);
        return;
      }
      // Recover the exact submitted WAV without storing private audio on this device.
      if (saved.take) {
        mixStep.current = "take_download";
        const res = await fetch(`/api/generate/${saved.id}/audio?stem=take`, { cache: "no-store", signal: AbortSignal.timeout(30000) });
        if (ticket.cancelled) return;
        if (res.ok) {
          const take = await res.blob();
          const matches = await takeHash(take) === saved.take;
          if (ticket.cancelled) return;
          if (matches) {
            const mixed = await completeMix(saved.id, take, job.duration_seconds ?? takeCap, ticket, saved.startedAt);
            if (mixed?.result && !ticket.cancelled) finish(mixed.result);
            return;
          }
        } else if (res.status !== 404 && res.status !== 400) {
          throw new Error("take_unavailable");
        }
        restoreMix.current = saved;
        setPhase("idle");
        setMsg({ kind: "notice", title: "Your backing track is ready", body: "Select the original recording again to finish this song without starting another job." });
      } else {
        clearSavedJob();
        setPhase("error");
        setMsg({ kind: "error", title: strings.readErrorTitle, body: strings.resumeLostBody });
      }
    } catch {
      if (ticket.cancelled) return;
      if (jobErrorCode.current) {
        clearSavedJob();
        refreshAllowance();
        setMsg({ kind: "error", title: strings.providerErrorTitle, body: strings.reason(jobErrorCode.current) });
      } else if (mixStep.current) {
        reportEvent("task_error", { job_id: saved.id, reason: "mix_failed", operation: "mix", detail: mixStep.current });
        setMsg({ kind: "error", title: strings.mixErrorTitle, body: strings.mixErrorBody, actions: "retry" });
      } else {
        setMsg({ kind: "error", title: strings.timeoutErrorTitle, body: strings.timeoutErrorBody, actions: "retry" });
      }
      setPhase("error");
    }
  };

  const paymentChecks = useRef(0);
  const checkingPayment = useRef(false);
  const checkPayment = async () => {
    const token = receipt.current;
    if (!token || checkingPayment.current) return;
    checkingPayment.current = true;
    setPayment("checking");
    try {
      const res = await fetch("/api/pay/song", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ receipt: token }), signal: AbortSignal.timeout(10000),
      });
      const data = await res.json();
      if (receipt.current !== token) return;
      if (!res.ok || !data.id || (jobIdRef.current && jobIdRef.current !== data.id)) throw Error();
      const cancelled = new URLSearchParams(location.hash.slice(1)).get("cancelled") === "1";
      setPayment(cancelled ? "cancelled" : data.state === "paid" ? "paid" : data.state === "pending" ? "pending" : "unavailable");
      if (!jobIdRef.current || phaseRef.current === "error") void restore({ id: data.id, startedAt: Date.now(), completed: true });
    } catch {
      if (receipt.current === token) setPayment("unavailable");
    } finally {
      checkingPayment.current = false;
    }
  };

  // Recheck the receipt only. A delayed webhook must never reopen checkout.
  useEffect(() => {
    if (payment !== "pending" || paymentChecks.current >= 4) return;
    const timer = window.setTimeout(() => {
      paymentChecks.current++;
      void checkPayment();
    }, 3000 * (paymentChecks.current + 1));
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [payment]);

  const signInAgain = payment === "unavailable" && /^[a-f0-9]{32}$/.test(receipt.current)
    ? <a className="link-quiet" href={"/api/auth/google/start?return=" + encodeURIComponent("/#mp3=" + receipt.current)}>Sign in again</a>
    : null;

  useEffect(() => {
    setMounted(true);
    const token = new URLSearchParams(location.hash.slice(1)).get("mp3");
    if (token !== null) {
      receipt.current = token || "invalid";
      void checkPayment();
    } else {
      const saved = loadSavedJob();
      if (saved) void restore(saved);
    }
    const onShow = (e: PageTransitionEvent) => {
      if (e.persisted) {
        refreshAllowance();
        if (receipt.current) void checkPayment();
      }
    };
    window.addEventListener("pageshow", onShow);
    const stop = watchSignIn(refreshAllowance);
    return () => {
      window.removeEventListener("pageshow", onShow);
      stop();
      receipt.current = "";
      cancelRef.current.cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // The visitor asks for the next try now instead of waiting for the timer.
  const retryNow = async () => {
    const id = jobIdRef.current;
    if (!id || retrying) return;
    setRetrying(true);
    try {
      const r = await fetch(`/api/generate/${id}/retry`, { method: "POST" });
      const j = (await r.json().catch(() => ({}))) as JobView & ApiErr;
      if (r.ok && j.waiting) setWait(j.waiting);
      else if (r.ok) setWait(null);
    } catch {
      setOfflineSince((s) => s ?? Date.now());
    } finally {
      setRetrying(false);
    }
  };

  const mixStep = useRef("");
  const mixFactsRef = useRef({ voiceSeconds: 0, voiceRate: 0, backingSeconds: 0, backingRate: 0, lead: 0, style: "" });
  const mixEventProps = () => {
    const f = mixFactsRef.current;
    const out: Record<string, string | number | boolean> = {
      voice_seconds: Math.round(f.voiceSeconds * 10) / 10,
      voice_rate: f.voiceRate,
      backing_seconds: Math.round(f.backingSeconds * 10) / 10,
      backing_rate: f.backingRate,
      lead_ms: Math.round(f.lead * 1000),
    };
    if (f.style) out.style = f.style;
    return out;
  };
  const buildMix = async (
    id: string,
    take: Blob,
    songSeconds: number,
    ticket: Ticket,
    onPct: (p: number) => void,
  ): Promise<Blob> => {
    // Offline decoding does not need a live output device or another microphone gesture.
    const sr = 44100;
    const decode = (data: ArrayBuffer) => timedMixStep(new OfflineAudioContext(2, 1, sr).decodeAudioData(data));
    mixStep.current = "voice_decode";
    const voiceBuf = await decode(await take.arrayBuffer());
    const readBacking = async () => {
      mixStep.current = "backing_download";
      const res = await fetch(`/api/generate/${id}/audio?stem=backing`, {
        cache: "no-store", signal: AbortSignal.timeout(30_000),
      });
      if (!res.ok) throw new Error(res.status >= 500 ? "mix_failed" : "backing-missing");
      const data = await res.arrayBuffer();
      mixStep.current = "backing_decode";
      return decode(data);
    };
    // Retry only this read, never restart generation.
    const backingBuf = await readBacking().catch(async error => {
      if (error.message === "backing-missing" || ticket.cancelled) throw error;
      await sleep(750);
      if (ticket.cancelled) throw error;
      return readBacking();
    });
    if (ticket.cancelled) throw new Error("cancelled");
    mixStep.current = "render";
    const dur = Math.max(1, Math.min(voiceBuf.duration, backingBuf.duration, songSeconds + 0.8));
    const offline = new OfflineAudioContext(2, Math.ceil(dur * sr), sr);
    const voiceSrc = offline.createBufferSource();
    voiceSrc.buffer = voiceBuf;
    const backSrc = offline.createBufferSource();
    backSrc.buffer = backingBuf;
    // Offset: a recording usually opens with silence before the first word.
    // Start the voice at its first audible sample so the vocal sits on the
    // downbeat of the backing instead of drifting behind it.
    const lead = leadingSilence(voiceBuf);
    const voiceGain = offline.createGain();
    voiceGain.gain.value = 1;
    // Noise: rumble and hiss below the voice are cut with a high-pass; the
    // backing sits lower so the voice leads the mix.
    const voiceHp = offline.createBiquadFilter();
    voiceHp.type = "highpass";
    voiceHp.frequency.value = 90;
    voiceHp.Q.value = 0.7;
    const backGain = offline.createGain();
    backGain.gain.value = 0.3;
    const master = offline.createGain();
    master.gain.setValueAtTime(1, Math.max(0, dur - 0.6));
    master.gain.linearRampToValueAtTime(0.0001, dur);
    voiceSrc.connect(voiceHp);
    voiceHp.connect(voiceGain);
    voiceGain.connect(master);
    backSrc.connect(backGain);
    backGain.connect(master);
    master.connect(offline.destination);
    voiceSrc.start(0, lead, Math.max(0.1, voiceBuf.duration - lead));
    backSrc.start(0);
    const mixed = await timedMixStep(offline.startRendering());
    mixBufferRef.current = mixed;
    mixFactsRef.current = {
      voiceSeconds: voiceBuf.duration,
      voiceRate: voiceBuf.sampleRate,
      backingSeconds: backingBuf.duration,
      backingRate: backingBuf.sampleRate,
      lead,
      style,
    };
    onPct(62);
    mixStep.current = "encode";
    return timedMixStep(encodeMp3(mixed, onPct));
  };

  const completeMix = async (id: string, take: Blob, seconds: number, ticket: Ticket, startedAt: number) => {
    setChipNow(2);
    setPct(60);
    stepRef.current = "mix";
    const mix = await buildMix(id, take, seconds, ticket, setPct);
    if (ticket.cancelled) return null;
    const form = new FormData();
    form.append("entry", location.pathname);
    if (navigator.webdriver) form.append("probe", "1");
    form.append("mix", new File([mix], "mix.mp3", { type: "audio/mpeg" }));
    mixStep.current = "mix_upload";
    const res = await fetch(`/api/generate/${id}/mix`, {
      method: "POST", body: form, signal: AbortSignal.timeout(45_000),
    }).catch(() => null);
    const body = res ? await res.json().catch(() => null) as (JobView & ApiErr) | null : null;
    if (ticket.cancelled) return null;
    if (res) readAllowance(res);
    // The server may have finished before the response was lost.
    if (!res || !body || res.status >= 500 || (res.status === 409 && body.error === "bad_stage")) {
      const current = await pollJob(id, ticket, startedAt, () => {}, true);
      if (current && !current.result) throw new Error("mix_failed");
      return current;
    }
    if (!res.ok) {
      failFrom(res.status, body);
      return null;
    }
    if (body.status === "done" && body.result) return body;
    setChipNow(3);
    setPct(86);
    stepRef.current = "convert";
    return pollJob(id, ticket, startedAt, () => setPct(p => Math.min(95, Math.max(p, 86))));
  };
  const finish = (r: {
    audio_url: string;
    duration_seconds: number;
    style?: string;
    used?: { voice?: string; style?: string; voice_source?: string } | null;
  }, returning = false) => {
    clearSavedJob(jobIdRef.current ?? undefined);
    setOfflineSince(null);
    setWait(null);
    // A finished checkout in this tab must not erase a working take in another tab.
    mixJobRef.current = null;
    setDownloadRequested(false);
    setPlayError(null);
    setResult({ url: r.audio_url, seconds: r.duration_seconds, style: r.style ?? style,
      sample: sourceRef.current === "example", used: r.used ?? null });
    setSongDur(r.duration_seconds);
    setSongAt(0);
    setSongPlaying(false);
    setMsg(null);
    setPhase("success");
    if (!returning && sourceRef.current === "record" && micTestRecordStarted.current && !micTestSongCompleted.current) {
      micTestSongCompleted.current = true;
      if (mayReport()) reportEvent("mic_test_inline_song_completed");
    }
    reportEvent(returning ? "song_restored" : "task_complete", {
      tool: "voice-to-song",
      attempt_id: attemptId(),
      song_id: jobIdRef.current ?? "",
      voice_choice: voiceChoiceLabel(),
      style,
      duration_s: r.duration_seconds,
      wait_seconds: Math.max(0, Math.round((Date.now() - startedAtRef.current) / 1000)),
      voice_source: sourceRef.current,
      style_id: style,
      render_seconds: Math.max(0, Math.round((Date.now() - startedAtRef.current) / 1000)),
    }, !returning);
    setDl({ state: "locked" });
    const mixedBuf = mixBufferRef.current;
    if (mixedBuf) {
      requestAnimationFrame(() => drawWaveform(songCanvasRef.current, mixedBuf));
    }
    requestAnimationFrame(() => resultRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" }));
  };

  const keepSong = () => {
    if (!jobId) return;
    try {
      sessionStorage.setItem("vts.checkout.song", JSON.stringify({
        id: jobId, at: Date.now(), startedAt: startedAtRef.current, completed: true, source: sourceRef.current,
      }));
    } catch { /* Storage may be disabled. */ }
  };

  const run = useCallback(async () => {
    if (reading || demoLoading || phaseRef.current === "working") return;
    if (!voice) {
      if (fileError) { fileRef.current?.focus(); return; }
      setPicker(null);
      setBlocker(null);
      setMsg({ kind: "notice", variant: "empty", title: strings.needVoice });
      fileRef.current?.closest(".tool-row")?.scrollIntoView({ block: "center" });
      return;
    }
    // A kept job (a mix failure or a lost response held it) resumes first:
    // resuming never spends a new allowance unit, so the exhausted-quota guard
    // below must not block it.
    const resume = mixJobRef.current;
    if (allowance && allowance.used < allowance.limit) quotaShownRef.current = null;
    if (!resume && allowance && allowance.used >= allowance.limit) {
      // The quota is used up and there is no resumable job: the finished song
      // and the kept recording stay on screen, no POST is sent and no
      // paywall_shown is reported twice — the exhausted state is shown in
      // place, next to the button, with the sign-in or wait path. A failure
      // elsewhere refreshes /api/auth/me, so this never locks for good.
      const quotaKey = me?.signed_in ? "free_limit_usage" : "sign_in";
      if (quotaShownRef.current !== quotaKey) {
        quotaShownRef.current = quotaKey;
        if (me?.signed_in) setPaywall({ reason: "free_limit_usage" });
        else
          reportEvent("sign_in_prompt", {
            where: "tool",
            reason: "sign_in",
            page: typeof window === "undefined" ? "/" : window.location.pathname,
          });
      }
      setMsg({
        kind: "error",
        title: me?.signed_in ? strings.quotaUserTitle : strings.quotaAnonTitle,
        body: me?.signed_in
          ? `${strings.quotaUserBody(planName(), allowance.limit)} ${strings.quotaWaitBody}`
          : strings.quotaAnonBody(allowance.limit),
        actions: "upgrade",
      });
      return;
    }
    // Stop a double press before the working state has rendered.
    phaseRef.current = "working";
    setPicker(null);
    setDragOver(false);
    setPaywall(null);
    const pressedAt = Date.now();
    const startedAt = pressedAt;
    const ticket: Ticket = { cancelled: false };
    cancelRef.current = ticket;
    setFileError(null);
    setBlocker(null);
    setMsg(null);
    setResult(null);
    setShared(false);
    setShareLink(null);
    setDl({ state: "locked" });
    // The visitor has started the tool: report it now, whatever the engine says
    // below (the press with a take loaded is the start, as owner-accounts.md
    // "Events" defines task_start: the visitor starts the core action).
    if (!resume) {
      // One resumable attempt per take and style. A take whose submit never
      // got its confirmation keeps its id, so the next press asks the server
      // for that attempt first instead of creating a second job. A changed
      // style starts a new attempt; a replaced take resets the id in
      // acceptFile; Start over resets both below.
      if (attemptStyleRef.current !== style) attemptIdRef.current = null;
      if (!attemptIdRef.current) attemptIdRef.current = newAttemptId();
      attemptStyleRef.current = style;
      if (attemptTriesRef.current?.id !== attemptIdRef.current) attemptTriesRef.current = { id: attemptIdRef.current, tries: 0 };
    }
    startCountRef.current += 1;
    startedAtRef.current = startedAt;
    reportEvent(resume ? "task_retry" : "task_start", {
      tool: "voice-to-song",
      attempt_id: attemptId(),
      source: sourceRef.current,
      from_share: fromShare(),
      voice_choice: voiceChoiceLabel(),
      style,
      auth_state: authState(),
      input_method: inputMethodLabel(),
      ...(sourceRef.current === "record" ? { mic_test_completed: micTestCompleted.current } : {}),
      ...(startCountRef.current > 1 ? { retry: true } : {}),
    });
    setPhase("working");
    setPct(8);
    setChipNow(resume ? -1 : 0);
    setUploadPhase(null);
    setPreflight(resume ? null : strings.stageChecking);
    if (!resume) elapsedFromRef.current = startedAt;
    updateElapsed();
    const songSeconds = resume?.songSeconds ?? Math.min(Math.round(voice.seconds), songLimit);
    try {
      // A resumable job skips creation entirely: poll the same job id — never a
      // second POST, which would spend another allowance unit. A fresh job asks
      // the engine once more before spending the visitor's take on an upload (the
      // preflight); if it is still away, the visitor gets the same honest notice —
      // shown after the working state has been visible for a beat. An unknown
      // state counts as away too: the first-screen /status may not have answered yet.
      let id = resume?.id ?? "";
      const take = await takeHash(voice.file).catch(() => undefined);
      if (ticket.cancelled) return;
      if (!resume) {
        const ready = await checkStudio(ticket);
        if (ticket.cancelled) return;
        if (!ready) {
          await holdBusy(pressedAt);
          if (ready === false) failFrom(503, { error: "bridge_offline" });
          else {
            reportEvent("task_error", { attempt_id: attemptId(), reason: "status_unreachable", operation: "preflight" });
            setPhase("error");
            setMsg({ kind: "error", title: "Couldn’t check the connection", body: "Your recording is still here. Check your connection and try again.", actions: "retry" });
          }
          return;
        }
        setPreflight(null);
        // A fresh job starts a fresh step: mark the upload step and drop any
        // error code a previous attempt left, so the catch never mislabels
        // this run with the last one's failure.
        stepRef.current = "upload";
        jobErrorCode.current = null;
        // This device keeps the PCM16 WAV whose hash is the resume identity.
        // What leaves is the same selected clip: as a real MP3 when the WAV is
        // big enough for a weak network to matter, as today's WAV otherwise.
        // A failed or silent compression keeps the WAV and says so.
        let source: Blob = voice.file;
        let sourceName = "clip.wav";
        if (voice.file.size > VOICE_COMPRESS_BYTES) {
          setUploadPhase("compressing");
          reportEvent("upload_encode_start", { attempt_id: attemptId(), wav_bytes: voice.file.size });
          try {
            const decodeCtx = new OfflineAudioContext(1, 1, 44100);
            const decoded = await decodeCtx
              .decodeAudioData(await voice.file.arrayBuffer())
              .finally(() => { void decodeCtx.close(); });
            if (ticket.cancelled) return;
            if (isSilent(decoded)) {
              setVoiceNote(portuguese
                ? "Este clipe está em silêncio. O áudio original está sendo enviado."
                : "This clip is silent. Your original recording is being sent instead.");
              reportEvent("upload_encode_fail", { attempt_id: attemptId(), reason: "silent" });
            } else {
              const mp3 = await encodeVoiceMp3(decoded);
              if (ticket.cancelled) return;
              source = new File([mp3.blob], "clip.mp3", { type: "audio/mpeg" });
              sourceName = "clip.mp3";
              reportEvent("upload_encode_done", {
                attempt_id: attemptId(),
                kbps: mp3.kbps,
                wav_bytes: voice.file.size,
                mp3_bytes: mp3.blob.size,
                seconds: Math.round(voice.seconds * 10) / 10,
                decoded_seconds: Math.round(mp3.decodedSeconds * 1000) / 1000,
              });
            }
          } catch {
            if (ticket.cancelled) return;
            setVoiceNote(portuguese
              ? "Não foi possível comprimir este áudio. O original está sendo enviado."
              : "Couldn’t compress this recording. Your original audio is being sent instead.");
            reportEvent("upload_encode_fail", { attempt_id: attemptId(), reason: "encode_failed" });
          }
        }
        // One attempt, one bounded upload conversation. The compressed segment
        // (or the original WAV) is built once above; every submit after the
        // first asks the server whether this attempt already arrived before the
        // same form is resent — so a request the edge cancelled after its bytes
        // arrived resumes the job it already created, never a second job or a
        // second allowance unit. A deliberate cancel ends it all at once.
        const attempt = attemptId();
        const fd = new FormData();
        fd.append("entry", location.pathname);
        fd.append("attempt_id", attempt);
        if (navigator.webdriver) fd.append("probe", "1");
        fd.append("source", source, sourceName);
        fd.append("style", style);
        fd.append("voice", voiceChoice);
        fd.append("duration", String(songSeconds));
        if (planCode.trim()) fd.append("plan_code", planCode.trim());
        const sentSoFar = () => (attemptTriesRef.current?.id === attempt ? attemptTriesRef.current.tries : 0);
        const askReceived = async (): Promise<string> => {
          // "" says: the server holds nothing under this attempt, or could not
          // be asked — a probe that proves nothing never blocks a first submit.
          setUploadPhase("recovering");
          const resumed = await probeAttempt(attempt, ticket);
          if (ticket.cancelled) return "";
          return resumed;
        };
        let created = "";
        if (sentSoFar() > 0) {
          // A deliberate retry of an attempt that already went out: ask first.
          created = await askReceived();
          if (ticket.cancelled) return;
        }
        for (let round = 0; !created && round <= ATTEMPT_MAX_RESENDS; round += 1) {
          if (round > 0) {
            created = await askReceived();
            if (ticket.cancelled) return;
            if (created) break;
            // The socket just failed; let the link come back before probing on.
            await waitForNetwork(ticket);
            if (ticket.cancelled) return;
          }
          if (sentSoFar() >= ATTEMPT_MAX_SUBMITS) {
            // The same segment went out a bounded number of times with no
            // confirmation: stop resending and say so plainly. The recording
            // stays; the next press still probes this attempt first, and a
            // replaced take starts a fresh one.
            refreshAllowance();
            reportEvent("task_error", { attempt_id: attempt, reason: "upload_interrupted", operation: "upload", sends: sentSoFar() });
            await holdBusy(pressedAt);
            setPhase("error");
            setMsg({
              kind: "error",
              title: strings.uploadInterrupted,
              body: portuguese
                ? "A conexão caiu várias vezes sem confirmação do servidor. Verifique sua rede e tente de novo — a tentativa ainda pode ser retomada, ou regrave para começar outra."
                : "The connection dropped several times without a confirmation from the server. Check your network and try again — this attempt can still be resumed, or re-record to start a fresh one.",
              actions: "retry",
            });
            return;
          }
          attemptTriesRef.current = { id: attempt, tries: sentSoFar() + 1 };
          reportEvent("upload_submitted", { attempt_id: attempt, ...(round > 0 ? { resend: round } : {}) });
          setUploadPhase("uploading");
          setUpload({ percent: 0, at: Date.now() });
          let res: XMLHttpRequest;
          try {
            res = await sendTake(fd, ticket, percent => {
              setUpload({ percent, at: Date.now() });
              setPct(8 + Math.floor(percent / 20));
              // 100% means the bytes left this device. The receipt is its own
              // stage below, reached only by the server's answer.
              setUploadPhase(percent >= 100 ? "confirming" : "uploading");
            });
          } catch {
            if (ticket.cancelled) return;
            continue; // the next round asks the server before resending
          }
          if (ticket.cancelled) return;
          const body = (res.response ?? {}) as ApiErr & { job?: { id?: string } };
          readAllowance(res);
          if (res.status < 200 || res.status >= 300) {
            await holdBusy(pressedAt);
            failFrom(res.status, body);
            return;
          }
          created = body?.job?.id ? String(body.job.id) : "";
          if (!created) throw new Error("no-job");
        }
        if (!created) {
          // The last send's outcome is unknown even now: ask once more, so a
          // job the server created is never abandoned while a poll can find it.
          created = await askReceived();
          if (ticket.cancelled) return;
        }
        if (!created) throw new Error("upload_interrupted");
        id = created;
      }
      stepRef.current = "backing";
      if (!resume) {
        // The server answered with a job for this attempt: the receive
        // confirmation is in, and the accompaniment stage begins.
        setChipNow(1);
        setUploadPhase(null);
      }
      setJobId(id);
      jobIdRef.current = id;
      // Keep the job (its id and its song length) in the resumable ref: a mix
      // failure, a lost response or a retry resumes this same job instead of
      // generating a second one and spending a second allowance unit.
      mixJobRef.current = { id, songSeconds };
      // The job is kept on this device, so a refresh or a bridge drop does not lose it.
      saveJob({ id, startedAt: Date.now(), elapsedFrom: elapsedFromRef.current, take, source: sourceRef.current });
      setWait(null);
      setOfflineSince(null);
      setPct(14);
      let job = await pollJob(id, ticket, startedAt, (waited) =>
        setPct((p) => (p >= 58 ? p : Math.min(55, 14 + waited * 0.6))),
      );
      if (!job || ticket.cancelled) return;
      if (!job.result) {
        job = await completeMix(id, voice.file, songSeconds, ticket, startedAt);
        if (!job) return;
      }
      if (ticket.cancelled || !job.result) return;
      setPct(100);
      finish(job.result);
    } catch (error) {
      setUploadPhase(null);
      if (!ticket.cancelled) {
        const reason =
          error instanceof Error && ["timeout", "status_unreachable", "backing-missing", "upload_interrupted"].includes(error.message)
            ? error.message
            : stepRef.current === "mix" && !jobErrorCode.current
              ? "mix_failed"
              : jobErrorCode.current || "provider_error";
        const why = reason === "timeout" || reason === "status_unreachable" ? "generation_timed_out" : reason;
        // A transient fault (a lost poll, an unreachable bridge, a mix that
        // failed once) keeps the job resumable: the retry polls the same id and
        // never spends a second allowance unit. A terminal server failure ends
        // the job: the ref is dropped, and the allowance is re-read either way.
        const transient =
          reason === "timeout" ||
          reason === "status_unreachable" ||
          reason === "backing-missing" ||
          reason === "mix_failed";
        if (!transient) { mixJobRef.current = null; clearSavedJob(); }
        refreshAllowance();
        reportEvent("task_error", {
          attempt_id: attemptId(),
          reason,
          operation: stepRef.current,
          tool: "voice-to-song",
          ...(stepRef.current === "mix" ? {
            job_id: jobIdRef.current ?? "", detail: mixStep.current,
            ...(mixStep.current === "mix_upload" || mixStep.current === "encode" ? mixEventProps() : {}),
          } : {}),
        }, !!jobErrorCode.current && jobErrorCode.current !== "job-gone");
        await holdBusy(pressedAt);
        setPhase("error");
        // A technical failure is never a sales moment: the reason and the retry
        // stand alone. Only a real allowance refusal (402 quota_exhausted, 401
        // login_required) opens the upgrade prompt, in failFrom below.
        setMsg(
          reason === "upload_interrupted"
            ? { kind: "error", title: strings.uploadInterrupted, body: strings.uploadRetry, actions: "retry" }
            : reason === "timeout"
            ? { kind: "error", title: strings.timeoutErrorTitle, body: strings.timeoutErrorBody, actions: "retry" }
            : reason === "mix_failed" || reason === "backing-missing"
            ? { kind: "error", title: strings.mixErrorTitle, body: strings.mixErrorBody, actions: "retry" }
            : { kind: "error", title: strings.providerErrorTitle, body: strings.reason(why), actions: "retry" },
        );
      }
    }
  }, [voice, style, voiceChoice, planCode, songLimit, strings, checkStudio, allowance, me, reading, demoLoading, fileError, updateElapsed]);

  const onPrimary = () => { void run(); };

  // A failed generation keeps the visitor's recording: one button starts a
  // fresh job from it instead of leaving a dead end.
  const retry = () => {
    if (phaseRef.current === "working" || reading) return;
    if (receipt.current) { void checkPayment(); return; }
    const saved = !voice && loadSavedJob();
    if (saved) { void restore(saved); return; }
    setMsg(null);
    setPhase("idle");
    void run();
  };

  const download = async () => {
    if (!jobId || !result || dl.state === "busy" || (payment && payment !== "paid")) return;
    setDl({ state: "busy" });
    try {
      const res = await fetch(`/api/generate/${jobId}/download`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code: planCode.trim() || undefined, receipt: receipt.current || undefined }),
        signal: AbortSignal.timeout(15000),
      });
      const body = (await res.json().catch(() => ({}))) as ApiErr & { url?: string };
      // Only the server's explicit entitlement refusal (402 download_requires_plan)
      // opens the upgrade prompt. A 5xx, a login miss or any other fault is a
      // technical failure: retryable, never a paywall, never an export event.
      if (jobIdRef.current !== jobId) return;
      if (receipt.current && [401, 402, 403, 404].includes(res.status)) {
        setPayment("unavailable");
        setDl({ state: "locked" });
        return;
      }
      if (res.status === 402 && body?.error === "download_requires_plan") {
        readAllowance(res, body);
        setDl({ state: "locked", note: body?.message || strings.downloadGateLocked });
        setPaywall({ reason: "free_limit_downloads" });
        return;
      }
      if (!res.ok || !body?.url) {
        setDl({ state: "error", note: strings.downloadRetryBody });
        refreshAllowance();
        return;
      }
      const target = new URL(body.url, location.origin);
      if (target.origin !== location.origin || target.pathname !== `/api/generate/${jobId}/audio` || target.searchParams.get("dl") !== "1") throw Error();
      const fileRes = await fetch(target, { redirect: "error", signal: AbortSignal.timeout(45000) });
      const downloadError = fileRes.status === 502
        ? await fileRes.clone().json().catch(() => null)
        : null;
      if (downloadError?.error === "incomplete_song") throw Object.assign(new Error(), { incomplete: true });
      const size = Number(fileRes.headers.get("Content-Length"));
      const proof = fileRes.headers.get("X-MP3-Receipt");
      if (fileRes.status !== 200 || fileRes.headers.get("Content-Type")?.split(";")[0] !== "audio/mpeg" || !size || !proof) throw Error();
      const blob = await fileRes.blob();
      if (blob.size !== size) throw Error();
      const digest = await takeHash(blob);
      if (digest !== fileRes.headers.get("X-MP3-SHA256")) throw Error();
      const decoded = await new OfflineAudioContext(1, 1, 44100).decodeAudioData(await blob.arrayBuffer());
      if (decoded.duration < 0.5 || Math.abs(decoded.duration - result.seconds) > 0.65) throw Error();
      if (jobIdRef.current !== jobId) return;
      const ack = await fetch(target, { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ proof, digest }), redirect: "error", signal: AbortSignal.timeout(15000) });
      if (!ack.ok || !(await ack.json()).ok) throw Error();
      if (jobIdRef.current !== jobId) return;
      const href = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = href;
      a.download = `voicetosong-${result.style}-${jobId.slice(0, 8)}.mp3`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      // Browser APIs confirm the save request, not the user's final disk write.
      reportEvent("mp3_download_started", {
        attempt_id: attemptId(),
        song_id: jobId,
        plan: planCodeNow(),
        format: "mp3",
      });
      window.setTimeout(() => URL.revokeObjectURL(href), 4000);
      setDl({ state: "ready", note: "Your MP3 is ready. Check your browser’s downloads." });
    } catch (error) {
      if (jobIdRef.current !== jobId) return;
      // A network fault is a retryable technical error, never a paywall.
      const incomplete = payment === "paid" && error instanceof Error && (error as Error & { incomplete?: boolean }).incomplete === true;
      setDl({ state: "error", note: strings.downloadRetryBody, incomplete });
      if (mayReport()) reportEvent("mp3_download_failed", { reason: incomplete ? "incomplete_song" : "verification_or_network" });
    }
  };

  const share = async () => {
    if (!jobId) return;
    try {
      const res = await fetch(`/api/generate/${jobId}/share`, { method: "POST" });
      const body = (await res.json().catch(() => null)) as { url?: string } | null;
      if (!body?.url) throw new Error("no-url");
      const url = new URL(body.url, window.location.origin).toString();
      setShareLink(url);
      if (!shareLink) reportEvent("share_created", { auth_state: authState() });
      await navigator.clipboard.writeText(url);
      setShared(true);
      reportEvent("share_link_copied", { auth_state: authState() });
      window.setTimeout(() => setShared(false), 2500);
    } catch {
      setShared(false);
    }
  };

  const reset = () => {
    // Keep an in-flight song and its resumable job intact even on a stale tap.
    if (phaseRef.current === "working" || reading || demoLoading) return;
    const previousJob = jobIdRef.current;
    leaveCheckout();
    songAudioRef.current?.pause();
    mixBufferRef.current = null;
    voiceAudioRef.current?.pause();
    setVoicePlaying(false);
    setFileError(null);
    setPicker(null);
    setLongTake(null);
    ++fileSequence.current;
    restoreMix.current = null;
    setReading(false);
    cancelRef.current.cancelled = true;
    stopRecording();
    setPhase("idle");
    setResult(null);
    setMsg(null);
    setJobId(null);
    jobIdRef.current = null;
    clearSavedJob(previousJob ?? undefined);
    // A fresh start is a fresh attempt: an unconfirmed receipt of the old take
    // is never reused, even if the next recording is identical.
    attemptIdRef.current = null;
    attemptStyleRef.current = null;
    attemptTriesRef.current = null;
    // A fresh start clears any standing paywall with the job it belonged to.
    setPaywall(null);
    // The job is dropped with the result: a fresh start makes a fresh job.
    mixJobRef.current = null;
    setChipNow(-1);
    setPct(0);
    setDl({ state: "locked" });
    setShared(false);
    setShareLink(null);
    setSongPlaying(false);
    setSongAt(0);
    if (voiceUrlRef.current) {
      URL.revokeObjectURL(voiceUrlRef.current);
      voiceUrlRef.current = null;
    }
    setVoice(null);
    setVoiceNote(null);
    if (fileRef.current) fileRef.current.value = "";
    requestAnimationFrame(() => {
      const card = fileRef.current?.closest(".tool-card");
      card?.scrollIntoView({ block: "start" });
      card?.querySelector<HTMLButtonElement>(".record-btn")?.focus({ preventScroll: true });
    });
  };

  const priceDialog = useRef<HTMLDialogElement>(null);
  const replaceButton = useRef<HTMLButtonElement>(null);
  const sample = !!voice?.sample;
  const keepClip = !!(voice || longTake || recording || reading || requestingMic) && phase !== "success";
  useEffect(() => {
    if (!keepClip) return;
    // The site header and the tool both link to pricing. Keep the audio in
    // this tab's memory while the visitor compares plans.
    const dialog = priceDialog.current;
    const goBack = () => {
      if (dialog?.open) dialog.close();
    };
    const followLink = (event: MouseEvent) => {
      if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const link = event.target instanceof Element ? event.target.closest("a") : null;
      if (!link || link.target === "_blank") return;
      if (link.hasAttribute("data-record-own") && sample && replaceButton.current) {
        event.preventDefault();
        replaceButton.current.click();
      } else if (link.origin === location.origin && link.pathname === pricingHref && !link.search && !link.hash) {
        event.preventDefault();
        if (!dialog || dialog.open) return;
        history.pushState({ clipPricing: true }, "", location.href);
        dialog.showModal();
        reportEvent("clip_pricing_open", { source: sourceRef.current });
      }
    };
    document.addEventListener("click", followLink, true);
    window.addEventListener("popstate", goBack);
    return () => {
      document.removeEventListener("click", followLink, true);
      window.removeEventListener("popstate", goBack);
    };
  }, [keepClip, sample, pricingHref]);

  const loadDemoFile = async () => {
    setMsg(null);
    try {
      // The 8 second cut (scripts/make-sample-wav.mjs): the full 161 second
      // recording is longer than any plan's take limit, so it could never be
      // made into a song from this button.
      const selection = fileSequence.current;
      const res = await fetch("/sounds/sample-voice-8s.wav");
      if (!res.ok) throw new Error("demo");
      const blob = await res.blob();
      if (selection !== fileSequence.current) return;
      await acceptFile(new File([blob], "librivox-gettysburg-address-8s.wav", { type: "audio/wav" }), "example");
    } catch {
      setPhase("error");
      setMsg({ kind: "error", title: strings.readErrorTitle, body: strings.readErrorBody });
    }
  };

  // The visible state flips on the click itself (a slow media element must not
  // make the button look dead); onPlay/onPause correct it if the browser
  // refuses the play() call.
  const togglePlayback = (track: "voice" | "song") => {
    const isVoice = track === "voice";
    const el = isVoice ? voiceAudioRef.current : songAudioRef.current;
    if (!el) return;
    setPlayError(null);
    if (!el.paused) { el.pause(); return; }
    (isVoice ? songAudioRef : voiceAudioRef).current?.pause();
    const setPlaying = isVoice ? setVoicePlaying : setSongPlaying;
    setPlaying(true);
    const source = el.src;
    void el.play().catch(error => {
      if (el.src !== source || error.name === "AbortError") return;
      setPlaying(false);
      setPlayError(track);
    });
  };

  const styleLabel = result?.style === "pop" ? strings.stylePop : result?.style === "ballad" ? strings.styleBallad : strings.styleEdm;

  // The staged upload states: prepare (the engine preflight), compress, send,
  // and the server's receive confirmation. 100% is the last byte leaving this
  // device — the text below stays on "waiting for confirmation" until the
  // server answers, so a sent upload is never labelled received.
  const sending = chipNow === 0 && uploadPhase === "uploading";
  const uploadStage = preflight ?? (uploadPhase === "compressing"
    ? portuguese ? "Comprimindo o clipe selecionado…" : "Compressing the selected clip…"
    : uploadPhase === "recovering"
    ? portuguese ? "Conexão caiu — perguntando ao servidor se o clipe já chegou…" : "Connection dropped — asking the server whether the clip already arrived…"
    : uploadPhase === "confirming" || (chipNow === 0 && upload.percent >= 100)
    ? portuguese ? "Clipe enviado. Aguardando a confirmação de recebimento do servidor…" : "Clip sent. Waiting for the server to confirm receipt…"
    : strings.uploadConfirming);
  const stalled = chipNow === 0 && !preflight && uploadPhase === "uploading" && Date.now() - upload.at >= 12_000;
  const receiptStalled = chipNow === 0 && !preflight && uploadPhase === "confirming" && Date.now() - upload.at >= 20_000;
  const chips = [
    chipNow === 0 ? uploadStage : strings.stageUploaded,
    strings.stageBacking,
    strings.stageMixing,
    ...(voiceChoice === "own" ? [] : [strings.stageVocals]),
  ];
  const stageLine =
    chipNow === 0 && sending ? `${uploadStage} ${upload.percent}% ·` : chipNow === 1
      ? strings.stageLineBacking
      : chipNow === 2
        ? strings.stageLineMixing
        : chipNow === 3 && voiceChoice !== "own"
          ? strings.stageLineConverting
          : chipNow === 0 ? uploadStage : strings.primaryWorking;

  const quotaUsed = allowance && allowance.used >= allowance.limit;
  const signIn = strings.signInSongs(tiers.free.limits.songs_per_month);
  const limitText = strings.takeDuration(takeCap);
  const controlsDisabled = !!longTake || !mounted || reading || demoLoading || phase === "working";
  const pickerHint = picker === "choosing"
    ? (portuguese ? "Selecione um áudio no seu dispositivo." : "Select audio on your device.")
    : picker === "cancelled" && !fileError
      ? voice ? (portuguese ? "Sua gravação foi mantida." : "Your recording is unchanged.")
        : (portuguese ? "Nenhum arquivo selecionado. Tente de novo." : "No file selected. Tap to try again.")
      : null;
  function selectFile(file: File, method: "picker" | "drop") {
    if (phaseRef.current === "working" || recording || controlsDisabled) return;
    if (mayReport()) reportEvent("file_selected", { method });
    void acceptFile(file, "upload");
  }
  const fileInput = (
    <input
      ref={attachPicker}
      type="file"
      disabled={controlsDisabled || recording}
      className="vh-input"
      accept="audio/*,.mp3,.wav,.m4a,.aac,.ogg,.webm"
      name="take" data-tool-input="take"
      aria-label={voice?.sample && !portuguese ? "Choose another file" : voice ? strings.dropSwap : strings.dropChoose}
      onClick={() => {
        if (requestingMic) cancelMic("upload");
        if (msg?.variant === "empty") {
          setMsg(null);
          setPhase("idle");
        }
        setPicker("choosing");
        if (mayReport()) reportEvent("file_picker_requested");
      }}
      onChange={e => {
        const file = e.target.files?.[0];
        e.target.value = ""; // A retry with the same file must also fire change.
        if (file) selectFile(file, "picker");
        else setPicker("cancelled");
      }}
    />
  );
  const choosing = home && !voice && !longTake && phase !== "working" && phase !== "success";
  const primaryLabel =
    longTake ? "Choose a clip first" : !mounted ? "Loading song maker…" : reading ? strings.readingFile : phase === "working" ? strings.primaryWorking : sample && !portuguese ? "Make a song with this sample" : voice ? strings.primaryReady : strings.primaryNotReady;

  return (
    <div className="tool-zone" translate={mounted ? undefined : "no"} lang={portuguese ? "pt-BR" : undefined}>
      <dialog ref={priceDialog} className="clip-price" aria-labelledby="clip-price-title" onClose={() => {
        if (history.state?.clipPricing) history.back();
        reportEvent("clip_pricing_return", { source: sourceRef.current, retained: !!(voice || longTake) });
      }}>
        <h2 id="clip-price-title">Song downloads</h2>
        <p>Listen and share a link for free. MP3 downloads and commercial use come with Creator or Studio.</p>
        <p>Creator: ${tiers.creator.intro_offer.price_usd} for the first month for new customers, then ${tiers.creator.price_usd}/month. Studio: ${tiers.studio.price_usd}/month. Monthly plans renew until canceled.</p>
        <a href={pricingHref} target="_blank" rel="noopener">Compare all plans in a new tab ↗</a>
        <button type="button" className="btn btn--primary" onClick={() => priceDialog.current?.close()}>Back to my clip</button>
      </dialog>
      <section
        className="tool-card"
        data-keep-take={voice || longTake || recording || reading ? "" : undefined}
        data-capability="voice-to-song"
        data-operation="tool-spec"
        data-state={phase}
        aria-busy={!mounted || phase === "working" ? true : undefined}
        data-tool-blocker={blocker ?? undefined}
        data-tool-implementation={blocker ? "unsupported" : undefined}
      >
        {hasExampleSong && !lead && !longTake && !voice && !reading && !recording && phase === "idle" && !restoreMix.current && (
          <div className="take-comparison">
            <audio ref={previewAudio} preload="none" onPause={() => setPreviewTrack("")} />
            <p>8-second preview · No credits used</p>
            <button type="button" className="btn btn--secondary" disabled={!mounted} onClick={() => void preview("original")}>{previewTrack === "original" ? "Pause" : "Play"} original</button>
            <button type="button" className="btn btn--secondary" disabled={!mounted} onClick={() => void preview("song")}>{previewTrack === "song" ? "Pause" : "Play"} song</button>
            {previewTrack === "unavailable" && <p role="status">Preview unavailable. You can still record or upload.</p>}
          </div>
        )}
        {quotaUsed && !voice && !recording && !requestingMic && !reading && phase === "idle" && !restoreMix.current && (
          <p className="take-guidance" data-quota-note>
            {me?.signed_in ? strings.quotaUserTitle : (
              <><span>{strings.quotaAnonTitle} </span><a rel="nofollow" href={memo ? "/api/auth/google/start?return=/turn-your-voice-into-a-song/%23take" : "/api/auth/google/start?return=/%23take"}>{signIn}</a></>
            )}
          </p>
        )}
        {msg?.variant === "empty" && <p className="take-guidance" role="status">{msg.title}</p>}
        {longTake ? (
          <ClipPicker take={longTake} limit={takeCap} onCancel={() => {
            if (mayReport()) reportEvent("clip_cancelled");
            setLongTake(null);
            requestAnimationFrame(() => fileRef.current?.focus());
          }}
            onUse={clip => void acceptFile(longTake.file, longTake.source, clip)} />
        ) : (
        <div className={`tool-row${memo ? " memo-row" : ""}${voice ? " tool-row--single" : ""}`}>
          {phase === "working" ? (
            // A disabled file input inside a label still looks like an upload
            // affordance to touch users and to replay tools. Replace the entire
            // control with a non-interactive status while the same job runs.
            <div className="take-locked-status" role="status" data-take-locked="working">
              <strong>{strings.takeWorkingTitle}</strong>
              <span>{voice ? strings.uploadBusy : strings.takeWorkingRestored}</span>
            </div>
          ) : voice && (reading || demoLoading) ? (
            <div className="take-locked-status" role="status" data-take-locked="reading">
              <strong>{strings.readingFile}</strong>
              <span>{strings.readingHint}</span>
            </div>
          ) : voice ? (
            <label
              className={`dropzone dropzone--swap${dragOver ? " is-over" : ""}${fileError ? " has-error" : ""}`}
              onDragOver={(e) => {
                e.preventDefault();
                setDragOver(true);
              }}
              onDragLeave={() => setDragOver(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragOver(false);
                const f = e.dataTransfer.files?.[0];
                if (fileRef.current) fileRef.current.value = "";
                if (f) selectFile(f, "drop");
              }}
            >
              {fileInput}
              {(!sample || portuguese) && <strong>{strings.dropSwap}</strong>}
              {pickerHint && <span className="field-hint" role="status">{pickerHint}</span>}
              {fileError && <span className="field-error" role="alert">
                {fileError} {portuguese ? "Sua gravação anterior foi mantida." : "Your previous recording is still selected."}
              </span>}
              <span className="dz-choose">{sample && !portuguese ? "Choose another file" : strings.dropChoose}</span>
            </label>
          ) : (
            <>
              <button
                type="button"
                className={`record-btn${recording ? " is-recording" : ""}`}
                data-tool-primary={choosing ? "" : undefined}
                onClick={recording ? stopRecording : startRecording}
                disabled={controlsDisabled || requestingMic}
              >
                {home && <svg aria-hidden="true" width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
                  {recording ? <rect x="5" y="5" width="14" height="14" rx="2" fill="currentColor"/> : <>
                    <rect x="9" y="2" width="6" height="13" rx="3"/>
                    <path d="M5 10v2a7 7 0 0 0 14 0v-2M12 19v3M9 22h6"/>
                  </>}
                </svg>}
                <span>{!mounted ? "Loading recorder…" : requestingMic ? strings.mic.pending : recording ? strings.recordStop : lead === "humming" ? "Record your hum" : lead === "speech" ? "Record a spoken line" : strings.recordStart}</span>
                {recording ? (
                  <span className="record-timer">
                    <span>{strings.recordTimerLabel} </span><span translate="no">{fmtTime(recordSecs)}</span>
                  </span>
                ) : null}
              </button>
              {micState && (
                <div className="take-guidance" data-mic-state={micState}>
                  {micState !== "pending" && <p role={requestingMic || micState === "cancelled" ? "status" : "alert"}>{strings.mic[micState]}</p>}
                  {requestingMic && <button type="button" className="link-quiet" onClick={() => cancelMic("cancel")}>{strings.cancelMic}</button>}
                </div>
              )}
              <label
                className={`dropzone${dragOver ? " is-over" : ""}${reading ? " is-busy" : ""}${msg?.variant === "empty" ? " is-missing" : ""}${fileError ? " has-error" : ""}`}
                aria-busy={!mounted || reading}
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragOver(true);
                }}
                onDragLeave={() => setDragOver(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setDragOver(false);
                  const f = e.dataTransfer.files?.[0];
                  if (fileRef.current) fileRef.current.value = "";
                  if (f) selectFile(f, "drop");
                }}
              >
                {fileInput}
                {home && <svg aria-hidden="true" width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M12 16V3m-5 5 5-5 5 5M4 15v4a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-4"/>
                </svg>}
                <strong>{reading ? strings.readingFile : home && !portuguese ? "Upload a recording" : memo ? "Choose a voice memo" : strings.dropTitle}</strong>
                <span className="field-hint" role="status">
                  {reading ? strings.readingHint : pickerHint ?? strings.dropHint}
                </span>
                {(!home || recording || requestingMic) && <span className="dz-choose">{recording ? strings.stopToUpload : requestingMic ? strings.uploadInstead : mounted ? strings.dropChoose : "Loading…"}</span>}
                {fileError ? (
                  <span className="field-error" role="alert">
                    {fileError}
                  </span>
                ) : null}
              </label>
            </>
          )}
        </div>
        )}
        {!portuguese && !voice && !longTake && !recording && !requestingMic && !reading && !controlsDisabled && (
          <div className="mic-inline-link"><button type="button" onClick={()=>setMicTestOpen(true)}>Test your microphone</button><a href="/mic-test/">Mic test help ↗</a></div>
        )}
        {micTestOpen && <MicTestDialog close={()=>setMicTestOpen(false)} onComplete={()=>{ if (!micTestCompleted.current) { micTestCompleted.current=true; if (mayReport()) reportEvent("mic_test_inline_completed"); } }}/>}
        {voice ? (
          <div className="voice-ready" hidden={!!longTake}>
            <div className="voice-ready__meta">
              <div className="voice-ready__name" data-clarity-mask="true">{sample && !portuguese ? "Sample voice · 8 sec" : voice.name}</div>
              {sample && <details className="sample-terms"><summary>About the sample</summary><p data-shipsite-example-credit>{strings.demoCredit}</p></details>}
              <div className="voice-ready__facts">
                {fmtTime(voice.seconds)}, {voice.sizeMB} MB
                {voice.seconds > songLimit ? `, ${strings.tooLongNote(songLimit)}` : ""}
              </div>
            </div>
            <div className="voice-ready__actions">
              <button
                type="button"
                className={`icon-btn${voicePlaying ? " is-playing" : ""}`}
                onClick={() => togglePlayback("voice")}
                aria-pressed={voicePlaying}
              >
                <canvas ref={voiceCanvasRef} className="waveform" width={600} height={60} aria-hidden="true" />
                {voicePlaying ? <PauseIcon /> : <PlayIcon />}
                <span>{voicePlaying ? strings.voicePause : lead ? "Preview "+leadName.toLowerCase() : sample && !portuguese ? "Preview sample" : strings.voicePreview}</span>
              </button>
              {phase !== "working" && !reading && !demoLoading && <>
                {!sample && <button type="button" className="link-quiet" disabled={controlsDisabled} onClick={() => fileRef.current?.click()}>
                  {strings.voiceReplace}
                </button>}
                <button type="button" ref={replaceButton} className="link-quiet" disabled={controlsDisabled} onClick={reset}>
                  {sample ? (portuguese ? "Gravar minha voz" : "Record my own voice") : (portuguese ? "Recomeçar" : "Start over")}
                </button>
              </>}
            </div>
            {playError === "voice" && <p role="alert">{strings.playRetry}</p>}
          </div>
        ) : null}
        <audio ref={voiceAudioRef} src={voice?.url} preload="metadata" onPlaying={() => { setVoicePlaying(true); reportEvent("lead_preview", { kind: lead ?? (memo ? "memo" : "voice") }); }} onPause={() => setVoicePlaying(false)} onEnded={() => setVoicePlaying(false)} />
        <div className="tool-controls" hidden={!!longTake || choosing}>
          <div className="field">
            <label htmlFor="vts-style">{strings.styleLabel}</label>
            <select
              id="vts-style"
              className="select"
              data-tool-input="style"
              disabled={controlsDisabled}
              value={style}
              onChange={(e) => setStyle(e.target.value)}
            >
              <option value="pop">{strings.stylePop}</option>
              <option value="ballad">{strings.styleBallad}</option>
              <option value="edm">{strings.styleEdm}</option>
            </select>
          </div>
          {home ? null : lead ? <div className="field"><span>Lead track</span><strong>{leadName}</strong></div> : <div className="field">
            <label htmlFor="vts-voice">{strings.voiceLabel}</label>
            {/* The generation endpoint sings with the visitor's own recording
                only: no library catalogue is offered, and no URL preselects one. */}
            <select id="vts-voice" disabled={controlsDisabled} className="select" data-tool-input="voice" value={voiceChoice} onChange={(e) => setVoiceChoice(e.target.value)}>
              <option value="own">{strings.voiceOwn}</option>
            </select>
          </div>}
        </div>
        <div className="tool-primary-zone capability-actions" hidden={!!longTake || choosing || (phase === "success" && (!!quotaUsed || !voice))}>
          <button
            type="button"
            className="btn btn--primary btn--big primary"
            data-tool-primary={choosing ? undefined : ""}
            data-jtbd-action="generate-song"
            data-tool-state={!mounted ? "loading" : phase === "working" ? "working" : "ready"}
            disabled={controlsDisabled || recording || requestingMic}
            aria-busy={(!mounted || reading || demoLoading || phase === "working") || undefined}
            onClick={onPrimary}
          >
            {phase === "working" ? <span className="btn-spinner" aria-hidden="true" /> : null}
            <span>{primaryLabel}</span>
          </button>
          {phase === "working" && (
            <div className="stage-line" data-upload-stage={uploadPhase ?? (preflight ? "preparing" : undefined)}>
              {/* One text node per span keeps updates working after browser translation. */}
              <span>{`${stageLine} `}</span>
              <span>{strings.elapsedLine(elapsed)}</span>
              <p>{offlineSince || wait?.reason === "bridge_offline" ? strings.waitOfflineTitle
                : wait?.reason === "bridge_busy" ? strings.waitBusyTitle
                : stalled ? strings.uploadSlow
                : receiptStalled
                ? portuguese
                  ? "A conexão está lenta e o servidor ainda não confirmou o recebimento. Sua música mantém a vez — continue esperando ou verifique sua rede."
                  : "Your connection is slow and the server hasn’t confirmed receipt yet. Your song keeps its place — keep waiting or check your network."
                : elapsed < 60 ? strings.estimate : strings.longerWait}</p>
            </div>
          )}
          {allowance && <p className="tool-allowance" aria-live="polite">
            {voice && (phase === "idle" || phase === "success") && !quotaUsed && !portuguese ? "Uses 1 credit. " : ""}
            {strings.allowanceLine(allowance.used, allowance.limit, allowance.period)}
          </p>}
          {voice && (phase === "idle" || phase === "success") && <p className="tool-note clip-privacy">
            {lead ? "Making a song sends the processed lead to our server." : "Making a song sends only your selected clip to our server."}
            {" "}<a href="/privacy/#keeping-and-deleting" target="_blank" rel="noopener">Storage &amp; deletion ↗</a>
          </p>}
          {voiceNote && <p className="tool-note" role="status" data-voice-note>{voiceNote}</p>}
        </div>
        <p className="tool-limit" data-tool-limit="upload" hidden={!!longTake}>
          {voice
            ? strings.clipLimit(fmtTime(voice.seconds), limitText)
            : strings.uploadLimit(
                limitText, Math.max(1, Math.round((maxBytes || 20 * 1024 * 1024) / 1048576)),
              )}
        </p>
        {restoreMix.current && phase !== "working" && !reading && !demoLoading ? <button type="button" className="link-quiet" onClick={reset}>Start over</button> : null}
        {payment === "unavailable" && !result && <p className="tool-note" role="alert">We couldn’t find this checkout. Use the original browser and account. {signInAgain} <button type="button" className="link-quiet" onClick={() => void checkPayment()}>Check again</button></p>}
        {phase !== "success" && !payment && !canDownload && <p className="tool-note">{home && !voice && !me?.signed_in ? "One free song a day. " : "Listen and share free. "}<a href={pricingHref}>Paid MP3 downloads</a></p>}
        <details className="tool-more" hidden={choosing}>
          <summary>{strings.moreOptions}</summary>
          <div className="tool-more-body">
            <div className="field">
              <label htmlFor="vts-plan">{strings.planCodeLabel}</label>
              <input
                id="vts-plan"
                className="input"
                type="text"
                data-tool-input="plan_code"
                disabled={phase === "working"}
                value={planCode}
                onChange={(e) => setPlanCode(e.target.value)}
                placeholder={strings.planCodePlaceholder}
                autoComplete="off"
              />
              <p className="field-hint">{strings.planCodeHint}</p>
            </div>
          </div>
        </details>
        <div className="tool-output" data-tool-output data-state={phase} aria-live="polite">
          {phase === "idle" && !msg && (!home || connected === false) ? (
            <p className="tool-note" data-tool-not-connected={connected === false ? "" : undefined}>
              {connected === false
                ? `${strings.notConnectedTitle} — ${strings.notConnectedShort}`
                : strings.idleHint}
            </p>
          ) : null}
          {phase === "working" ? (
            <div className="tool-progress">
              <div
                className="progress-track"
                role="progressbar"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={pct}
                aria-label={strings.progressLabel}
              >
                <div className="progress-fill" style={{ width: `${pct}%` }} />
              </div>
              <div className="stage-chips">
                {chips.map((chip, i) => (
                  <span
                    key={chip}
                    className={`stage-chip${i < chipNow ? " is-done" : i === chipNow ? " is-now" : ""}`}
                  >
                    {chip}
                  </span>
                ))}
              </div>
              {offlineSince ? (
                <p className="stage-line" data-tool-offline>
                  {strings.offlineLine(clock(elapsed), clock(Math.round((Date.now() - offlineSince) / 1000)))}
                </p>
              ) : null}
              {wait ? (
                <div className="tool-wait" data-tool-wait data-wait-reason={wait.reason}>
                  <p>
                    <strong>
                      {wait.reason === "bridge_busy" ? strings.waitBusyTitle : wait.reason === "bridge_rendering" ? strings.waitRenderingTitle : strings.waitOfflineTitle}
                    </strong>{" "}
                    <span>{strings.waitLine(wait.tries, clock(Math.round(wait.waited_ms / 1000)), wait.next_retry_at)}</span>
                  </p>
                  <button
                    type="button"
                    className="btn btn--secondary"
                    data-tool-retry
                    onClick={retryNow}
                    disabled={retrying}
                  >
                    {retrying ? strings.waitRetrying : strings.waitRetryNow}
                  </button>
                </div>
              ) : null}
            </div>
          ) : null}
          {msg && msg.variant !== "empty" ? (
            <div
              className={`tool-message tool-message--${msg.kind}`}
              ref={messageRef}
              data-tool-message={msg.variant ?? msg.kind}
              role={msg.kind === "error" ? "alert" : "status"}
            >
              <h3>{msg.title}</h3>
              {msg.body ? <p>{renderCopy(msg.body)}</p> : null}
              {msg.actions === "upgrade" ? (
                <div className="message-actions">
                  {allowance?.resets_at && Number.isFinite(Date.parse(allowance.resets_at)) ? (
                    <p>Resets {new Date(allowance.resets_at).toLocaleString()}</p>
                  ) : null}
                  {!me?.signed_in && <>
                    <a className="btn btn--secondary" href={takeLogin} target="_blank" rel="noopener">{signIn}</a>
                    <small>{portuguese ? "O Google abre em outra aba. Volte aqui para continuar com seu áudio." : "Google opens in a new tab. Come back here to use your recording."}</small>
                  </>}
                  <a className="link-quiet" href={pricingHref}>
                    {strings.quotaUpgrade}
                  </a>
                  <AppHook variant="quota" />
                </div>
              ) : null}
              {msg.actions === "retry" ? (
                <div className="message-actions">
                  <button type="button" className="btn btn--secondary tool-retry" onClick={retry}>
                    {strings.retryAction}
                  </button>
                </div>
              ) : null}
            </div>
          ) : null}
          {paywall && !(phase === "success" && !canDownload) ? <UpgradePrompt reason={paywall.reason} /> : null}
          {phase === "success" && result ? (
            <div className="tool-result" ref={resultRef} role="region" aria-label={strings.stageDone}>
              <div className="result-title">
                <h3>{strings.resultTitle}</h3>
                <p className="result-facts">
                  {result.sample ? [styleLabel, lead && leadName, portuguese ? "Voz de exemplo" : "Sample voice"].filter(Boolean).join(" · ")
                    : lead ? styleLabel + " · " + leadName : result.used?.voice && result.used?.style
                    ? strings.usedLine(result.used.style, result.used.voice, String(result.used.voice_source ?? "your recording"))
                    : strings.songOf(styleLabel, strings.ownVoiceShort)}, {fmtTime(result.seconds)}
                </p>
              </div>
              <button
                type="button"
                className="player"
                onClick={() => togglePlayback("song")}
                aria-label={songPlaying ? strings.pause : strings.play}
                aria-pressed={songPlaying}
              >
                <span className="play-btn">{songPlaying ? <PauseIcon /> : <PlayIcon />}</span>
                <span className="result-wave">
                  <canvas ref={songCanvasRef} className="waveform" width={600} height={60} aria-hidden="true" />
                </span>
              </button>
              {playError === "song" && <p role="alert">{strings.playRetry}</p>}
              <div className="seek-row">
                <input
                  className="seek"
                  type="range"
                  min={0}
                  max={Math.max(1, Math.round(songDur || result.seconds))}
                  step={1}
                  value={Math.round(songAt)}
                  aria-label={strings.seekLabel}
                  onChange={(e) => {
                    const t = Number(e.target.value);
                    setSongAt(t);
                    if (songAudioRef.current) songAudioRef.current.currentTime = t;
                  }}
                />
                <span className="seek-at">{fmtTime(songAt)}</span>
                <span className="seek-total">{fmtTime(songDur || result.seconds)}</span>
              </div>
              <audio
                ref={songAudioRef}
                src={result.url}
                preload="metadata"
                onPlay={() => setSongPlaying(true)}
                onPlaying={() => {
                  if (!jobId || playedJob.current === jobId) return;
                  playedJob.current = jobId;
                  reportEvent("song_first_play", { job_id: jobId, from_share: fromShare(), source: sourceRef.current, tool: "voice-to-song" });
                }}
                onPause={() => setSongPlaying(false)}
                onEnded={() => {
                  setSongPlaying(false);
                  if (jobId) reportEvent("song_play_ended", { job_id: jobId, tool: "voice-to-song" });
                }}
                onTimeUpdate={(e) => setSongAt(e.currentTarget.currentTime)}
                onLoadedMetadata={(e) => setSongDur(e.currentTarget.duration || result.seconds)}
              />
              {payment && <div className="tool-message tool-message--offer" role="status">
                <h4 className="tool-message__title">{payment === "paid" ? (dl.state === "error" ? (dl.incomplete ? "Payment confirmed. Your download is incomplete." : "Payment confirmed. Try downloading again.") : dl.state === "ready" ? "Your MP3 is ready" : "Payment confirmed") :
                  payment === "cancelled" ? "Checkout canceled" : payment === "checking" ? "Checking your payment…" :
                  payment === "pending" ? "Waiting for payment confirmation" : "We couldn’t verify this purchase"}</h4>
                <p className="tool-message__body">{payment === "paid"
                  ? dl.state === "error" ? (dl.incomplete ? "Retry this song to get the full MP3. You won’t be charged again." : "We couldn’t verify the complete file. Retrying won’t charge you again.") :
                    dl.state === "ready" ? "Check your browser’s downloads." : "Download this song or share a free listening link."
                  : payment === "pending" && paymentChecks.current < 4 ? "We’ll check again shortly. You can also check below without placing another order."
                  : "You can still listen and share for free. If you paid, check again without placing another order."}</p>
                {signInAgain}
                {payment !== "paid" && payment !== "checking" && <button type="button" className="btn btn--secondary" onClick={() => {
                  if (payment === "cancelled") history.replaceState(history.state, "", "#mp3=" + receipt.current);
                  void checkPayment();
                }}>Check payment</button>}
              </div>}
              <div className="result-actions">
                {canDownload || (!payment && planCode.trim()) ? (
                  <button type="button" className="btn btn--primary" onClick={() => void download()} disabled={dl.state === "busy"}>
                    {dl.state === "busy" ? strings.downloadPreparing : dl.state === "error" ? "Retry MP3 download" : strings.downloadReady}
                  </button>
                ) : null}
                <button type="button" className="btn btn--secondary" onClick={() => void share()}>
                  {shared ? strings.shareCopied : strings.shareAction}
                </button>
                {payment || canDownload || planCode.trim() ? null : (
                  // Free: the share link is the first action; the MP3 download is
                  // a paid capability and is labelled as one, plainly.
                  <button type="button" className="btn btn--secondary tool-download-locked" onClick={() => {
                    if (!downloadRequested && mayReport()) reportEvent("download_intent", { moment: "export", plan_id: "creator" });
                    setDownloadRequested(true);
                    const offer = resultRef.current?.querySelector<HTMLElement>("[data-upgrade-reason='after_result']");
                    offer?.focus({ preventScroll: true });
                    offer?.scrollIntoView({ block: "center" });
                  }}>
                    {downloadRequested ? strings.mp3Options : strings.downloadLockedPaid}
                  </button>
                )}
                {jobId && giftAvailable && <a className="btn btn--secondary" href={"/music-gift/#song="+encodeURIComponent(jobId)}>Send as a gift</a>}
                <button type="button" className="link-quiet" onClick={reset}>
                  {strings.resetAction}
                </button>
              </div>
              {dl.note && payment !== "paid" ? <p className="tool-note">{dl.note}</p> : null}
              {jobId && <SongPrivacy key={jobId} id={jobId} onRemoved={() => {
                if (jobIdRef.current !== jobId) return;
                reset();
                setMsg({ kind: "notice", title: "Song deleted", body: "The listening link has been disabled." });
              }} />}
              {!payment && jobId && <ResultOffer jobId={jobId} downloadRequested={downloadRequested} keepSong={keepSong} signedIn={!!me?.signed_in} paidPlan={canDownload ? me?.plan ?? "creator" : null} />}
              {dl.state === "ready" ? <AppHook variant="download" /> : null}
              <details className="tool-more"><summary>Save this tool to your phone</summary><AppHook variant="result" /></details>
              {shareLink ? (
                <p className="tool-note">
                  <code>{shareLink}</code>
                </p>
              ) : null}
            </div>
          ) : null}
        </div>
      </section>
      {!voice && !longTake && phase !== "success" && phase !== "working" && <div className="demo-block">
        {!home && <p className="demo-title">{strings.demoTitle}</p>}
        <button type="button" className="demo-btn" data-shipsite-example disabled={controlsDisabled || recording || requestingMic} aria-busy={demoLoading} onClick={() => void loadDemo()}>
          {demoLoading ? strings.readingFile : strings.demoAction}
        </button>
        {home ? <details className="sample-terms">
          <summary>About the sample</summary>
          <p data-shipsite-example-credit>{strings.demoCredit}</p>
        </details> : <p className="demo-credit" data-shipsite-example-credit>{strings.demoCredit}</p>}
        <p className="demo-note">{home && !portuguese ? "Load and preview for free. Making a song uses 1 song credit." : strings.demoNote}</p>
      </div>}
    </div>
  );
}

function SongPrivacy({ id, onRemoved }: { id: string; onRemoved: () => void }) {
  const [busy, setBusy] = useState(false);
  const [removed, setRemoved] = useState(false);
  const [error, setError] = useState(false);
  async function remove(scope: "take" | "song") {
    const all = scope === "song";
    if (!window.confirm(all
      ? "Permanently delete this song and its source clip? The listening link will stop working. This cannot be undone."
      : "Permanently delete the source clip from our server? Your voice will still be audible in the finished song.")) return;
    setBusy(true);
    setError(false);
    try {
      const response = await fetch(`/api/generate/${id}/delete?scope=${scope}`, { method: "POST" });
      if (!response.ok || (await response.json()).deleted !== scope) throw new Error();
      if (all) onRemoved();
      else setRemoved(true);
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  }
  return <details className="tool-more">
    <summary>Manage or delete audio</summary>
    <p>Server copies are scheduled for cleanup after 30 days. Deletion does not restore a song credit.</p>
    {removed ? <p role="status">Source clip deleted. Your finished song is still available.</p> :
      <button type="button" className="btn btn--secondary" disabled={busy} onClick={() => void remove("take")}>Delete source clip only</button>}
    <button type="button" className="btn btn--secondary" disabled={busy} onClick={() => void remove("song")}>Delete entire song</button>
    {error && <p role="alert">Deletion could not be confirmed. Try again or <a href="/contact/#write">contact us</a>.</p>}
  </details>;
}

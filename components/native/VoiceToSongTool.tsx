"use client";
import { AppHook } from "@/components/native/AppHook";
import { reportEvent } from "@/lib/events";

import { useCallback, useEffect, useRef, useState } from "react";
import { uiStringsFor } from "@/lib/ui-strings";
import { BUILTIN_VOICES } from "@/lib/voices";
import type { UiStrings } from "@/lib/ui-strings";
import { renderCopy } from "./PageSections";
import { encodeWav } from "@/lib/audio/exports";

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
type Ticket = { cancelled: boolean };
type Wait = {
  reason: "bridge_busy" | "bridge_offline";
  since: string;
  waited_ms: number;
  tries: number;
  next_retry_at: string | null;
  retry_now: boolean;
  message: string;
};
// The one job this device last started (kept across a refresh).
const SAVED_JOB_KEY = "voicetosong.job";
type SavedJob = { id: string; startedAt: number };
const saveJob = (job: SavedJob) => {
  try {
    localStorage.setItem(SAVED_JOB_KEY, JSON.stringify({ ...job, at: Date.now() }));
  } catch {
    /* storage off: the job still runs, only the restore is lost */
  }
};
const clearSavedJob = () => {
  try {
    localStorage.removeItem(SAVED_JOB_KEY);
  } catch {
    /* nothing to clear */
  }
};
const loadSavedJob = (): SavedJob | null => {
  try {
    const raw = localStorage.getItem(SAVED_JOB_KEY);
    if (!raw) return null;
    const j = JSON.parse(raw) as SavedJob & { at?: number };
    if (!j?.id || typeof j.id !== "string") return null;
    // A job older than an hour is closed on the server; do not chase it.
    if (!j.at || Date.now() - j.at > 60 * 60 * 1000) return null;
    return { id: j.id, startedAt: j.startedAt || j.at };
  } catch {
    return null;
  }
};
type JobView = {
  status: string;
  stage?: string;
  error?: string;
  result?: { audio_url: string; duration_seconds: number; style?: string } | null;
  waiting?: Wait | null;
  can_retry?: boolean;
  used?: { voice?: string; style?: string; voice_source?: string } | null;
};
type ApiErr = { error?: string; message?: string };
type Me = {
  signed_in?: boolean;
  email?: string;
  plan?: string;
  allowance?: { used: number; limit: number; period: string } | null;
  limits?: { upload_length_seconds?: number } | null;
};
type LibraryVoice = { id: string; name: string; licence?: string; available?: boolean };
type Msg = {
  kind: "error" | "info" | "notice";
  variant?: "empty" | "not_connected" | "maintenance" | "provider" | "quota" | "offline";
  title: string;
  body?: string;
  actions?: "upgrade" | "retry";
} | null;
type VoiceFile = { file: File; name: string; seconds: number; sizeMB: string; url: string };
type Result = { url: string; seconds: number; used?: { voice?: string; style?: string; voice_source?: string } | null };

function clock(totalSeconds: number) {
  const s = Math.max(0, Math.round(totalSeconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}
type Dl = { state: "locked" | "busy" | "ready"; note?: string };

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

// A take's real length, read from the container header itself. A browser's
// decodeAudioData can report a fraction of a real file (a VBR MP3 with no
// Xing/Info header, an estimate from the first frame), so the header is
// measured first and wins when it disagrees with the decode.
type HeaderLength = { seconds: number; format: "mp3" | "wav" };

const MP3_BITRATES: Record<string, number[]> = {
  "1-1": [0, 32, 64, 96, 128, 160, 192, 224, 256, 288, 320, 352, 384, 416, 448],
  "1-2": [0, 32, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320, 384],
  "1-3": [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320],
  "2-1": [0, 32, 48, 56, 64, 80, 96, 112, 128, 144, 160, 176, 192, 224, 256],
  "2-2": [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160],
  "2-3": [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160],
};
const MP3_RATES: Record<number, number[]> = { 1: [44100, 48000, 32000], 2: [22050, 24000, 16000], 25: [11025, 12000, 8000] };

function id3Length(bytes: Uint8Array, at: number): number {
  if (bytes[at] !== 0x49 || bytes[at + 1] !== 0x44 || bytes[at + 2] !== 0x33) return 0;
  const size = ((bytes[at + 6] & 0x7f) << 21) | ((bytes[at + 7] & 0x7f) << 14) | ((bytes[at + 8] & 0x7f) << 7) | (bytes[at + 9] & 0x7f);
  const footer = bytes[at + 5] & 0x10 ? 10 : 0;
  return 10 + size + footer;
}

// Walk every MPEG audio frame from the first frame to the end of the file.
// Summing the real frames is exact for CBR and VBR alike (a Xing count is only
// used when the frames do not add up, e.g. a file cut short).
function mp3Seconds(bytes: Uint8Array, view: DataView): number | null {
  let pos = 0;
  for (let guard = 0; guard < 4; guard += 1) {
    const tag = id3Length(bytes, pos);
    if (!tag) break;
    pos += tag;
  }
  // Find the first frame sync that a full, valid header stands behind.
  const end = bytes.length;
  let frames = 0;
  let firstRate = 0;
  let firstSpf = 0;
  let xingFrames = 0;
  while (pos + 4 <= end) {
    if (bytes[pos] !== 0xff || (bytes[pos + 1] & 0xe0) !== 0xe0) {
      pos += 1;
      continue;
    }
    const versionBits = (bytes[pos + 1] >> 3) & 0x03; // 0 = 2.5, 2 = 2, 3 = 1
    const layerBits = (bytes[pos + 1] >> 1) & 0x03; // 1 = III, 2 = II, 3 = I
    const brIdx = (bytes[pos + 2] >> 4) & 0x0f;
    const srIdx = (bytes[pos + 2] >> 2) & 0x03;
    const pad = (bytes[pos + 2] >> 1) & 0x01;
    const version = versionBits === 3 ? 1 : versionBits === 2 ? 2 : versionBits === 0 ? 25 : 0;
    const layer = layerBits === 3 ? 1 : layerBits === 2 ? 2 : layerBits === 1 ? 3 : 0;
    const rates = MP3_RATES[version];
    const rates0 = rates?.[srIdx];
    if (!version || !layer || !rates0 || brIdx === 0 || brIdx === 15 || srIdx === 3) {
      pos += 1;
      continue;
    }
    const table = MP3_BITRATES[`${version === 1 ? 1 : 2}-${layer}`];
    const bitrate = table?.[brIdx];
    if (!bitrate) {
      pos += 1;
      continue;
    }
    const spf = layer === 1 ? 384 : layer === 2 ? 1152 : version === 1 ? 1152 : 576;
    const frameLen =
      layer === 1
        ? Math.floor((12 * bitrate * 1000) / rates0 + pad) * 4
        : Math.floor((spf / 8) * ((bitrate * 1000) / rates0)) + pad;
    if (frameLen < 8 || pos + frameLen > end) {
      pos += 1;
      continue;
    }
    if (frames === 0) {
      firstRate = rates0;
      firstSpf = spf;
      // Xing/Info frame count: "Xing" or "Info" at 32/34/36 bytes into the frame.
      for (const at of [36, 34, 32]) {
        if (pos + at + 8 > end) continue;
        const tag = String.fromCharCode(...bytes.subarray(pos + at, pos + at + 4));
        if (tag !== "Xing" && tag !== "Info") continue;
        const flags = view.getUint32(pos + at + 4, false);
        if (flags & 0x0001) xingFrames = view.getUint32(pos + at + 8, false);
        break;
      }
    }
    frames += 1;
    pos += frameLen;
  }
  if (!frames || !firstRate) return null;
  const byFrames = (frames * firstSpf) / firstRate;
  if (xingFrames > frames) {
    return (xingFrames * firstSpf) / firstRate;
  }
  return byFrames;
}

function wavSeconds(bytes: Uint8Array, view: DataView): number | null {
  if (String.fromCharCode(...bytes.subarray(0, 4)) !== "RIFF" || String.fromCharCode(...bytes.subarray(8, 12)) !== "WAVE") return null;
  let pos = 12;
  let byteRate = 0;
  let dataSize = 0;
  let factSamples = 0;
  while (pos + 8 <= bytes.length) {
    const id = String.fromCharCode(...bytes.subarray(pos, pos + 4));
    const size = view.getUint32(pos + 4, true);
    if (id === "fmt " && pos + 16 <= bytes.length) {
      // fmt chunk body starts at pos + 8: channels @+10, sample rate @+12,
      // byte rate @+16 (the field is at pos + 8 + 8, not pos + 16).
      byteRate = view.getUint32(pos + 16, true) || (view.getUint32(pos + 12, true) * view.getUint16(pos + 10, true));
    } else if (id === "fact" && pos + 12 <= bytes.length) {
      factSamples = view.getUint32(pos + 8, true);
    } else if (id === "data") {
      // A streamed WAV announces 0xFFFFFFFF (or 0) for its data size: use what
      // is actually in the file.
      dataSize = size === 0 || size === 0xffffffff ? bytes.length - pos - 8 : Math.min(size, bytes.length - pos - 8);
      break;
    }
    pos += 8 + size + (size % 2);
  }
  if (byteRate > 0 && dataSize > 0) return dataSize / byteRate;
  return null;
}

// The length a visitor's file really has, from its header. Null when the
// container is not one this reads (the decoded length is then the answer).
export function headerSeconds(bytes: Uint8Array): HeaderLength | null {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const wav = wavSeconds(bytes, view);
  if (wav != null && Number.isFinite(wav) && wav > 0) return { seconds: wav, format: "wav" };
  const mp3 = mp3Seconds(bytes, view);
  if (mp3 != null && Number.isFinite(mp3) && mp3 > 0) return { seconds: mp3, format: "mp3" };
  return null;
}

async function decodeAudio(file: Blob): Promise<DecodedTake> {
  const Ctx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctx) throw new Error("no-audio-context");
  const ctx = new Ctx();
  try {
    const data = await file.arrayBuffer();
    const bytes = new Uint8Array(data);
    const buffer = await ctx.decodeAudioData(data);
    return withTakeSeconds(buffer, takeSeconds(bytes, buffer.duration));
  } finally {
    void ctx.close();
  }
}

export type DecodedTake = AudioBuffer & { takeSeconds: number };

// A decoder's number is kept only when the container agrees with it; otherwise
// the header wins, so a take that is really 8 s is timed 8 s.
function takeSeconds(bytes: Uint8Array, decoded: number): number {
  let header: HeaderLength | null = null;
  try {
    header = headerSeconds(bytes);
  } catch {
    header = null;
  }
  if (!header) return decoded;
  if (Number.isFinite(decoded) && decoded > 0 && Math.abs(header.seconds - decoded) <= 0.3) return decoded;
  return header.seconds;
}

// The buffer the rest of the tool reads (waveform, mix, length) carries the
// measured length: duration is made the take's length, and the sample data is
// padded or cut to exactly that many samples so playback ends when the take ends.
function withTakeSeconds(buffer: AudioBuffer, seconds: number): DecodedTake {
  if (!Number.isFinite(seconds) || seconds <= 0) {
    return Object.assign(buffer, { takeSeconds: buffer.duration }) as DecodedTake;
  }
  const frames = Math.round(seconds * buffer.sampleRate);
  if (frames > buffer.length) {
    const Ctx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    const ctx = new Ctx();
    try {
      const padded = ctx.createBuffer(buffer.numberOfChannels, frames, buffer.sampleRate);
      for (let ch = 0; ch < buffer.numberOfChannels; ch += 1) padded.copyToChannel(buffer.getChannelData(ch), ch);
      return Object.assign(padded, { takeSeconds: padded.duration }) as DecodedTake;
    } finally {
      void ctx.close();
    }
  }
  if (frames < buffer.length) {
    const Ctx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    const ctx = new Ctx();
    try {
      const cut = ctx.createBuffer(buffer.numberOfChannels, frames, buffer.sampleRate);
      for (let ch = 0; ch < buffer.numberOfChannels; ch += 1) {
        cut.copyToChannel(buffer.getChannelData(ch).slice(0, frames), ch);
      }
      return Object.assign(cut, { takeSeconds: cut.duration }) as DecodedTake;
    } finally {
      void ctx.close();
    }
  }
  return Object.assign(buffer, { takeSeconds: buffer.duration }) as DecodedTake;
}

function floatToInt16(input: Float32Array): Int16Array {
  const out = new Int16Array(input.length);
  for (let i = 0; i < input.length; i += 1) {
    const v = Math.max(-1, Math.min(1, input[i]));
    out[i] = v < 0 ? v * 0x8000 : v * 0x7fff;
  }
  return out;
}

async function encodeMp3(buffer: AudioBuffer, onPct: (pct: number) => void): Promise<Blob> {
  const { Mp3Encoder } = await import("@breezystack/lamejs");
  const left = floatToInt16(buffer.getChannelData(0));
  const right = buffer.numberOfChannels > 1 ? floatToInt16(buffer.getChannelData(1)) : left;
  const encoder = new Mp3Encoder(2, buffer.sampleRate, 128);
  const blockSize = 1152 * 20;
  const chunks: BlobPart[] = [];
  for (let i = 0; i < left.length; i += blockSize) {
    const part = encoder.encodeBuffer(
      left.subarray(i, i + blockSize),
      right.subarray(i, i + blockSize),
    );
    if (part.length > 0) chunks.push(new Uint8Array(part));
    onPct(62 + Math.min(26, Math.round((i / left.length) * 26)));
    if ((i / blockSize) % 4 === 0) await sleep(0);
  }
  const rest = encoder.flush();
  if (rest.length > 0) chunks.push(new Uint8Array(rest));
  return new Blob(chunks, { type: "audio/mpeg" });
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
}: {
  pricingHref: string;
}) {
  const strings = uiStringsFor("en");
  const [phase, setPhase] = useState<Phase>("idle");
  const [style, setStyle] = useState("pop");
  const [planCode, setPlanCode] = useState("");
  const [voiceChoice, setVoiceChoice] = useState("own");
  const [library, setLibrary] = useState<LibraryVoice[] | null>(LIBRARY_FALLBACK);
  const [voice, setVoice] = useState<VoiceFile | null>(null);
  const [reading, setReading] = useState(false);
  const [demoLoading, setDemoLoading] = useState(false);
  const runningRef = useRef(false);
  const recordingRequestRef = useRef(false);
  const [recording, setRecording] = useState(false);
  const [recordSecs, setRecordSecs] = useState(0);
  const [voicePlaying, setVoicePlaying] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const [jobId, setJobId] = useState<string | null>(null);
  const [chipNow, setChipNow] = useState(-1);
  const [pct, setPct] = useState(0);
  const [elapsed, setElapsed] = useState(0);
  const [msg, setMsg] = useState<Msg>(null);
  const [result, setResult] = useState<Result | null>(null);
  const [songPlaying, setSongPlaying] = useState(false);
  const [songAt, setSongAt] = useState(0);
  const [songDur, setSongDur] = useState(0);
  const [dl, setDl] = useState<Dl>({ state: "locked" });
  const [shared, setShared] = useState(false);
  const [shareLink, setShareLink] = useState<string | null>(null);
  const [blocker, setBlocker] = useState<string | null>(null);
  const [allowance, setAllowance] = useState<{ used: number; limit: number; period: string } | null>(null);

  const fileRef = useRef<HTMLInputElement | null>(null);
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
  // The plan's "Events" rules: one in-memory attempt_id per page load, carried
  // by every task event; starts beyond the first carry retry:true.
  const attemptIdRef = useRef<string | null>(null);
  const startCountRef = useRef(0);
  const startedAtRef = useRef(0);
  // The length the generate request actually carried, kept so the end-to-end
  // event can show that it matched the take that was measured.
  const songIdRequestSecondsRef = useRef(0);
  const sourceRef = useRef<"record" | "upload" | "example">("upload");
  // Which server step the current job is in, so an error names where it broke.
  const stepRef = useRef<string>("upload");
  const jobIdRef = useRef<string | null>(null);

  useEffect(() => {
    phaseRef.current = phase;
  }, [phase]);

  const [me, setMe] = useState<Me | null>(null);
  const [connected, setConnected] = useState<boolean | null>(null);
  const [wait, setWait] = useState<Wait | null>(null);
  const [offlineSince, setOfflineSince] = useState<number | null>(null);
  const [retrying, setRetrying] = useState(false);
  const canDownload = me?.plan === "creator" || me?.plan === "studio";
  // The engine takes a short take only: the server caps every take at 30 s.
  const planLimit = Math.min(me?.limits?.upload_length_seconds ?? 28, 28);
  // Ceiling the server enforces on the decoded take (from /api/generate/status); 28 s on the short-window engine.
  const [takeLimit, setTakeLimit] = useState<number>(0);
  // The take length the visitor is actually held to: the server's decoded-length
  // ceiling (/api/generate/status max_audio_seconds, 28 s on the bridge engine)
  // when it is known, never the plan's larger headline number.
  const songLimit = takeLimit > 0 ? Math.min(planLimit, takeLimit) : planLimit;
  const maxAudioSecondsRef = useRef(0);
  const songLimitRef = useRef(28);
  maxAudioSecondsRef.current = takeLimit;
  songLimitRef.current = songLimit;

  useEffect(() => {
    let alive = true;
    fetch("/api/auth/me")
      .then((r) => (r.ok ? r.json() : null))
      .then((j: Me | null) => {
        if (alive && j) {
          setMe(j);
          if (j.allowance) setAllowance({ used: j.allowance.used, limit: j.allowance.limit, period: j.allowance.period });
        }
      })
      .catch(() => {});
    fetch("/api/generate/voices")
      .then((r) => (r.ok ? r.json() : null))
      .then((j: { voices?: LibraryVoice[] } | null) => {
        // A voice the engine marks unavailable is not offered at all (the Worker
        // would refuse it with its reason), so nobody picks a voice that cannot sing.
        const usable = ((j && j.voices) || []).filter((v) => (v as { available?: boolean }).available !== false);
        if (alive && usable.length) setLibrary(usable);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);

  useEffect(
    () => () => {
      cancelRef.current.cancelled = true;
      if (voiceUrlRef.current) URL.revokeObjectURL(voiceUrlRef.current);
    },
    [],
  );

  const acceptFile = useCallback(
    async (file: File) => {
      if (phaseRef.current === "working") return;
      setMsg(null);
      setResult(null);
      setShared(false);
      setShareLink(null);
      setDl({ state: "locked" });
      setPhase("idle");
      setReading(true);
      try {
        if (file.size > 20 * 1024 * 1024) throw new Error("too-big");
        const buffer = await decodeAudio(file);
        // The take's measured length (container header first, decoder second) is
        // what the limit, the event and the generate request carry, so an 8 s
        // MP3 is 8 s here rather than the decoder's fraction of it.
        const takeLength = buffer.takeSeconds;
        if (takeLength < 1) throw new Error("too-short");
        // A take longer than the engine's ceiling is not refused: its first
        // maxTake seconds become the take (what the arrangement engine would
        // use anyway), uploaded as WAV so the bytes and the measured length
        // agree and the server never answers upload_duration_mismatch.
        const maxTake = maxAudioSecondsRef.current || songLimitRef.current;
        let upload: File = file;
        let trimmedNote = false;
        if (maxTake && takeLength > maxTake) {
          const trimmed = withTakeSeconds(buffer, maxTake);
          const channels = Array.from({ length: trimmed.numberOfChannels }, (_, c) => trimmed.getChannelData(c));
          upload = new File([encodeWav(channels, trimmed.sampleRate)], `${file.name.replace(/\.[^.]+$/, "")}-first-${Math.round(maxTake)}s.wav`, {
            type: "audio/wav",
          });
          trimmedNote = true;
          reportEvent("trimmed_to_limit", { tool: "voice-to-song", original_seconds: Math.round(takeLength), kept_seconds: Math.round(maxTake) });
        }
        reportEvent("upload", { tool: "voice-to-song", seconds: Math.round(takeLength), bytes: file.size });
        if (voiceUrlRef.current) URL.revokeObjectURL(voiceUrlRef.current);
        const url = URL.createObjectURL(upload);
        voiceUrlRef.current = url;
        setVoice({
          file: upload,
          name: upload.name,
          seconds: Math.min(takeLength, maxTake || takeLength),
          sizeMB: (upload.size / 1048576).toFixed(1),
          url,
        });
        requestAnimationFrame(() => drawWaveform(voiceCanvasRef.current, buffer));
        if (trimmedNote) {
          setMsg({ kind: "info", title: strings.takeTooLongTitle, body: strings.tooLongNote(Math.round(maxTake)) });
        }
      } catch (error) {
        reportEvent("task_error", {
          attempt_id: attemptId(),
          reason:
            error instanceof Error && error.message === "too-big"
              ? "too_large"
              : error instanceof Error && error.message === "too-long-decoded"
                ? "too_long"
                : error instanceof Error && error.message === "too-short"
                  ? "too_short"
                  : "unsupported_format",
          operation: "upload",
        });
        setPhase("error");
        if (error instanceof Error && error.message === "too-long-decoded") {
          setMsg({ kind: "error", title: strings.takeTooLongTitle, body: strings.takeTooLongBody });
        } else {
          setMsg({ kind: "error", title: strings.readErrorTitle, body: strings.readErrorBody });
        }
      } finally {
        setReading(false);
      }
    },
    [strings],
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
    setMsg(null);
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      setPhase("error");
      setMsg({ kind: "error", title: strings.micDeniedTitle, body: strings.micDeniedBody });
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mimeType = MediaRecorder.isTypeSupported("audio/webm") ? "audio/webm" : "audio/mp4";
      const rec = new MediaRecorder(stream, { mimeType });
      chunksRef.current = [];
      rec.ondataavailable = (e) => {
        if (e.data.size > 0) chunksRef.current.push(e.data);
      };
      rec.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        setRecording(false);
        const blob = new Blob(chunksRef.current, { type: mimeType });
        if (blob.size > 2000) {
          const ext = mimeType.includes("webm") ? "webm" : "m4a";
          sourceRef.current = "record";
          void acceptFile(new File([blob], `voice-recording.${ext}`, { type: mimeType }));
        }
      };
      recorderRef.current = rec;
      rec.start();
      recordingRequestRef.current = false;
      setRecording(true);
      setRecordSecs(0);
      const startedAt = Date.now();
      recordTimerRef.current = window.setInterval(() => {
        const secs = Math.round((Date.now() - startedAt) / 1000);
        setRecordSecs(secs);
        if (secs >= songLimit) stopRecording();
      }, 500);
    } catch {
      recordingRequestRef.current = false;
      setPhase("error");
      setMsg({ kind: "error", title: strings.micDeniedTitle, body: strings.micDeniedBody });
    }
  }, [strings, takeLimit, stopRecording, acceptFile]);

  const readAllowance = (res: Response) => {
    const used = res.headers.get("X-Allowance-Used");
    const lim = res.headers.get("X-Allowance-Limit");
    const period = res.headers.get("X-Allowance-Period");
    if (used !== null && lim !== null) {
      setAllowance({ used: Number(used), limit: Number(lim), period: period || "day" });
    }
  };

  const loadDemo = async () => {
    if (demoLoading) return;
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

  const attemptId = () => {
    if (!attemptIdRef.current) {
      if (typeof crypto !== "undefined" && typeof crypto.getRandomValues === "function") {
        const bytes = new Uint8Array(8);
        crypto.getRandomValues(bytes);
        attemptIdRef.current = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
      } else {
        attemptIdRef.current = Math.random().toString(16).slice(2, 18);
      }
    }
    return attemptIdRef.current;
  };
  const authState = () =>
    me?.signed_in ? (me?.plan === "creator" || me?.plan === "studio" ? "paid" : "free") : "anon";
  const voiceChoiceLabel = () => (voiceChoice === "own" ? "my_voice" : "library");
  const planCodeNow = () => me?.plan ?? "free";
  const inputMethodLabel = () => (recording || voice?.name.startsWith("voice-recording") ? "record" : "upload");

  const failFrom = (status: number, body: ApiErr) => {
    const err = String(body?.error ?? "");
    clearSavedJob();
    setPhase("error");
    if (err === "api_key_missing") {
      setBlocker("api_key_missing");
      setConnected(false);
      setMsg({ kind: "notice", title: strings.notConnectedTitle, body: strings.notConnectedBody });
      return;
    }
    // The legacy provider is off and the arrangement bridge is not connected or
    // is down: say so where the result would appear, never a 500 or a still
    // button. The daily free song is not spent, so the press is not blocked.
    if (err === "service_unavailable" || status === 503) {
      setBlocker("service_unavailable");
      reportEvent("task_error", { attempt_id: attemptId(), reason: "service_unavailable", operation: stepRef.current });
      setMsg({ kind: "notice", variant: "maintenance", title: strings.maintenanceTitle, body: strings.maintenanceBody });
      return;
    }
    if (status === 429 || err === "site_daily_cap") {
      setMsg({ kind: "error", title: strings.siteCapTitle, body: strings.siteCapBody });
      return;
    }
    if (status === 401 || err === "login_required") {
      setMsg({
        kind: "error",
        title: strings.quotaAnonTitle,
        body: strings.quotaAnonBody(allowance?.limit ?? 1),
        actions: "upgrade",
      });
      return;
    }
    if (status === 402 || err === "quota_exhausted") {
      reportEvent("paywall_shown", { where: "result", reason: "limit" });
      setMsg({
        kind: "error",
        title: strings.quotaUserTitle,
        body: `${strings.quotaUserBody(planName(), allowance?.limit ?? 30)} ${strings.quotaWaitBody}`,
        actions: "upgrade",
      });
      return;
    }
    reportEvent("task_error", { attempt_id: attemptId(), reason: err || "provider_error", operation: stepRef.current });
    setMsg({
      kind: "error",
      title: strings.providerErrorTitle,
      body: strings.providerErrorBody,
      actions: "retry",
    });
  };

  useEffect(() => {
    // /?voice=<id>#take arrives from the library page: preselect that voice.
    const wanted = new URLSearchParams(window.location.search).get("voice");
    if (!wanted) return;
    const id = wanted.replace(/^lib:/, "");
    setVoiceChoice(!id || id === "own" || id === "my-voice" ? "own" : `lib:${id}`);
  }, []);

  // Is the song engine connected? Ask before anyone records, so a visitor is
  // told once, up front, instead of watching a run fail a second after it starts.
  useEffect(() => {
    let alive = true;
    fetch("/api/generate/status")
      .then((r) => (r.ok ? r.json() : null))
      .then((j: { connected?: boolean; reason?: string; max_audio_seconds?: number } | null) => {
        if (!alive || !j || typeof j.connected !== "boolean") return;
        if (typeof j.max_audio_seconds === "number") setTakeLimit(j.max_audio_seconds);
        setConnected(j.connected);
        // The self-hosted arrangement bridge is the only engine: while it is not
        // connected the studio says it is in maintenance (never a dead button).
        if (!j.connected) {
          setBlocker(j.reason === "bridge_not_configured" ? "service_unavailable" : "api_key_missing");
        }
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [strings]);

  const pollJob = async (
    id: string,
    ticket: Ticket,
    startedAt: number,
    creep: (waitedSec: number) => void,
  ): Promise<JobView | null> => {
    for (;;) {
      await sleep(3000);
      if (ticket.cancelled) return null;
      creep(Math.round((Date.now() - startedAt) / 1000));
      if (Date.now() - startedAt > 10 * 60 * 1000) throw new Error("timeout");
      const offlineFor = offlineSince == null ? 0 : Date.now() - offlineSince;
      // A status request may hold the socket while a server step runs, so it
      // gets its own deadline; an aborted or failed poll is a real failure and
      // is surfaced, never skipped in silence.
      let res: Response;
      try {
        res = await fetch(`/api/generate/${id}`, { signal: AbortSignal.timeout(110_000) });
      } catch (e) {
        if (ticket.cancelled) return null;
        // The site could not be reached: keep the job and try again for a
        // while, showing how long we have been offline, before giving up.
        const since = offlineSince ?? Date.now();
        if (offlineSince == null) setOfflineSince(since);
        if (Date.now() - since > 90_000) throw new Error("status_unreachable");
        continue;
      }
      if (!res.ok) {
        if (res.status >= 500 || res.status === 429) {
          const since = offlineSince ?? Date.now();
          if (offlineSince == null) setOfflineSince(since);
          if (Date.now() - since > 90_000) throw new Error("status_unreachable");
          continue;
        }
        continue;
      }
      if (offlineSince != null) setOfflineSince(null);
      readAllowance(res);
      const j = (await res.json()) as JobView;
      setWait(j.waiting ?? null);
      if (j.status === "failed" || j.status === "error") throw new Error(j.error ?? "provider_error");
      if (j.status === "done" && j.result) return j;
      if (j.stage === "awaiting_mix") return j;
    }
  };

  // After a refresh, pick the job up again: the server still holds it.
  useEffect(() => {
    const saved = loadSavedJob();
    if (!saved || !saved.id) return;
    const ticket = { cancelled: false };
    setJobId(saved.id);
    jobIdRef.current = saved.id;
    setPhase("working");
    (async () => {
      try {
        const r = await fetch(`/api/generate/${saved.id}`);
        const j = (await r.json().catch(() => ({}))) as JobView & ApiErr;
        if (ticket.cancelled) return;
        if (r.ok && j.result) finish(j.result);
        else if (r.ok && j.status === "working") {
          const v = await pollJob(saved.id, ticket, saved.startedAt || Date.now(), (w) =>
            setPct((p) => (p >= 58 ? p : Math.min(55, 14 + w * 0.6))),
          );
          if (!ticket.cancelled && v) {
            if (v.result) finish(v.result);
            else if (v.status === "error") failFrom(500, { error: v.error || "provider_error" } as ApiErr);
          }
        } else if (r.ok && j.can_retry) {
          clearSavedJob();
          setPhase("error");
          setMsg({ kind: "error", title: strings.readErrorTitle, body: strings.resumeLostBody });
        } else {
          clearSavedJob();
          setPhase("idle");
          setMsg({ kind: "notice", title: strings.notConnectedTitle, body: strings.resumeLostBody });
        }
      } catch {
        if (!ticket.cancelled) {
          setOfflineSince((s) => s ?? Date.now());
          setPhase("working");
        }
      }
    })();
    return () => {
      ticket.cancelled = true;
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
    songSeconds: number,
    onPct: (p: number) => void,
  ): Promise<Blob> => {
    if (!voice) throw new Error("no-voice");
    const backingRes = await fetch(`/api/generate/${id}/audio?stem=backing`);
    if (!backingRes.ok) throw new Error("backing-missing");
    const [voiceBuf, backingBuf] = await Promise.all([
      decodeAudio(voice.file),
      decodeAudio(await backingRes.blob()),
    ]);
    const sr = 44100;
    // The take's measured length is the one the generate request carried, so the
    // mix is cut to it rather than the decoder's fraction of the file.
    const takeSec = voiceBuf.takeSeconds;
    // The backing is only as long as the length the request carried, so it is the
    // third bound; the voice start is clamped to the take itself.
    const dur = Math.max(1, Math.min(takeSec, backingBuf.duration, songSeconds + 0.8));
    let start = 0;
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
    voiceSrc.start(0, lead, Math.max(0.1, takeSec - lead));
    backSrc.start(0);
    const mixed = await offline.startRendering();
    mixBufferRef.current = mixed;
    mixFactsRef.current = {
      voiceSeconds: takeSec,
      voiceRate: voiceBuf.sampleRate,
      backingSeconds: backingBuf.duration,
      backingRate: backingBuf.sampleRate,
      lead,
      style,
    };
    onPct(62);
    return encodeMp3(mixed, onPct);
  };
  // Readable facts that explain an offset or noise in the mix, so a mix failure says why instead of a generic error.
  const mixDiagnostics = () => {
    const f = mixFactsRef.current;
    const bits = [
      `voice take ${f.voiceSeconds.toFixed(1)} s at ${f.voiceRate} Hz`,
      `leading silence ${f.lead.toFixed(2)} s`,
      `backing ${f.backingSeconds.toFixed(1)} s at ${f.backingRate} Hz`,
    ];
    if (f.style) bits.push(`style ${f.style}`);
    return bits.join(", ");
  };

  const finish = (r: {
    audio_url: string;
    duration_seconds: number;
    used?: { voice?: string; style?: string; voice_source?: string } | null;
  }) => {
    clearSavedJob();
    setResult({ url: r.audio_url, seconds: r.duration_seconds, used: r.used ?? null });
    setSongDur(r.duration_seconds);
    setSongAt(0);
    setSongPlaying(false);
    setMsg(null);
    setPhase("success");
    reportEvent("task_complete", {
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
    });
    // The whole loop, proved on this run: the take that was uploaded, the length
    // the generate request carried, and the mix the visitor can play. Emitted only
    // when the backing returned and the browser actually mixed the result.
    const mixed = mixFactsRef.current;
    if (r.audio_url && mixed) {
      reportEvent("song_e2e_success", {
        tool: "voice-to-song",
        song_id: jobIdRef.current ?? "",
        style,
        voice_source: sourceRef.current,
        taking_seconds: Math.round(mixed.voiceSeconds * 100) / 100,
        request_seconds: songIdRequestSecondsRef.current,
        backing_seconds: Math.round(mixed.backingSeconds * 100) / 100,
        mix_seconds: Math.round((mixBufferRef.current?.duration ?? 0) * 100) / 100,
        result_seconds: r.duration_seconds,
      });
    }
    setDl({ state: "locked" });
    const mixedBuf = mixBufferRef.current;
    if (mixedBuf) {
      requestAnimationFrame(() => drawWaveform(songCanvasRef.current, mixedBuf));
    }
    requestAnimationFrame(() => resultRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" }));
  };

  const run = useCallback(async () => {
    if (phaseRef.current === "working") return;
    if (!voice) {
      setPhase("error");
      setBlocker(null);
      setMsg({ kind: "error", variant: "empty", title: strings.needVoice, body: strings.needVoiceBody });
      return;
    }
    const pressedAt = Date.now();
    const startedAt = pressedAt;
    const ticket: Ticket = { cancelled: false };
    cancelRef.current = ticket;
    setBlocker(null);
    setMsg(null);
    setResult(null);
    setShared(false);
    setShareLink(null);
    setDl({ state: "locked" });
    // The visitor has started the tool: report it now, whatever the engine says
    // below (the press with a take loaded is the start, as owner-accounts.md
    // "Events" defines task_start: the visitor starts the core action).
    startCountRef.current += 1;
    startedAtRef.current = startedAt;
    reportEvent("task_start", {
      tool: "voice-to-song",
      attempt_id: attemptId(),
      source: sourceRef.current,
      voice_choice: voiceChoiceLabel(),
      style,
      auth_state: authState(),
      input_method: inputMethodLabel(),
      ...(startCountRef.current > 1 ? { retry: true } : {}),
    });
    setPhase("working");
    setPct(8);
    setChipNow(0);
    setElapsed(0);
    const tick = window.setInterval(() => setElapsed(Math.round((Date.now() - startedAt) / 1000)), 1000);
    // The request carries the take's own measured length (to a tenth of a second),
    // never a whole-second rounding of it: the Worker clamps the backing and the
    // mix to the duration it is sent, so 8.4 s must be sent as 8.4, not 8.
    const songSeconds = Math.min(Math.round(voice.seconds * 10) / 10, songLimit);
    try {
      // The engine may have been connected after this page loaded, so a press
      // asks it once more before spending the visitor's take on an upload. If it
      // is still away, the visitor gets the same honest notice — shown after the
      // working state has been visible for a beat.
      if (connected === false) {
        const again = await fetch("/api/generate/status", { cache: "no-store" })
          .then((res) =>
            res.ok
              ? (res.json() as Promise<{ connected?: boolean; max_audio_seconds?: number; reason?: string }>)
              : null,
          )
          .catch(() => null);
        if (again && typeof again.max_audio_seconds === "number") setTakeLimit(again.max_audio_seconds);
        if (!again || again.connected === false) {
          const down = !again || again.reason === "bridge_not_configured";
          reportEvent("task_error", {
            attempt_id: attemptId(),
            reason: down ? "service_unavailable" : "not_connected",
            operation: "preflight",
          });
          await holdBusy(pressedAt);
          setBlocker(down ? "service_unavailable" : "api_key_missing");
          // The press ends in a failure state a visitor (and a test) can see,
          // never back in "idle": the run stopped without a song.
          setPhase("error");
          setMsg(
            down
              ? { kind: "notice", variant: "maintenance", title: strings.maintenanceTitle, body: strings.maintenanceBody }
              : {
                  kind: "notice",
                  variant: "not_connected",
                  title: strings.notConnectedTitle,
                  body: strings.notConnectedBody,
                },
          );
          return;
        }
        setConnected(true);
      }
      const fd = new FormData();
      fd.append("source", voice.file);
      fd.append("style", style);
      fd.append("voice", voiceChoice);
      fd.append("duration", String(songSeconds));
      songIdRequestSecondsRef.current = songSeconds;
      if (planCode.trim()) fd.append("plan_code", planCode.trim());
      const res = await fetch("/api/generate", { method: "POST", body: fd });
      const body = (await res.json().catch(() => ({}))) as ApiErr & { job?: { id?: string } };
      readAllowance(res);
      if (!res.ok) {
        await holdBusy(pressedAt);
        failFrom(res.status, body);
        return;
      }
      const id = body?.job?.id ? String(body.job.id) : "";
      if (!id) throw new Error("no-job");
      stepRef.current = "backing";
      setChipNow(1);
      setJobId(id);
      jobIdRef.current = id;
      // The job is kept on this device, so a refresh or a bridge drop does not lose it.
      saveJob({ id, startedAt: Date.now() });
      setWait(null);
      setOfflineSince(null);
      setPct(14);
      let job = await pollJob(id, ticket, startedAt, (waited) =>
        setPct((p) => (p >= 58 ? p : Math.min(55, 14 + waited * 0.6))),
      );
      if (!job || ticket.cancelled) return;
      if (!job.result) {
        setChipNow(2);
        setPct(60);
        const mixBlob = await buildMix(id, songSeconds, (p) => setPct(p));
        if (ticket.cancelled) return;
        const fd2 = new FormData();
        fd2.append("mix", new File([mixBlob], "mix.mp3", { type: "audio/mpeg" }));
        const mixRes = await fetch(`/api/generate/${id}/mix`, { method: "POST", body: fd2 });
        const mixBody = (await mixRes.json().catch(() => ({}))) as JobView & ApiErr;
        readAllowance(mixRes);
        if (!mixRes.ok) {
          failFrom(mixRes.status, mixBody);
          return;
        }
        if (mixBody.status === "done" && mixBody.result) {
          job = mixBody;
        } else {
          setChipNow(3);
          setPct(86);
          stepRef.current = "convert";
          job = (await pollJob(id, ticket, startedAt, () =>
            setPct((p) => Math.min(95, Math.max(p, 86))),
          )) as JobView;
          if (!job || ticket.cancelled) return;
        }
      }
      if (ticket.cancelled || !job.result) return;
      setPct(100);
      finish(job.result);
    } catch (error) {
      if (!ticket.cancelled) {
        const reason =
          error instanceof Error && ["timeout", "status_unreachable", "backing-missing"].includes(error.message)
            ? error.message
            : stepRef.current === "mix"
              ? "mix_failed"
              : "provider_error";
        reportEvent("task_error", {
          attempt_id: attemptId(),
          reason,
          operation: stepRef.current,
          tool: "voice-to-song",
          ...(stepRef.current === "mix" ? { detail: mixDiagnostics() } : {}),
        });
        await holdBusy(pressedAt);
        setPhase("error");
        setMsg(
          reason === "timeout"
            ? { kind: "error", title: strings.timeoutErrorTitle, body: strings.timeoutErrorBody, actions: "retry" }
            : reason === "mix_failed"
            ? { kind: "error", title: strings.mixErrorTitle, body: `${strings.mixErrorBody} ${mixDiagnostics()}.`, actions: "retry" }
            : reason === "service_unavailable"
            ? { kind: "notice", variant: "maintenance", title: strings.maintenanceTitle, body: strings.maintenanceBody }
            : { kind: "error", title: strings.providerErrorTitle, body: strings.providerErrorBody, actions: "retry" },
        );
      }
    } finally {
      window.clearInterval(tick);
    }
  }, [voice, style, voiceChoice, planCode, songLimit, strings, connected]);

  const onPrimary = () => {
    if (phaseRef.current === "working") return;
    if (!voice) {
      setPhase("error");
      setBlocker(null);
      setMsg({ kind: "error", variant: "empty", title: strings.needVoice, body: strings.needVoiceBody });
      return;
    }
    void run();
  };

  // A failed generation keeps the visitor's recording: one button starts a
  // fresh job from it instead of leaving a dead end.
  const retry = () => {
    setMsg(null);
    setPhase("idle");
    void run();
  };

  const download = async () => {
    if (!jobId || !result) return;
    setDl({ state: "busy" });
    try {
      const res = await fetch(`/api/generate/${jobId}/download`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code: planCode.trim() || undefined }),
      });
      const body = (await res.json().catch(() => ({}))) as ApiErr & { url?: string };
      if (res.ok && body?.url) {
        const fileRes = await fetch(body.url);
        const blob = await fileRes.blob();
        const href = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = href;
        a.download = `voicetosong-${style}-${jobId.slice(0, 8)}.mp3`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        reportEvent("export", {
          attempt_id: attemptId(),
          song_id: jobId,
          plan: planCodeNow(),
          format: "mp3",
        });
        window.setTimeout(() => URL.revokeObjectURL(href), 4000);
        setDl({ state: "ready" });
        return;
      }
      reportEvent("paywall_shown", { where: "download", reason: "export" });
      setDl({ state: "locked", note: body?.message || strings.downloadGateBody });
    } catch {
      setDl({ state: "locked", note: strings.downloadGateBody });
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
      await navigator.clipboard.writeText(url);
      setShared(true);
      reportEvent("export", {
        attempt_id: attemptId(),
        song_id: jobId,
        plan: planCodeNow(),
        format: "mp3",
      });
      reportEvent("share_created", { song_id: jobId, auth_state: authState() });
      window.setTimeout(() => setShared(false), 2500);
    } catch {
      setShared(false);
    }
  };

  const reset = () => {
    cancelRef.current.cancelled = true;
    stopRecording();
    setPhase("idle");
    setResult(null);
    setMsg(null);
    setJobId(null);
    jobIdRef.current = null;
    clearSavedJob();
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
    if (fileRef.current) fileRef.current.value = "";
  };

  const loadDemoFile = async () => {
    setMsg(null);
    try {
      // A real 8.000 s, 16 kHz mono take converted from the source recording with
      // ffmpeg (scripts/make-sample-wav.mjs), so the sample's measured length is
      // the length the generate request carries.
      const res = await fetch("/sounds/sample-voice-8s.wav");
      if (!res.ok) throw new Error("demo");
      const blob = await res.blob();
      sourceRef.current = "example";
      await acceptFile(new File([blob], "sample-voice-8s.wav", { type: "audio/wav" }));
    } catch {
      setPhase("error");
      setMsg({ kind: "error", title: strings.readErrorTitle, body: strings.readErrorBody });
    }
  };

  // The visible state flips on the click itself (a slow media element must not
  // make the button look dead); onPlay/onPause correct it if the browser
  // refuses the play() call.
  const toggleVoice = () => {
    const el = voiceAudioRef.current;
    if (!el) return;
    if (el.paused) {
      setVoicePlaying(true);
      void el.play().catch(() => setVoicePlaying(false));
    } else {
      el.pause();
      setVoicePlaying(false);
    }
  };

  const toggleSong = () => {
    const el = songAudioRef.current;
    if (!el) return;
    if (el.paused) {
      setSongPlaying(true);
      void el.play().catch(() => setSongPlaying(false));
    } else {
      el.pause();
      setSongPlaying(false);
    }
  };

  const styleLabel =
    style === "pop" ? strings.stylePop : style === "ballad" ? strings.styleBallad : strings.styleEdm;

  const chips = [
    strings.stageUploaded,
    strings.stageBacking,
    strings.stageMixing,
    ...(voiceChoice === "own" ? [] : [strings.stageVocals]),
    strings.stageDone,
  ];
  const stageLine =
    chipNow === 1
      ? strings.stageLineBacking
      : chipNow === 2
        ? strings.stageLineMixing
        : chipNow === 3 && voiceChoice !== "own"
          ? strings.stageLineConverting
          : "";

  const primaryLabel =
    phase === "working" ? strings.primaryWorking : voice ? strings.primaryReady : strings.primaryNotReady;

  return (
    <div className="tool-zone">
      <section
        className="tool-card"
        data-capability="voice-to-song"
        data-operation="tool-spec"
        data-state={phase}
        aria-busy={phase === "working" ? true : undefined}
        data-tool-blocker={blocker ?? undefined}
        data-tool-implementation={blocker ? "unsupported" : undefined}
      >
        <div className={`tool-row${voice ? " tool-row--single" : ""}`}>
          {voice ? (
            <label
              className={`dropzone dropzone--swap${dragOver ? " is-over" : ""}${phase === "error" && !voice ? " is-missing" : ""}`}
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
                if (f) void acceptFile(f);
              }}
            >
              <input
                ref={fileRef}
                type="file"
                className="vh-input"
                accept="audio/*,.mp3,.wav,.m4a,.aac,.ogg,.webm"
                name="take" data-tool-input="take"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) void acceptFile(f);
                }}
              />
              <strong>{strings.dropSwap}</strong>
              <span className="dz-choose">{strings.dropChoose}</span>
            </label>
          ) : (
            <>
              <button
                type="button"
                className={`record-btn${recording ? " is-recording" : ""}`}
                onClick={recording ? stopRecording : startRecording}
                disabled={reading}
              >
                <span>{recording ? strings.recordStop : strings.recordStart}</span>
                {recording ? (
                  <span className="record-timer">
                    {strings.recordTimerLabel} {fmtTime(recordSecs)}
                  </span>
                ) : null}
              </button>
              <label
                className={`dropzone${dragOver ? " is-over" : ""}${phase === "error" && !voice ? " is-missing" : ""}`}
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
                  if (f) void acceptFile(f);
                }}
              >
                <input
                  ref={fileRef}
                  type="file"
                  className="vh-input"
                  accept="audio/*,.mp3,.wav,.m4a,.aac,.ogg,.webm"
                  name="take" data-tool-input="take"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) void acceptFile(f);
                  }}
                />
                <strong>{strings.dropTitle}</strong>
                <span className="field-hint">{reading ? strings.readingFile : strings.dropHint}</span>
                <span className="dz-choose">{strings.dropChoose}</span>
              </label>
            </>
          )}
        </div>
        {voice ? (
          <div className="voice-ready">
            <div className="voice-ready__meta">
              <div className="voice-ready__name">{voice.name}</div>
              <div className="voice-ready__facts">
                {fmtTime(voice.seconds)}, {voice.sizeMB} MB
                {voice.seconds > songLimit ? `, ${strings.tooLongNote(songLimit)}` : ""}
              </div>
              <canvas ref={voiceCanvasRef} className="waveform" width={600} height={60} aria-hidden="true" />
            </div>
            <div className="voice-ready__actions">
              <button
                type="button"
                className={`icon-btn${voicePlaying ? " is-playing" : ""}`}
                onClick={toggleVoice}
                aria-label={voicePlaying ? strings.voicePause : strings.voicePreview}
                aria-pressed={voicePlaying}
              >
                {voicePlaying ? <PauseIcon /> : <PlayIcon />}
                <span>{voicePlaying ? strings.voicePause : strings.voicePreview}</span>
              </button>
              <button type="button" className="link-quiet" onClick={reset}>
                {strings.voiceReplace}
              </button>
            </div>
          </div>
        ) : null}
        <audio ref={voiceAudioRef} src={voice?.url} preload="metadata" onPlay={() => setVoicePlaying(true)} onPause={() => setVoicePlaying(false)} onEnded={() => setVoicePlaying(false)} />
        <div className="tool-controls">
          <div className="field">
            <label htmlFor="vts-style">{strings.styleLabel}</label>
            <select
              id="vts-style"
              className="select"
              data-tool-input="style"
              value={style}
              onChange={(e) => setStyle(e.target.value)}
            >
              <option value="pop">{strings.stylePop}</option>
              <option value="ballad">{strings.styleBallad}</option>
              <option value="edm">{strings.styleEdm}</option>
            </select>
          </div>
          <div className="field">
            <label htmlFor="vts-voice">{strings.voiceLabel}</label>
            <select id="vts-voice" className="select" data-tool-input="voice" value={voiceChoice} onChange={(e) => setVoiceChoice(e.target.value)}>
              <option value="own">{strings.voiceOwn}</option>
              {library?.length ? (
                <optgroup label={strings.voiceLibLabel}>
                  {library.filter((v) => v.available !== false).map((v) => (
                    <option key={v.id} value={`lib:${v.id}`}>
                      {v.name}{v.licence ? ` — ${v.licence}` : ""}
                    </option>
                  ))}
                </optgroup>
              ) : null}
            </select>
            {library?.length ? null : <p className="field-hint">{strings.voiceLibEmpty}</p>}
          </div>
        </div>
        <div className="tool-primary-zone capability-actions">
          <button
            type="button"
            className="btn btn--primary btn--big primary"
            data-tool-primary
            data-jtbd-action="generate-song"
            data-tool-state={phase === "working" ? "working" : "ready"}
            disabled={phase === "working"}
            aria-busy={phase === "working" ? true : undefined}
            aria-disabled={!voice || phase === "working" ? true : undefined}
            onClick={onPrimary}
          >
            {phase === "working" ? <span className="btn-spinner" aria-hidden="true" /> : null}
            <span>{primaryLabel}</span>
          </button>
          {allowance ? (
            <p className="tool-allowance">{strings.allowanceLine(allowance.used, allowance.limit, allowance.period)}</p>
          ) : null}
          <p className="tool-allowance tool-engine">{strings.engineLine}</p>
        </div>
        <p className="tool-limit" data-tool-limit="upload">
          {voice
            ? strings.clipLimit(fmtTime(voice.seconds), `${songLimit} seconds`)
            : strings.uploadLimit(`${songLimit} seconds`, false)}
        </p>
        <details className="tool-more">
          <summary>{strings.moreOptions}</summary>
          <div className="tool-more-body">
            <div className="field">
              <label htmlFor="vts-plan">{strings.planCodeLabel}</label>
              <input
                id="vts-plan"
                className="input"
                type="text"
                data-tool-input="plan_code"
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
          {phase === "idle" && !msg ? (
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
              <p className="stage-line">
                {stageLine}
                {stageLine ? " " : ""}
                {strings.elapsedLine(elapsed)}
              </p>
              {offlineSince ? (
                <p className="stage-line" data-tool-offline>
                  {strings.offlineLine(clock(elapsed), clock(Math.round((Date.now() - offlineSince) / 1000)))}
                </p>
              ) : null}
              {wait ? (
                <div className="tool-wait" data-tool-wait data-wait-reason={wait.reason}>
                  <p>
                    <strong>
                      {wait.reason === "bridge_busy" ? strings.waitBusyTitle : strings.waitOfflineTitle}
                    </strong>{" "}
                    {strings.waitLine(wait.tries, clock(Math.round(wait.waited_ms / 1000)), wait.next_retry_at)}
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
          {msg ? (
            <div
              className={`tool-message tool-message--${msg.kind}`}
              data-tool-message={msg.variant ?? msg.kind}
              role={msg.kind === "error" ? "alert" : "status"}
            >
              <h3>{msg.title}</h3>
              {msg.body ? <p>{renderCopy(msg.body)}</p> : null}
              {msg.actions === "upgrade" ? (
                <div className="message-actions">
                  <a className="link-quiet" href={pricingHref}>
                    {strings.quotaUpgrade}
                  </a>
                  <AppHook variant="quota" />
                </div>
              ) : null}
              {msg.actions === "retry" ? (
                <div className="message-actions">
                  <button type="button" className="btn-secondary tool-retry" onClick={retry}>
                    {strings.retryAction}
                  </button>
                </div>
              ) : null}
            </div>
          ) : null}
          {phase === "success" && result ? (
            <div className="tool-result" ref={resultRef}>
              <div className="result-title">
                <h3>{strings.resultTitle}</h3>
                <p className="result-facts">
                  {result.used?.voice && result.used?.style
                    ? strings.usedLine(result.used.style, result.used.voice, String(result.used.voice_source ?? "your recording"))
                    : strings.songOf(styleLabel, voiceChoice === "own" ? strings.ownVoiceShort : ((library ?? []).find((v) => `lib:${v.id}` === voiceChoice)?.name ?? voiceChoice))}, {fmtTime(result.seconds)}
                </p>
              </div>
              <div className="player">
                <button
                  type="button"
                  className="play-btn"
                  onClick={toggleSong}
                  aria-label={songPlaying ? strings.pause : strings.play}
                  aria-pressed={songPlaying}
                >
                  {songPlaying ? <PauseIcon /> : <PlayIcon />}
                </button>
                <div className="result-wave">
                  <canvas ref={songCanvasRef} className="waveform" width={600} height={60} aria-hidden="true" />
                </div>
              </div>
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
                onPause={() => setSongPlaying(false)}
                onEnded={() => setSongPlaying(false)}
                onTimeUpdate={(e) => setSongAt(e.currentTarget.currentTime)}
                onLoadedMetadata={(e) => setSongDur(e.currentTarget.duration || result.seconds)}
              />
              <div className="result-actions">
                {canDownload || planCode.trim() ? (
                  <button type="button" className="btn btn--secondary" onClick={() => void download()} disabled={dl.state === "busy"}>
                    {dl.state === "busy" ? strings.downloadPreparing : dl.state === "ready" ? strings.downloadReady : strings.downloadLocked}
                  </button>
                ) : (
                  <a className="link-quiet" href={pricingHref}>{strings.upgradeCta}</a>
                )}
                <button type="button" className="btn btn--secondary" onClick={() => void share()}>
                  {shared ? strings.shareCopied : strings.shareAction}
                </button>
                <button type="button" className="link-quiet" onClick={reset}>
                  {strings.resetAction}
                </button>
              </div>
              {dl.note ? <p className="tool-note">{dl.note}</p> : null}
              {dl.state === "ready" ? <AppHook variant="download" /> : null}
              <AppHook variant="result" />
              {shareLink ? (
                <p className="tool-note">
                  <code>{shareLink}</code>
                </p>
              ) : null}
            </div>
          ) : null}
        </div>
        <div className="demo-block">
          <p className="demo-row">
            {strings.demoTitle}{" "}
            <button type="button" className="demo-btn" data-shipsite-example disabled={demoLoading} aria-busy={demoLoading} onClick={() => void loadDemo()}>
              {demoLoading ? strings.readingFile : strings.demoAction}
            </button>{" "}
            {strings.demoNote}
          </p>
          <p className="demo-credit" data-shipsite-example-credit>{strings.demoCredit}</p>
        </div>
      </section>
    </div>
  );
}

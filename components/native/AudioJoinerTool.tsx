"use client";

// /audio-joiner/ tool: the visitor imports two or more of their own local
// recordings, orders and previews them, and the segments are stitched and
// encoded to MP3 in the browser. There is no upload anywhere in this file —
// previews use blob object URLs and the join runs on decoded AudioBuffers
// on the device.

import { useEffect, useRef, useState } from "react";

import { decodeAudio } from "@/lib/audio/decode";
import { encodeMp3 } from "@/lib/encode-mp3";

type Segment = {
  id: string;
  name: string;
  size: number;
  duration: number;
  sampleRate: number;
  url: string;
  buffer: AudioBuffer;
};

type JoinResult = {
  url: string;
  name: string;
  duration: number;
  size: number;
};

type JoinError = { message: string; kind: "import" | "join" };

// Chosen for in-browser memory headroom on phones: the decoded segments and
// the stitched stereo buffer are the peak cost of a join.
const MAX_SEGMENTS = 12;
const MAX_FILE_MB = 60;
const MAX_FILE_BYTES = MAX_FILE_MB * 1024 * 1024;
const MAX_TOTAL_MINUTES = 10;
const MAX_TOTAL_SECONDS = MAX_TOTAL_MINUTES * 60;
const MIN_DURATION_SECONDS = 0.05;

const timeLabel = (seconds: number) => {
  const whole = Math.max(0, Math.floor(seconds));
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, "0")}`;
};

// Every part leaves this helper stereo at the join's target rate: segments
// recorded or exported at other rates are re-rendered locally with an
// OfflineAudioContext so they line up sample for sample.
async function normalizePart(buffer: AudioBuffer, targetRate: number): Promise<AudioBuffer> {
  if (buffer.sampleRate === targetRate && buffer.numberOfChannels === 2) return buffer;
  const frames = Math.max(1, Math.round((buffer.length * targetRate) / buffer.sampleRate));
  const offline = new OfflineAudioContext(2, frames, targetRate);
  const source = offline.createBufferSource();
  source.buffer = buffer;
  source.connect(offline.destination);
  source.start();
  return offline.startRendering();
}

async function decodeOne(file: File): Promise<AudioBuffer | null> {
  try {
    const data = await file.arrayBuffer();
    const { buffer } = await decodeAudio(data);
    return buffer;
  } catch {
    return null;
  }
}

// The site's own var(token, fallback) convention (app/globals.css), scoped to
// aj- classes so the tool carries its look without touching shared files.
const joinerCss = `
.aj-tool{display:grid;gap:18px;max-width:760px}
.aj-drop{position:relative;border:2px dashed var(--line,#CCD8EF);background:var(--surface,#fff);border-radius:14px;padding:26px 20px;text-align:center;display:grid;gap:10px;justify-items:center;transition:border-color .15s ease,background-color .15s ease}
.aj-drop.is-over{border-color:#A9BFFF;background:#EDF2FF}
.aj-drop input[type=file]{position:absolute;width:1px;height:1px;padding:0;margin:-1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap;border:0}
.aj-choose{display:inline-flex;align-items:center;justify-content:center;min-height:44px;padding:0 24px;border-radius:999px;background:var(--accent,#2878E8);color:var(--on-accent,#fff);font-weight:600;font-size:16px;cursor:pointer}
.aj-choose:hover{filter:brightness(1.07)}
.aj-hint{margin:0;font-size:14px;line-height:1.5;color:var(--muted,#52677F);max-width:56ch}
.aj-status{margin:0;min-height:1.2em;font-size:14px;color:var(--muted,#52677F)}
.aj-listhead{display:flex;align-items:baseline;justify-content:space-between;gap:12px;flex-wrap:wrap}
.aj-listhead h2{margin:0}
.aj-list{list-style:none;margin:0;padding:0;display:grid;gap:12px}
.aj-row{display:grid;grid-template-columns:auto minmax(0,1fr);gap:8px 14px;align-items:start;padding:14px;border:1px solid var(--line,#D8E0EC);border-radius:12px;background:var(--surface,#fff)}
.aj-index{width:28px;height:28px;border-radius:999px;background:#EAF0FF;color:#153AA7;display:inline-flex;align-items:center;justify-content:center;font-weight:700;font-size:14px}
.aj-info{display:grid;gap:6px;min-width:0}
.aj-name{font-weight:600;overflow-wrap:anywhere}
.aj-meta{margin:0;font-size:13px;line-height:1.4;color:var(--muted,#52677F)}
.aj-info audio{width:100%;min-width:0}
.aj-actions{grid-column:1 / -1;display:flex;flex-wrap:wrap;gap:8px}
.aj-btn{display:inline-flex;align-items:center;justify-content:center;min-height:40px;padding:0 14px;border-radius:10px;border:1px solid var(--line,#CCD8EF);background:transparent;color:inherit;font:inherit;font-size:14px;font-weight:600;cursor:pointer}
.aj-btn:hover:not(:disabled){background:#EAF0FF;border-color:#A9BFFF}
.aj-btn:disabled{opacity:.45;cursor:default}
.aj-joinrow{display:flex;align-items:center;gap:14px;flex-wrap:wrap}
.aj-join{display:inline-flex;align-items:center;justify-content:center;min-height:48px;padding:0 28px;border-radius:999px;border:0;background:var(--accent,#2878E8);color:var(--on-accent,#fff);font:inherit;font-size:17px;font-weight:700;cursor:pointer}
.aj-join:hover:not(:disabled){filter:brightness(1.07)}
.aj-join:disabled{background:#B7CBE3;color:#263F5D;cursor:default}
.aj-error{border:1px solid #E3B7BF;background:#FCEFF1;border-radius:12px;padding:14px 16px;display:grid;gap:10px;justify-items:start}
.aj-error p{margin:0;color:#7A2733;font-size:15px;line-height:1.5;overflow-wrap:anywhere}
.aj-result{border:1px solid #BFE3CB;background:#F0FAF3;border-radius:14px;padding:18px;display:grid;gap:12px}
.aj-result h2{margin:0}
.aj-result audio{width:100%}
.aj-download{display:inline-flex;align-items:center;justify-content:center;min-height:48px;padding:0 26px;border-radius:999px;background:var(--accent,#2878E8);color:var(--on-accent,#fff);font-weight:700;text-decoration:none;justify-self:start}
.aj-download:hover{filter:brightness(1.07)}
.aj-choose:focus-visible,.aj-btn:focus-visible,.aj-join:focus-visible,.aj-download:focus-visible{outline:2px solid #2878E8;outline-offset:2px}
@media (max-width:560px){
  .aj-row{padding:12px}
  .aj-actions{grid-column:1 / -1}
  .aj-actions .aj-btn{flex:1 1 30%}
  .aj-join,.aj-download{width:100%}
  .aj-joinrow{gap:10px}
}
`;

export default function AudioJoinerTool() {
  const [segments, setSegments] = useState<Segment[]>([]);
  const [reading, setReading] = useState(false);
  const [readingName, setReadingName] = useState("");
  const [joining, setJoining] = useState(false);
  const [phase, setPhase] = useState("");
  const [progress, setProgress] = useState(0);
  const [result, setResult] = useState<JoinResult | null>(null);
  const [error, setError] = useState<JoinError | null>(null);
  const [dragging, setDragging] = useState(false);

  const importingRef = useRef(false);
  const joiningRef = useRef(false);
  const pendingImport = useRef<File[]>([]);
  const resultUrl = useRef<string | null>(null);
  const segmentsRef = useRef<Segment[]>([]);
  segmentsRef.current = segments;

  useEffect(
    () => () => {
      for (const segment of segmentsRef.current) URL.revokeObjectURL(segment.url);
      if (resultUrl.current) URL.revokeObjectURL(resultUrl.current);
    },
    [],
  );

  const clearResult = () => {
    if (resultUrl.current) URL.revokeObjectURL(resultUrl.current);
    resultUrl.current = null;
    setResult(null);
  };

  const addFiles = async (list: File[]) => {
    const files = list.filter((file) => file.size > 0);
    if (!files.length || importingRef.current || joining) return;
    importingRef.current = true;
    setError(null);
    pendingImport.current = files;
    if (segments.length + files.length > MAX_SEGMENTS) {
      setError({ kind: "import", message: `A join takes up to ${MAX_SEGMENTS} files. Remove one first, or join in two passes and join the results.` });
      importingRef.current = false;
      return;
    }
    setReading(true);
    const added: Segment[] = [];
    try {
      let total = segments.reduce((sum, segment) => sum + segment.duration, 0);
      for (const file of files) {
        setReadingName(file.name);
        if (file.size > MAX_FILE_BYTES) {
          throw new Error(`“${file.name}” is ${(file.size / 1048576).toFixed(1)} MB. Keep each file under ${MAX_FILE_MB} MB.`);
        }
        const buffer = await decodeOne(file);
        if (!buffer) {
          throw new Error(`“${file.name}” could not be decoded. Try an MP3, WAV, M4A, AAC or OGG recording.`);
        }
        if (buffer.duration < MIN_DURATION_SECONDS) {
          throw new Error(`“${file.name}” has no playable audio. Choose a recording with sound in it.`);
        }
        total += buffer.duration;
        if (total > MAX_TOTAL_SECONDS) {
          throw new Error(`These files run past the ${MAX_TOTAL_MINUTES}-minute join limit. Remove or trim the longest one first.`);
        }
        added.push({
          id: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
          name: file.name,
          size: file.size,
          duration: buffer.duration,
          sampleRate: buffer.sampleRate,
          url: URL.createObjectURL(file),
          buffer,
        });
      }
      setSegments((rows) => [...rows, ...added]);
      pendingImport.current = [];
    } catch (cause) {
      for (const segment of added) URL.revokeObjectURL(segment.url);
      setError({ kind: "import", message: cause instanceof Error ? cause.message : "These files could not be read. Try again." });
    } finally {
      importingRef.current = false;
      setReading(false);
      setReadingName("");
    }
  };

  const move = (index: number, direction: -1 | 1) => {
    const to = index + direction;
    if (to < 0 || to >= segments.length) return;
    clearResult();
    setSegments((rows) => {
      const next = [...rows];
      const [moved] = next.splice(index, 1);
      next.splice(to, 0, moved);
      return next;
    });
  };

  const removeSegment = (id: string) => {
    clearResult();
    setSegments((rows) => {
      const target = rows.find((segment) => segment.id === id);
      if (target) URL.revokeObjectURL(target.url);
      return rows.filter((segment) => segment.id !== id);
    });
  };

  const clearAll = () => {
    clearResult();
    setSegments((rows) => {
      for (const segment of rows) URL.revokeObjectURL(segment.url);
      return [];
    });
  };

  const joinSegments = async () => {
    if (joiningRef.current || joining || reading || segments.length < 2) return;
    joiningRef.current = true;
    setError(null);
    clearResult();
    setJoining(true);
    setProgress(0);
    setPhase("Preparing segments");
    try {
      const targetRate = segments[0].sampleRate;
      const parts: AudioBuffer[] = [];
      for (let index = 0; index < segments.length; index += 1) {
        setPhase(`Preparing segment ${index + 1} of ${segments.length}`);
        parts.push(await normalizePart(segments[index].buffer, targetRate));
        await new Promise<void>((resolve) => setTimeout(resolve, 0));
      }
      setPhase("Stitching segments");
      const frames = parts.reduce((sum, part) => sum + part.length, 0);
      const joined = new AudioBuffer({ length: frames, sampleRate: targetRate, numberOfChannels: 2 });
      const left = joined.getChannelData(0);
      const right = joined.getChannelData(1);
      let offset = 0;
      for (const part of parts) {
        left.set(part.getChannelData(0), offset);
        right.set(part.getChannelData(1), offset);
        offset += part.length;
      }
      setPhase("Encoding MP3");
      const blob = await encodeMp3(joined, (pct) => {
        setProgress(Math.max(0, Math.min(100, Math.round(((pct - 62) / 26) * 100))));
      });
      if (resultUrl.current) URL.revokeObjectURL(resultUrl.current);
      const url = URL.createObjectURL(blob);
      resultUrl.current = url;
      const base =
        segments[0].name
          .replace(/\.[^.]+$/, "")
          .replace(/[^\w-]+/g, "-")
          .replace(/^-+|-+$/g, "")
          .slice(0, 40) || "audio";
      setResult({ url, name: `${base}-joined.mp3`, duration: joined.duration, size: blob.size });
      setProgress(100);
      setPhase("Joined and ready to download");
    } catch (cause) {
      setPhase("");
      setError({ kind: "join", message: cause instanceof Error && cause.message ? cause.message : "Joining failed inside the browser. Your files are still here — try again." });
    } finally {
      joiningRef.current = false;
      setJoining(false);
    }
  };

  const retry = () => {
    if (!error) return;
    if (error.kind === "join") {
      void joinSegments();
      return;
    }
    const files = pendingImport.current;
    void addFiles(files);
  };

  const totalDuration = segments.reduce((sum, segment) => sum + segment.duration, 0);

  return (
    <section className="aj-tool" aria-label="Audio joiner">
      <style>{joinerCss}</style>
      <div
        className={`aj-drop${dragging ? " is-over" : ""}`}
        onDragOver={(event) => {
          event.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(event) => {
          event.preventDefault();
          setDragging(false);
          void addFiles(Array.from(event.dataTransfer.files));
        }}
      >
        <input
          id="aj-files"
          type="file"
          multiple
          accept="audio/*,.mp3,.wav,.m4a,.aac,.ogg"
          disabled={reading || joining}
          onChange={(event) => {
            const files = Array.from(event.target.files ?? []);
            event.target.value = "";
            void addFiles(files);
          }}
        />
        <label className="aj-choose" htmlFor="aj-files">
          {segments.length ? "Add more files" : "Add audio files"}
        </label>
        <p className="aj-hint">
          Choose or drop 2 or more recordings — MP3, WAV, M4A, AAC or OGG. Up to {MAX_SEGMENTS} files, {MAX_FILE_MB} MB each, {MAX_TOTAL_MINUTES} minutes in total.
        </p>
        <p className="aj-hint">
          Everything happens in this browser: your recordings are never uploaded, and the joined MP3 is made on your device.
        </p>
      </div>

      {reading || joining ? (
        <p className="aj-status" role="status">
          {reading
            ? `Reading “${readingName}”…`
            : `${phase}${progress > 0 && progress < 100 ? ` · ${progress}%` : "…"}`}
        </p>
      ) : null}

      {segments.length > 0 ? (
        <>
          <div className="aj-listhead">
            <h2>
              {segments.length} {segments.length === 1 ? "segment" : "segments"} · {timeLabel(totalDuration)} total
            </h2>
            <button type="button" className="aj-btn" onClick={clearAll} disabled={joining || reading}>
              Remove all
            </button>
          </div>
          <ol className="aj-list">
            {segments.map((segment, index) => (
              <li key={segment.id} className="aj-row">
                <span className="aj-index" aria-hidden="true">
                  {index + 1}
                </span>
                <div className="aj-info">
                  <span className="aj-name">{segment.name}</span>
                  <span className="aj-meta">
                    {timeLabel(segment.duration)} · {(segment.size / 1048576).toFixed(1)} MB · {Math.round(segment.sampleRate / 1000)} kHz
                  </span>
                  <audio controls preload="metadata" src={segment.url} aria-label={`Preview ${segment.name}`} />
                </div>
                <div className="aj-actions">
                  <button
                    type="button"
                    className="aj-btn"
                    onClick={() => move(index, -1)}
                    disabled={index === 0 || joining || reading}
                    aria-label={`Move ${segment.name} up`}
                  >
                    ↑ Move up
                  </button>
                  <button
                    type="button"
                    className="aj-btn"
                    onClick={() => move(index, 1)}
                    disabled={index === segments.length - 1 || joining || reading}
                    aria-label={`Move ${segment.name} down`}
                  >
                    ↓ Move down
                  </button>
                  <button
                    type="button"
                    className="aj-btn"
                    onClick={() => removeSegment(segment.id)}
                    disabled={joining || reading}
                    aria-label={`Remove ${segment.name}`}
                  >
                    Remove
                  </button>
                </div>
              </li>
            ))}
          </ol>
        </>
      ) : null}

      <div className="aj-joinrow">
        <button
          type="button"
          className="aj-join"
          onClick={() => void joinSegments()}
          disabled={joining || reading || segments.length < 2}
        >
          {joining ? "Joining…" : "Join and export MP3"}
        </button>
        {segments.length < 2 ? <p className="aj-hint">Add at least two audio files to join them.</p> : null}
      </div>

      {error ? (
        <div className="aj-error" role="alert">
          <p>{error.message}</p>
          <button type="button" className="aj-btn" onClick={retry}>
            Try again
          </button>
        </div>
      ) : null}

      {result ? (
        <div className="aj-result">
          <h2>Your joined audio</h2>
          <audio controls preload="metadata" src={result.url} aria-label="Preview the joined audio" />
          <p className="aj-meta">
            {timeLabel(result.duration)} · {(result.size / 1048576).toFixed(1)} MB · MP3 128 kbps
          </p>
          <a className="aj-download" href={result.url} download={result.name}>
            Download MP3
          </a>
        </div>
      ) : null}
    </section>
  );
}

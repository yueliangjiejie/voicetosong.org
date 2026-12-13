"use client";

import { reportEvent } from "@/lib/events";
import { useEffect, useRef, useState } from "react";

// The public side of a shared song: /s/?id=<job id> fetches the job, and
// visitors with the link can listen to it. Nothing here downloads.
type Shared = {
  id: string;
  status: string;
  result: { style: string; duration_seconds: number; audio_url: string } | null;
  voice?: string;
  created_at?: string;
};

const COPY = {
  title: "A song made with Voicetosong",
  loading: "Loading the song…",
  missing: "That link doesn't point to a shared song. Ask your friend for a fresh link, or make your own below.",
  working: "This song is still being made — try the link again in a minute.",
  error: "This song can't be played right now.",
  make: "Make a song with your own voice",
  facts: "Song facts",
};

function fmt(s: number) {
  const m = Math.floor(s / 60);
  const r = Math.round(s % 60);
  return `${m}:${String(r).padStart(2, "0")}`;
}

export function SharePlayer() {
  const [state, setState] = useState<"loading" | "ready" | "missing" | "working" | "error">("loading");
  const [shared, setShared] = useState<Shared | null>(null);
  const [playing, setPlaying] = useState(false);
  const [time, setTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const heard = useRef(false);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    const fromQuery = new URLSearchParams(window.location.search).get("id") ?? "";
    const fromPath = window.location.pathname.match(/\/share\/([^/]+)\/?$/)?.[1] ?? "";
    const id = fromQuery || decodeURIComponent(fromPath);
    if (!id) {
      setState("missing");
      return;
    }
    fetch(`/api/generate/${encodeURIComponent(id)}`)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((data: Shared) => {
        setShared(data);
        if (data.status === "done" && data.result) setState("ready");
        else if (data.status === "error") setState("error");
        else setState("working");
      })
      .catch(() => setState("missing"));
  }, []);

  function toggle() {
    const el = audioRef.current;
    if (!el) return;
    if (el.paused) void el.play();
    else el.pause();
  }

  const styleLabel = shared?.result?.style
    ? shared.result.style.charAt(0).toUpperCase() + shared.result.style.slice(1)
    : "";
  const madeLabel = (() => {
    const raw = shared?.created_at;
    if (!raw) return "";
    const iso = raw.includes("T") ? raw : `${raw.replace(" ", "T")}Z`;
    const date = new Date(iso);
    if (Number.isNaN(date.getTime())) return "";
    return date.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });
  })();
  const facts = [
    shared?.voice ? { label: "Voice", value: shared.voice } : null,
    styleLabel ? { label: "Style", value: styleLabel } : null,
    shared?.result ? { label: "Length", value: fmt(shared.result.duration_seconds) } : null,
    madeLabel ? { label: "Made", value: madeLabel } : null,
  ].filter((f): f is { label: string; value: string } => Boolean(f));

  return (
    <div className="share-card">
      <p className="share-kicker">{COPY.title}</p>
      {state === "loading" && <p className="share-note">{COPY.loading}</p>}
      {state === "missing" && <p className="share-note">{COPY.missing}</p>}
      {state === "working" && <p className="share-note">{COPY.working}</p>}
      {state === "error" && <p className="share-note">{COPY.error}</p>}
      {state === "ready" && shared?.result && (
        <div className="share-player">
          <p className="share-facts">
            {facts.map((fact, i) => (
              <span className="share-fact" key={fact.label}>
                {i > 0 ? <span aria-hidden="true"> · </span> : null}
                <span className="share-fact__label">{fact.label}:</span> {fact.value}
              </span>
            ))}
          </p>
          <div className="player">
            <button
              type="button"
              className="play-btn"
              onClick={toggle}
              aria-label={playing ? "Pause" : "Play"}
            >
              {playing ? (
                <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true">
                  <rect x="4" y="3" width="4" height="14" rx="1.2" fill="currentColor" />
                  <rect x="12" y="3" width="4" height="14" rx="1.2" fill="currentColor" />
                </svg>
              ) : (
                <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true">
                  <path d="M6 3.8v12.4c0 .9 1 1.4 1.7.9l9-6.2c.6-.5.6-1.3 0-1.8l-9-6.2C7 2.4 6 2.9 6 3.8Z" fill="currentColor" />
                </svg>
              )}
            </button>
            <div className="seek">
              <input
                type="range"
                className="range"
                min={0}
                max={duration || shared.result.duration_seconds || 1}
                step={0.1}
                value={time}
                aria-label="Seek"
                onChange={(e) => {
                  const v = Number(e.target.value);
                  setTime(v);
                  if (audioRef.current) audioRef.current.currentTime = v;
                }}
              />
              <div className="time-row">
                <output>{fmt(time)}</output>
                <span aria-hidden="true">/</span>
                <span>{fmt(duration || shared.result.duration_seconds)}</span>
              </div>
            </div>
          </div>
          <audio
            ref={audioRef}
            src={shared.result.audio_url}
            preload="metadata"
            onPlay={() => setPlaying(true)}
            onPlaying={() => {
              if (!heard.current) reportEvent("shared_song_play");
              heard.current = true;
            }}
            onPause={() => setPlaying(false)}
            onEnded={() => setPlaying(false)}
            onTimeUpdate={(e) => setTime(e.currentTarget.currentTime)}
            onLoadedMetadata={(e) => setDuration(e.currentTarget.duration || 0)}
          />
        </div>
      )}
      <a className="btn btn--primary share-back" href="/?from=share#take" onClick={() => reportEvent("share_to_tool")}>
        {COPY.make}
      </a>
      <p className="share-made">Made with Voicetosong — turn your voice into a song.</p>
    </div>
  );
}

"use client";

import { useEffect, useRef, useState } from "react";
import { reportEvent } from "@/lib/events";

export default function FirstListen() {
  const ref = useRef<HTMLAudioElement>(null);
  const [playing, setPlaying] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const audio = ref.current!;
    const tool = document.getElementById("take")!;
    const pause = () => audio.pause();
    const otherMedia = (e: Event) => {
      if (e.target !== audio && e.target instanceof HTMLMediaElement && !e.target.muted) pause();
    };
    tool.addEventListener("pointerdown", pause);
    tool.addEventListener("focusin", pause);
    tool.addEventListener("drop", pause);
    document.addEventListener("play", otherMedia, true);
    return () => {
      tool.removeEventListener("pointerdown", pause);
      tool.removeEventListener("focusin", pause);
      tool.removeEventListener("drop", pause);
      document.removeEventListener("play", otherMedia, true);
    };
  }, []);

  async function toggle() {
    const audio = ref.current!;
    if (!audio.paused) return audio.pause();
    const stop = document.querySelector<HTMLElement>("#take .is-recording, #take [data-mic-state=pending]");
    if (stop) { stop.scrollIntoView({ block: "center" }); stop.focus(); return; }
    document.querySelectorAll<HTMLMediaElement>("main video, #take audio").forEach(el => el.pause());
    setFailed(false);
    try {
      await audio.play();
    } catch (error) {
      if ((error as Error).name !== "AbortError") setFailed(true);
    }
  }

  return <div className="first-listen">
    <div className="sleeve" aria-hidden="true" />
    <button type="button" onClick={toggle} aria-label={playing ? "Pause preview" : "Hear original voice and song"}>
      <svg width="44" height="44" viewBox="0 0 44 44" aria-hidden="true">
        <circle cx="22" cy="22" r="22" fill="currentColor" />
        <path fill="white" d={playing ? "M15 14h5v16h-5zm9 0h5v16h-5z" : "M17 13v18l14-9z"} />
      </svg>
      <span>
        <strong aria-live="polite">{failed ? "Retry preview" : playing ? seconds < 4 ? "Original voice" : "With music" : seconds > 0 && seconds < 8 ? "Resume preview" : "Hear before & after"}</strong>
        <progress aria-label="Preview" value={seconds} max={8} />
      </span>
      <time>0:0{Math.max(0, Math.ceil(8 - seconds))}</time>
    </button>
    <audio ref={ref} src="/sounds/voice-before-after.mp3" preload="none"
      onTimeUpdate={e => setSeconds(e.currentTarget.currentTime)}
      onPlaying={() => setPlaying(true)} onPause={() => setPlaying(false)}
      onEnded={() => { setSeconds(0); reportEvent("sample_preview", { track: "before_after" }); }} />
  </div>;
}

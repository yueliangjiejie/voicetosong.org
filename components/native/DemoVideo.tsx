"use client";

import { useEffect, useRef, useState } from "react";
import "./demo.css";

export default function DemoVideo({name, title, duration}: {name:string; title:string; duration:string}) {
  const video = useRef<HTMLVideoElement>(null);
  const [muted, setMuted] = useState(true);

  useEffect(() => {
    const player = video.current!;
    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const connection = (navigator as Navigator & {connection?: {saveData?: boolean}}).connection;
    let start = !reduceMotion && !connection?.saveData;
    const visibility = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) player.pause();
      else if (start) {
        start = false;
        void player.play().catch(() => {}); // Native controls remain available if autoplay is blocked.
      }
    });
    visibility.observe(player);
    function pauseForTool(event: Event) {
      if ((event.target as Element).closest(".hero-tool, .mg-create form")) {
        start = false;
        player.pause();
      }
    }
    document.addEventListener("focusin", pauseForTool);
    document.addEventListener("pointerdown", pauseForTool);
    return () => {
      visibility.disconnect();
      document.removeEventListener("focusin", pauseForTool);
      document.removeEventListener("pointerdown", pauseForTool);
    };
  }, []);

  return <div className="product-demo">
    <div className="demo-bar">
      <div className="music-equalizer" aria-hidden="true">
        {[0, 1, 2, 3, 4].map(bar => <span key={bar} />)}
      </div>
      <strong>{title}</strong>
      <span>{duration}</span>
      <button type="button" onClick={() => {
        const player = video.current!;
        player.muted = !player.muted;
        if (!player.muted) void player.play().catch(() => {});
      }}>
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M3 9h4l5-4v14l-5-4H3z"/>
          <path d={muted ? "M17 10l4 4m0-4-4 4" : "M16 8q4 4 0 8m3-11q7 7 0 14"}/>
        </svg>
        {muted ? "Unmute" : "Mute"}
      </button>
    </div>
    <video ref={video} playsInline controls muted preload="none" aria-label={title + " demo"}
      onVolumeChange={e => setMuted(e.currentTarget.muted)}
      poster={"/demos/" + name + ".jpg"} src={"/demos/" + name + ".mp4"}>
      <track kind="captions" src={"/demos/" + name + ".en.vtt"} srcLang="en" label="English" />
    </video>
  </div>;
}

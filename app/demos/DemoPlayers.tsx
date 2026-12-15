"use client";

// Product demo players for the /demos/ page.
//
// Ground rules baked into this component and its assets:
// - Click to play: the <video> element (and its bytes) exists only after the
//   visitor presses play, so the first screen downloads no media and nothing
//   starts on its own.
// - English captions come from the site's own WebVTT file; the card carries a
//   real cover image.
// - Mobile-first frame: fluid 16:9 box, native controls, playsInline.
// - Own demo data only: the public 8-second sample take
//   (public/sounds/sample-voice-8s.wav) and scripted screen actions. No
//   visitor data, no keys, and checkout appears as an entry point only — the
//   walkthrough never spends money.
//
// Segment inventory: at this change's base, public/demos held only the Music
// Gift recording (music-gift.mp4 / music-gift.jpg). No voice-to-song segment
// existed, so this file wires a fresh one. Add the Music Gift card against
// those existing files instead of recording them again.

import { useEffect, useRef, useState } from "react";

export type DemoEntry = {
  id: string;
  title: string;
  blurb: string;
  duration: string;
  videoSrc: string;
  posterSrc: string;
  captionsSrc: string;
};

export const DEMOS: DemoEntry[] = [
  {
    id: "voice-to-song",
    title: "Turn a voice recording into a song",
    blurb:
      "Record a take, listen back, make the song, and see where checkout and delivery happen. The payment step is shown as an entry point only: this walkthrough never spends money and uses only the site's own sample recording.",
    duration: "0:47",
    videoSrc: "/demos/voice-to-song-demo.mp4",
    posterSrc: "/demos/voice-to-song-demo-poster.png",
    captionsSrc: "/demos/voice-to-song-demo.en.vtt",
  },
  // The Music Gift segment goes here against the already-recorded
  // /demos/music-gift.mp4 with /demos/music-gift.jpg as its cover — add it,
  // do not record it again.
];

// A designed cover used only while the published cover image is absent, so
// the page never shows a broken image or a play button that cannot work.
function CoverSketch() {
  const bars = [16, 30, 46, 64, 82, 92, 84, 68, 52, 38, 26, 14];
  return (
    <svg viewBox="0 0 720 405" preserveAspectRatio="xMidYMid slice" aria-hidden="true" focusable="false">
      <rect width="720" height="405" fill="#101c2e" />
      <rect x="24" y="24" width="118" height="32" rx="16" fill="rgba(255,255,255,.12)" />
      <text x="83" y="45" textAnchor="middle" fontSize="13" fontWeight="600" letterSpacing="2" fill="#dfe9f8">DEMO</text>
      {bars.map((h, i) => (
        <rect key={i} x={150 + i * 30} y={202 - h / 2} width={14} height={h} rx={7} fill={i % 2 ? "#f2c14e" : "#2878e8"} />
      ))}
      <text x="548" y="224" fontSize="64" fill="#f2c14e" opacity="0.9">♪</text>
    </svg>
  );
}

function DemoCard({ demo }: { demo: DemoEntry }) {
  const [playing, setPlaying] = useState(false);
  const [posterMissing, setPosterMissing] = useState(false);
  const [mediaMissing, setMediaMissing] = useState(false);
  const videoRef = useRef<HTMLVideoElement | null>(null);

  // The press mounts the video; playback then starts from that same gesture.
  // If the browser refuses, the native controls remain and the visitor can
  // press play there — the video never starts by itself.
  useEffect(() => {
    if (!playing) return;
    const el = videoRef.current;
    if (!el) return;
    el.play().catch(() => {
      /* controls stay visible; the visitor presses play */
    });
  }, [playing]);

  return (
    <figure className="demo-card">
      <div className="demo-frame">
        {playing && !mediaMissing ? (
          <video
            ref={videoRef}
            src={demo.videoSrc}
            poster={demo.posterSrc}
            controls
            playsInline
            preload="metadata"
            width={720}
            height={405}
            onError={() => setMediaMissing(true)}
          >
            <track kind="captions" src={demo.captionsSrc} srcLang="en" label="English" default />
          </video>
        ) : mediaMissing ? (
          <div className="demo-stale" role="status">
            <span>
              The demo video could not be loaded — nothing was played or downloaded.{" "}
              <button
                type="button"
                className="demo-retry"
                onClick={() => {
                  setMediaMissing(false);
                  setPlaying(false);
                }}
              >
                Try again
              </button>
            </span>
          </div>
        ) : posterMissing ? (
          <div className="demo-stale" role="status">
            <CoverSketch />
            <span className="demo-stale__text">
              The demo video is being published. The written steps below still show the full flow.
            </span>
          </div>
        ) : (
          <button
            type="button"
            className="demo-poster-btn"
            onClick={() => setPlaying(true)}
            aria-label={`Play the demo video: ${demo.title}. ${demo.duration}, with English captions.`}
          >
            <img
              className="demo-poster"
              src={demo.posterSrc}
              alt={`Cover of the demo video: ${demo.title}`}
              width={720}
              height={405}
              loading="lazy"
              decoding="async"
              onError={() => setPosterMissing(true)}
            />
            <span className="demo-play-badge" aria-hidden="true">
              <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" focusable="false">
                <path d="M8 5.5v13l11-6.5z" fill="currentColor" />
              </svg>
            </span>
            <span className="demo-play-chip">Play demo · {demo.duration} · English captions</span>
          </button>
        )}
      </div>
      <figcaption>
        <strong>{demo.title}</strong>
        <p>{demo.blurb}</p>
        <p>Hosted on this site · English captions · plays only after you press play · the first screen never downloads the video.</p>
      </figcaption>
    </figure>
  );
}

// Scoped styles live here because app/globals.css is outside this task's
// writable claims; class names are prefixed demo- to stay collision-free.
const demoStyles = `
.demos-section{margin:36px 0}
.demos-section h2{margin:0 0 16px}
.demos-list{display:grid;gap:36px}
.demo-card{margin:0;max-width:720px}
.demo-frame{position:relative;width:100%;aspect-ratio:16/9;border-radius:16px;overflow:hidden;background:#101c2e;border:1px solid var(--line,rgba(0,0,0,.12))}
.demo-frame video{display:block;width:100%;height:100%;object-fit:cover;background:#000}
.demo-poster-btn{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:14px;width:100%;padding:0;border:0;background:transparent;cursor:pointer}
.demo-poster-btn:focus-visible{outline:3px solid var(--accent,#2878e8);outline-offset:3px}
.demo-poster{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}
.demo-play-badge{position:relative;display:flex;align-items:center;justify-content:center;width:64px;height:64px;border-radius:50%;background:rgba(16,28,46,.78);color:#fff;box-shadow:0 6px 20px rgba(8,20,40,.4)}
.demo-play-chip{position:relative;display:inline-flex;align-items:center;min-height:44px;padding:10px 18px;border-radius:999px;background:#fff;color:#18274a;font-weight:600;font-size:15px}
.demo-stale{position:relative;display:flex;align-items:center;justify-content:center;height:100%;margin:0;padding:20px;text-align:center}
.demo-stale svg{position:absolute;inset:0;width:100%;height:100%}
.demo-stale__text{position:relative;display:inline-block;max-width:44ch;background:rgba(16,28,46,.75);color:#e8effa;padding:10px 14px;border-radius:10px;font-size:14px;line-height:1.5}
.demo-retry{display:inline-flex;align-items:center;min-height:44px;margin-left:4px;padding:0 6px;background:none;border:0;color:#bfd6ff;font:inherit;text-decoration:underline;cursor:pointer}
.demo-card figcaption{margin-top:12px}
.demo-card figcaption p{margin:6px 0 0;max-width:64ch;color:var(--muted,#52677f);font-size:14px;line-height:1.55}
@media (max-width:480px){.demo-frame{border-radius:12px}.demo-play-badge{width:54px;height:54px}.demo-play-chip{font-size:14px;padding:8px 14px}}
`;

export function DemoPlayers({ heading = "Product demos" }: { heading?: string }) {
  return (
    <section className="demos-section" aria-labelledby="demos-heading">
      <style>{demoStyles}</style>
      <h2 id="demos-heading">{heading}</h2>
      <div className="demos-list">
        {DEMOS.map((demo) => (
          <DemoCard key={demo.id} demo={demo} />
        ))}
      </div>
    </section>
  );
}

export default DemoPlayers;

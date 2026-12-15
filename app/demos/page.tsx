import type { Metadata } from "next";
import type { CSSProperties } from "react";
import { SiteFooter, SiteHeader } from "@/components/site/SiteChrome";
import { recipeStyles } from "@/components/native/recipe-styles";
import { stylesheetHref } from "@/lib/static-assets";
import { siteConfig, isPreviewDeployment } from "@/lib/site-config";

export const metadata: Metadata = {
  title: "Product demos | Voicetosong",
  description:
    "Watch a short recorded walkthrough of building a Music Gift or turning a voice recording into a song on voicetosong.org. English captions, hosted on our own site, and every video loads only after you press play.",
  alternates: { canonical: "https://voicetosong.org/demos/" },
  robots: { index: !isPreviewDeployment(), follow: true },
};

// A standalone authored page draws its own document, exactly like
// app/music-gift/page.tsx: the root layout renders no <html>, so a page that
// returned bare markup exported without a <head> and broke the build.
// Authored pages also never inject raw HTML (js_admission refuses it), so the
// shared recipe sheet is linked from <head> and the demo cards are plain
// markup with no inline <style>/<script> block.
//
// Playback stays click-to-play without any code: each <video> sits inside a
// closed <details> with preload="none", so no media bytes or poster load from
// the first screen, nothing autoplays, and playback starts only from the
// video's own native controls (English captions track included, playsInline
// for mobile). The home page links here with a text teaser and embeds no
// media, so the rest of the site stays fast.
//
// Asset reuse (owner instruction): the recordings and covers are the already
// published segments in public/demos (music-gift.* / voice-to-song.*), reused
// instead of being recorded again; the English caption files beside them are
// this site's own WebVTT. Everything is our own demo data: no real customer
// information, no keys, and no payment is taken or faked — every walkthrough
// stops at the checkout entry.

type Demo = {
  id: string;
  title: string;
  blurb: string;
  video: string;
  poster: string;
  captions: string;
  ctaHref: string;
  ctaLabel: string;
};

const demos: Demo[] = [
  {
    id: "demo-music-gift",
    title: "Music Gift — build a song gift",
    blurb:
      "Choose who the song is for, add a memory and a note, pick the music, and play the free 15-second preview. The walkthrough stops where checkout opens: no payment is completed.",
    video: "/demos/music-gift.mp4",
    poster: "/demos/music-gift.jpg",
    captions: "/demos/music-gift-demo.en.vtt",
    ctaHref: "/music-gift/",
    ctaLabel: "Make your own Music Gift →",
  },
  {
    id: "demo-voice-to-song",
    title: "Turn a voice recording into a song",
    blurb:
      "Record a take, listen back, make the song, and see where the checkout entry, the delivery and the MP3 download happen. Recorded with the site's own sample voice only.",
    video: "/demos/voice-to-song.mp4",
    poster: "/demos/voice-to-song.jpg",
    captions: "/demos/voice-to-song-demo.en.vtt",
    ctaHref: "/",
    ctaLabel: "Try it with your own voice →",
  },
];

const muted: CSSProperties = { margin: 0, fontSize: "15px", lineHeight: 1.6, color: "#52677f" };

export default function DemosPage() {
  return (
    <html lang="en-US">
      <head>
        <link rel="stylesheet" href={stylesheetHref(recipeStyles)} />
      </head>
      <body data-composition="native-authored">
        <SiteHeader config={siteConfig} currentPath="/demos/" />
        <main id="main" className="shell" style={{ maxWidth: "880px", margin: "0 auto", padding: "28px 20px 72px" }}>
          <header style={{ maxWidth: "64ch" }}>
            <h1 style={{ margin: "0 0 12px", fontSize: "clamp(26px, 5vw, 34px)", lineHeight: 1.2 }}>Product demos</h1>
            <p style={muted}>
              Short recorded walkthroughs, captioned in English and hosted here on voicetosong.org. Nothing loads until
              you open a demo, and playback starts only when you press play.
            </p>
          </header>
          <ol style={{ listStyle: "none", margin: "28px 0 0", padding: 0, display: "grid", gap: "44px" }}>
            {demos.map((demo) => (
              <li key={demo.id}>
                <details id={demo.id}>
                  <summary style={{ display: "grid", gap: "12px", cursor: "pointer" }}>
                    <span
                      style={{
                        position: "relative",
                        display: "block",
                        borderRadius: "16px",
                        overflow: "hidden",
                        border: "1px solid #d7e2ee",
                        background: "#10263d",
                      }}
                    >
                      <img
                        src={demo.poster}
                        alt={`Cover of the demo video: ${demo.title}`}
                        loading="lazy"
                        decoding="async"
                        style={{ display: "block", width: "100%", height: "auto" }}
                      />
                      <span
                        aria-hidden="true"
                        style={{
                          position: "absolute",
                          left: "50%",
                          top: "50%",
                          transform: "translate(-50%, -50%)",
                          display: "inline-flex",
                          alignItems: "center",
                          minHeight: "44px",
                          padding: "10px 22px",
                          borderRadius: "999px",
                          background: "rgba(13, 31, 51, 0.85)",
                          color: "#ffffff",
                          fontWeight: 600,
                        }}
                      >
                        ▶ Play demo
                      </span>
                    </span>
                    <span style={{ display: "grid", gap: "4px", maxWidth: "70ch" }}>
                      <strong style={{ fontSize: "18px" }}>{demo.title}</strong>
                      <span style={muted}>{demo.blurb}</span>
                      <span style={{ ...muted, fontSize: "14px" }}>
                        English captions · hosted on this site · loads only after you open it.
                      </span>
                    </span>
                  </summary>
                  <video
                    controls
                    preload="none"
                    playsInline
                    poster={demo.poster}
                    aria-label={`${demo.title} — recorded demo with English captions`}
                    style={{
                      display: "block",
                      width: "100%",
                      height: "auto",
                      marginTop: "12px",
                      borderRadius: "16px",
                      border: "1px solid #d7e2ee",
                      background: "#000000",
                    }}
                  >
                    <source src={demo.video} type="video/mp4" />
                    <track src={demo.captions} kind="subtitles" srcLang="en" label="English" default />
                    Your browser can’t play embedded video. <a href={demo.video}>Download the demo (MP4)</a>.
                  </video>
                </details>
                <p style={{ margin: "14px 0 0" }}>
                  <a className="quiet-link" href={demo.ctaHref}>
                    {demo.ctaLabel}
                  </a>
                </p>
              </li>
            ))}
          </ol>
          <p style={{ ...muted, marginTop: "40px", maxWidth: "66ch", fontSize: "14px" }}>
            Every demo is recorded on our own pages using placeholder stories and songs. Demos never show real customer
            information, credentials, or a completed payment.
          </p>
        </main>
        <SiteFooter config={siteConfig} />
      </body>
    </html>
  );
}

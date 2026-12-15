import type { Metadata } from "next";

import AudioJoinerTool from "@/components/native/AudioJoinerTool";
import { recipeStyles } from "@/components/native/recipe-styles";
import { absoluteSiteUrl } from "@/lib/site-config";
import { stylesheetHref } from "@/lib/static-assets";

// One word, one page, one tool: /audio-joiner/ joins local audio files into a
// single MP3 entirely in the visitor's browser. The canonical URL points at
// this page itself; nothing here uploads a recording.
const CANONICAL_PATH = "/audio-joiner/";
const TITLE = "Audio Joiner — Join audio files into one MP3 | Voicetosong";
const DESCRIPTION =
  "Merge two or more audio files into a single MP3 in your browser. Sort, preview and download — nothing is uploaded, your recordings stay on your device.";

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  robots: { index: true, follow: true },
};

export default function AudioJoinerPage() {
  const canonical = absoluteSiteUrl(CANONICAL_PATH);
  return (
    <html lang="en">
      <head>
        <link rel="canonical" href={canonical} />
        <meta property="og:site_name" content="Voicetosong" />
        <meta property="og:title" content={TITLE} />
        <meta property="og:description" content={DESCRIPTION} />
        <meta property="og:type" content="website" />
        <meta property="og:url" content={canonical} />
        {/* The same recipe sheet every other page links, so the site's design
            tokens (colors, radii, type) resolve for this page too. */}
        {recipeStyles ? <link rel="stylesheet" href={stylesheetHref(recipeStyles)} /> : null}
      </head>
      <body data-composition="native-authored">
        <main style={{ maxWidth: 820, margin: "0 auto", padding: "36px 20px 64px" }}>
          <p style={{ margin: "0 0 26px" }}>
            <a className="quiet-link" href="/">
              ← Voicetosong
            </a>
          </p>
          <header className="page-hero">
            <h1>Audio Joiner</h1>
            <p>
              Join two or more audio files into one MP3, right here in your browser. Order the
              segments, preview each one, then download the finished file. Your recordings never
              leave your device.
            </p>
          </header>
          <AudioJoinerTool />
          <section style={{ marginTop: 48, display: "grid", gap: 14 }}>
            <h2>How to join audio files</h2>
            <ol style={{ margin: 0, paddingLeft: 20, display: "grid", gap: 8, lineHeight: 1.6 }}>
              <li>Add two or more recordings — MP3, WAV, M4A, AAC or OGG.</li>
              <li>
                Arrange them with the move up and move down buttons, preview each segment, and
                remove any you don’t want.
              </li>
              <li>Press “Join and export MP3”, listen to the joined result, then download it.</li>
            </ol>
            <h2>Private by design</h2>
            <p style={{ margin: 0, maxWidth: "70ch", lineHeight: 1.6 }}>
              The joining and the MP3 export run entirely on your device with the browser’s own
              audio engine. Nothing is uploaded to a server at any step, so private or unpublished
              recordings are safe to join. Once the page has loaded, it even works offline.
            </p>
            <h2>More free audio tools</h2>
            <ul style={{ margin: 0, paddingLeft: 20, display: "grid", gap: 6, lineHeight: 1.6 }}>
              <li>
                <a className="quiet-link" href="/change-audio-speed/">Change audio speed</a>
              </li>
              <li>
                <a className="quiet-link" href="/change-audio-pitch/">Change audio pitch</a>
              </li>
              <li>
                <a className="quiet-link" href="/sped-up/">Sped up audio</a>
              </li>
              <li>
                <a className="quiet-link" href="/nightcore/">Nightcore</a>
              </li>
              <li>
                <a className="quiet-link" href="/slowed-reverb/">Slowed + Reverb</a>
              </li>
            </ul>
          </section>
          <footer
            style={{
              marginTop: 56,
              borderTop: "1px solid var(--line, #D8E0EC)",
              paddingTop: 20,
              fontSize: 14,
              color: "var(--muted, #52677F)",
            }}
          >
            <p style={{ margin: 0 }}>
              <a className="quiet-link" href="/">Voicetosong</a> — turn your voice into a song. The first one each day is free.
            </p>
          </footer>
        </main>
      </body>
    </html>
  );
}

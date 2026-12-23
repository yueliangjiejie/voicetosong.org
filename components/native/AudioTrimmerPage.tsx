import type { NativeRouteProps } from "./registry";
import { SiteHeader, SiteFooter } from "@/components/site/SiteChrome";
import AudioTrimmer from "./AudioTrimmer";
export default function AudioTrimmerPage({content,config,route}:NativeRouteProps){
  return <><SiteHeader config={config} currentPath={route.path}/><main className="effects-page" id="main">
  <section className="effects-hero"><div className="shell effects-hero-inner"><p className="effects-eyebrow">AUDIO TOOLS · FREE IN YOUR BROWSER</p><h1>{content.h1}</h1><p className="effects-lead">{content.heroText}</p><AudioTrimmer/></div></section>
  <section className="shell effects-guide" aria-label="How to trim audio">{content.sections.map(s=><article key={s.id}><h2>{s.title}</h2><p>{s.body}</p></article>)}</section>
  <section className="shell effects-faq"><h2>Common questions</h2><div>{(content.faq??[]).map(q=><details key={q.question}><summary>{q.question}</summary><p>{q.answer}</p></details>)}</div></section>
  <section className="shell effects-related"><h2>Continue with your trimmed audio</h2><div className="effects-related-grid"><a href="/#take"><h3>Voice to Song ↗</h3><p>Add a backing track to a short voice recording.</p></a><a href="/audio-joiner/"><h3>Audio Joiner ↗</h3><p>Join several finished clips into one MP3.</p></a><a href="/change-audio-speed/"><h3>Audio Speed Changer ↗</h3><p>Change tempo while keeping the pitch steady.</p></a><a href="/audio-to-midi/"><h3>Audio to MIDI ↗</h3><p>Convert a clean single melody into editable MIDI notes.</p></a><a href="/turn-your-voice-into-a-song/"><h3>Voice Memo to Song ↗</h3><p>Make a song from a selected voice memo.</p></a></div></section>
  </main><SiteFooter config={config}/></>;
}

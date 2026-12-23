import type { NativeRouteProps } from "./registry";
import { SiteHeader, SiteFooter } from "@/components/site/SiteChrome";
import AudioToMidi from "./AudioToMidi";
export default function AudioToMidiPage({content,config,route}:NativeRouteProps){
  return <><SiteHeader config={config} currentPath={route.path}/><main className="effects-page" id="main">
    <section className="effects-hero"><div className="shell effects-hero-inner"><p className="effects-eyebrow">AUDIO TOOLS · FREE IN YOUR BROWSER</p><h1>{content.h1}</h1><p className="effects-lead">{content.heroText}</p><AudioToMidi/></div></section>
    <section className="shell effects-guide" aria-label="How to convert audio to MIDI">{content.sections.map(s=><article key={s.id}><h2>{s.title}</h2><p>{s.body}</p></article>)}</section>
    <section className="shell effects-faq"><h2>Common questions</h2><div>{(content.faq??[]).map(q=><details key={q.question}><summary>{q.question}</summary><p>{q.answer}</p></details>)}</div></section>
    <section className="shell effects-related"><h2>Try your melody in other tools</h2><div className="effects-related-grid"><a href="/mic-test/"><h3>Mic Test ↗</h3><p>Check your input before recording a melody.</p></a><a href="/audio-trimmer/"><h3>Audio Trimmer ↗</h3><p>Keep just the part with a clean single melody.</p></a><a href="/how-to-hum-a-melody/"><h3>How to hum a melody ↗</h3><p>Separate repeated notes before recording.</p></a><a href="/humming-to-song/"><h3>Humming to Song ↗</h3><p>Try adding backing music to your own hummed recording.</p></a></div></section>
  </main><SiteFooter config={config}/></>;
}

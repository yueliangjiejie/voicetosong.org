import type { NativeRouteProps } from "./registry";
import { SiteHeader, SiteFooter } from "@/components/site/SiteChrome";
import MicTest from "./MicTest";
export default function MicTestPage({content,config,route}:NativeRouteProps){
 return <><SiteHeader config={config} currentPath={route.path}/><main className="effects-page" id="main">
 <section className="effects-hero"><div className="shell effects-hero-inner"><p className="effects-eyebrow">AUDIO TOOLS · FREE IN YOUR BROWSER</p><h1>{content.h1}</h1><p className="effects-lead">{content.heroText}</p><MicTest/><a className="mic-cta" href="/#take">Turn your voice into a song ↗</a></div></section>
 <section className="shell effects-guide">{content.sections.map(s=><article key={s.id}><h2>{s.title}</h2><p>{s.body}</p></article>)}</section>
 <section className="shell effects-faq"><h2>Common microphone test questions</h2><div>{(content.faq??[]).map(q=><details key={q.question}><summary>{q.question}</summary><p>{q.answer}</p></details>)}</div></section>
 <section className="shell effects-related"><h2>Record and edit your voice</h2><div className="effects-related-grid"><a href="/humming-to-song/"><h3>Humming to Song ↗</h3><p>Make music from a short hummed melody.</p></a><a href="/audio-trimmer/"><h3>Audio Trimmer ↗</h3><p>Remove silence from a saved recording.</p></a><a href="/audio-to-midi/"><h3>Audio to MIDI ↗</h3><p>Extract notes from a clean single melody.</p></a></div></section>
 </main><SiteFooter config={config}/></>;
}

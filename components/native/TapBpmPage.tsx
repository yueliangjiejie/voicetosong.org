import type { NativeRouteProps } from "./registry";
import { SiteHeader, SiteFooter } from "@/components/site/SiteChrome";
import TapBpm from "./TapBpm";
export default function TapBpmPage({content,config,route}:NativeRouteProps){
  return <><SiteHeader config={config} currentPath={route.path}/><main className="effects-page" id="main">
    <section className="effects-hero"><div className="shell effects-hero-inner"><p className="effects-eyebrow">AUDIO TOOLS · FREE IN YOUR BROWSER</p><h1>{content.h1}</h1><p className="effects-lead">{content.heroText}</p><TapBpm/></div></section>
    <section className="shell effects-guide" aria-label="How to tap BPM">{content.sections.map(s=><article key={s.id}><h2>{s.title}</h2><p>{s.body}</p></article>)}</section>
    <section className="shell effects-faq"><h2>Common questions</h2><div>{(content.faq??[]).map(q=><details key={q.question}><summary>{q.question}</summary><p>{q.answer}</p></details>)}</div></section>
    <section className="shell effects-related"><h2>Use the tempo in your next edit</h2><div className="effects-related-grid"><a href="/bpm-speed-calculator/"><h3>BPM Speed Calculator ↗</h3><p>Convert your measured and target tempos into a speed percentage.</p></a><a href="/change-audio-speed/"><h3>Audio Speed Changer ↗</h3><p>Change the pace of your recording while keeping pitch steady.</p></a><a href="/sped-up-song-calculator/"><h3>Sped Up Song Calculator ↗</h3><p>Calculate your new tempo, pitch and duration.</p></a></div></section>
    </main><SiteFooter config={config}/></>;
}

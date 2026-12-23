import { SiteHeader, SiteFooter } from "@/components/site/SiteChrome";
import { recipeStyles } from "@/components/native/recipe-styles";
import { stylesheetHref } from "@/lib/static-assets";
import { isPreviewDeployment, siteConfig } from "@/lib/site-config";
import content from "@/content/audio-joiner.json";
import { GuideLinks } from "@/components/native/ToolGuide";
import AudioJoiner from "./AudioJoiner";
import "./join.css";

export const metadata = {
  title: content.title,
  description: content.description,
  alternates: {canonical: "https://voicetosong.org/audio-joiner/"},
  robots: {index: !isPreviewDeployment(), follow: true},
};

export default function JoinPage() {
  return <html lang="en-US">
    <head><link rel="stylesheet" href={stylesheetHref(recipeStyles)} /></head>
    <body data-composition="native-authored">
      <SiteHeader config={siteConfig} currentPath="/audio-joiner/"/>
      <main className="effects-page" id="main">
        <section className="effects-hero">
          <div className="shell effects-hero-inner">
            <p className="effects-eyebrow">Free · On your device</p>
            <h1>{content.h1}</h1>
            <p className="effects-lead">{content.heroText}</p>
            <AudioJoiner/>
          </div>
        </section>
        <GuideLinks parent="/audio-joiner/" />
        <section className="shell effects-guide" aria-label="How to join audio">
          {content.sections.map(s=><article key={s.id}><h2>{s.title}</h2><p>{s.body}</p></article>)}
        </section>
        <section className="shell effects-faq">
          <h2>Common questions</h2>
          <div>{content.faq.map(q=><details key={q.question}><summary>{q.question}</summary><p>{q.answer}</p></details>)}</div>
        </section>
        <section className="shell effects-related">
          <h2>More ways to use your recording</h2>
          <div className="effects-related-grid">
            <a href="/change-audio-speed/"><h3>Change audio speed ↗</h3><p>Adjust the tempo before joining your clips.</p></a>
            <a href="/audio-trimmer/"><h3>Audio Trimmer ↗</h3><p>Cut just the part you want before joining clips.</p></a>
            <a href="/music-gift/"><h3>Create a music gift ↗</h3><p>Pair your finished MP3 with a personal note.</p></a>
          </div>
        </section>
      </main>
      <SiteFooter config={siteConfig}/>
    </body>
  </html>;
}

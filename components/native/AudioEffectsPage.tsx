import Link from "next/link";
import type { PageContent } from "@/lib/content";
import { siteConfig } from "@/lib/site-config";
import { SiteFooter, SiteHeader } from "@/components/site/SiteChrome";
import AudioEffectsTool from "./AudioEffectsEntry";
import type { EffectMode } from "./AudioEffectsTool";

export default function AudioEffectsPage({ content, mode }: { content: PageContent; mode: EffectMode }) {
  return (
    <>
      <SiteHeader config={siteConfig} />
      <main id="main" className={`effects-page${(mode === "speed" || mode === "pitch") ? " speed-tool-page" : ""}`}>
        <section className="effects-hero">
          <div className="shell effects-hero-inner">
            <p className="effects-eyebrow">AUDIO EFFECTS · FREE IN YOUR BROWSER</p>
            <h1>{content.h1}</h1>
            <p className="effects-lead">{renderCopy(content.heroText)}</p>
            <div id="editor"><AudioEffectsTool mode={mode} /></div>
          </div>
        </section>
        <section className="shell effects-info" aria-label="About these effects">
          <div>
            <p className="effects-step">HOW IT WORKS</p>
            <h2 id={content.sections[0]?.id}>{content.sections[0]?.title}</h2>
            <p>{content.sections[0]?.body}</p>
          </div>
          <div>
            <p className="effects-step">YOUR AUDIO</p>
            <h2>Edit what you have permission to use.</h2>
            <p>Choose an audio file from your device, preview the result, and keep your MP3. The file is processed in your browser.</p>
          </div>
        </section>
        {mode !== "nightcore" ? <section className="shell effects-guide" aria-label="Audio editing guide">
          {content.sections.slice(1).filter((section) => section.id !== "faq").map((section) => <article key={section.id}>
            <h2 id={section.id}>{section.title}</h2><p>{renderCopy(section.body)}</p>
          </article>)}
        </section> : null}
        <section className="shell effects-faq" aria-label="Common questions">
          <h2>{content.sections.find((section) => section.id === "faq")?.title ?? "Good to know"}</h2>
          <div>
            {(content.faq ?? []).map((item) => (
              <details key={item.question}>
                <summary>{item.question}</summary>
                <p>{renderCopy(item.answer)}</p>
              </details>
            ))}
          </div>
        </section>
        <section className="shell effects-related" aria-labelledby="related-tools-title">
          <h2 id="related-tools-title">Explore more audio tools</h2>
          <p>Choose a different effect. Each tool has its own page.</p>
          <div className="effects-related-grid">
            {([
              ["sped-up", "/sped-up/", "Sped Up", "Choose a faster speed and raise the pitch."],
              ["nightcore", "/nightcore/", "Nightcore", "A faster, higher, brighter preset."],
              ["slowed-reverb", "/slowed-reverb/", "Slowed + Reverb", "Slow down, lower the pitch and add space."],
              ["speed", "/change-audio-speed/", "Change Audio Speed", "Choose a slower or faster pace."],
              ["pitch", "/change-audio-pitch/", "Change Audio Pitch", "Raise or lower pitch at the original speed."],
            ] as const).filter(([tool]) => tool !== mode).map(([tool, href, title, description]) => (
              <Link href={href} key={tool}><h3>{title}<span aria-hidden="true"> ↗</span></h3><p>{description}</p></Link>
            ))}
          </div>
        </section>
      </main>
      <SiteFooter config={siteConfig} />
    </>
  );
}


function renderCopy(value: string) {
  const text = String(value ?? "");
  const chunks = text.split(/(\*\*[^*]+\*\*|\[[^\]]+\]\([^)\s]+\))/g);
  return chunks.map((chunk, index) => {
    const bold = /^\*\*([^*]+)\*\*$/.exec(chunk);
    if (bold) return <strong key={index}>{bold[1]}</strong>;
    const link = /^\[([^\]]+)\]\(([^)\s]+)\)$/.exec(chunk);
    if (!link) return chunk;
    const label = link[1];
    const href = link[2];
    if (href.startsWith("https://")) {
      return <a key={index} href={href} data-prose-link="" rel="nofollow noopener" target="_blank">{label}</a>;
    }
    return <a key={index} href={href} data-prose-link="">{label}</a>;
  });
}

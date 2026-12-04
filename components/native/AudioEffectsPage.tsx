import type { PageContent } from "@/lib/content";
import { siteConfig } from "@/lib/site-config";
import { SiteFooter, SiteHeader } from "@/components/site/SiteChrome";
import AudioEffectsTool, { type EffectMode } from "./AudioEffectsTool";

export default function AudioEffectsPage({ content, mode }: { content: PageContent; mode: EffectMode }) {
  return (
    <>
      <SiteHeader config={siteConfig} />
      <main id="main" className="effects-page">
        <section className="effects-hero">
          <div className="shell effects-hero-inner">
            <p className="effects-eyebrow">AUDIO EFFECTS · FREE IN YOUR BROWSER</p>
            <h1>{content.h1}</h1>
            <p className="effects-lead">{renderCopy(content.heroText)}</p>
            <div id="editor"><AudioEffectsTool mode={mode} /></div>
          </div>
        </section>
        <section className="shell effects-info" aria-label="About these effects">
          <div id={content.sections[0]?.id}>
            <p className="effects-step">HOW IT WORKS</p>
            <h2>{content.sections[0]?.title}</h2>
            <p>{content.sections[0]?.body}</p>
          </div>
          <div>
            <p className="effects-step">YOUR AUDIO</p>
            <h2>Edit what you have permission to use.</h2>
            <p>Choose an audio file from your device, preview the result, and keep your MP3. The file is processed in your browser.</p>
          </div>
        </section>
        <section className="shell effects-faq" aria-label="Common questions">
          <h2>Good to know</h2>
          <div>
            {(content.faq ?? []).map((item) => (
              <details key={item.question}>
                <summary>{item.question}</summary>
                <p>{renderCopy(item.answer)}</p>
              </details>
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

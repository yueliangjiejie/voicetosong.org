import Link from "next/link";

import { SiteHeader, SiteFooter } from "@/components/site/SiteChrome";
import { siteConfig } from "@/lib/site-config";
import type { PageContent } from "@/lib/content";
import { renderCopy } from "./PageSections";
import VoiceCatalogue from "./VoiceCatalogue";

// One reading page: the five guided pages under /voices/ etc. each render
// their own approved copy; the shape they share is a title block, a reading
// column with a short "keep reading" rail, and the way back into the tool.
function Guide({ content }: { content: PageContent }) {
  const others = [
    { href: "/turn-your-voice-into-a-song/", label: "Turn your voice into a song" },
    { href: "/ai-song-cover-generator/", label: "AI song covers" },
    { href: "/voices/", label: "The voice library" },
    { href: "/usage-rights/", label: "Usage rights" },
    { href: "/about/", label: "About Voicetosong" },
    { href: "/pricing/", label: "Pricing" },
    { href: "/", label: "Make a song" },
  ];

  return (
    <>
      <SiteHeader config={siteConfig} />
      <main id="main">
        <section className="shell guide-hero">
          <h1>{content.h1}</h1>
          {content.heroText ? <p className="guide-lead">{renderCopy(content.heroText)}</p> : null}
          <p className="guide-cta">
            <Link className="btn btn--primary" href="/">
              Record a song
            </Link>
          </p>
        </section>
        <div className="shell guide-grid">
          <article className="guide-body">
            {content.sections.map((section) => (
              <section id={section.id} key={section.id}>
                <h2>{section.title}</h2>
                {section.body
                  ? section.body.split(/\n{2,}/).map((para, i) => <p key={i}>{renderCopy(para)}</p>)
                  : null}
                {section.id === "voice-catalogue" ? <VoiceCatalogue /> : null}
                {section.id === "faq" && content.faq?.length ? (
                  content.faq.map((item) => (
                    <details key={item.question}>
                      <summary>{item.question}</summary>
                      <p>{renderCopy(item.answer)}</p>
                    </details>
                  ))
                ) : null}
              </section>
            ))}
            <section className="guide-back" id="back-to-the-tool">
              <h2>Make your own song</h2>
              <p>
                The tool is one page: record a line or upload a take, pick a style and get a
                finished song with your voice in it.
              </p>
              <p>
                <Link className="btn btn--primary" href="/">
                  Make a song with your voice
                </Link>
              </p>
            </section>
          </article>
          <aside className="guide-aside" aria-label="Keep reading">
            <h2>Keep reading</h2>
            <ul>
              {others.map((item) => (
                <li key={item.href}>
                  <Link href={item.href}>{item.label}</Link>
                </li>
              ))}
            </ul>
          </aside>
        </div>
      </main>
      <SiteFooter config={siteConfig} />
    </>
  );
}

export default function GuidePage({ content }: { content: PageContent }) {
  return <Guide content={content} />;
}

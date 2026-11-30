import Link from "next/link";

import { SiteHeader, SiteFooter } from "@/components/site/SiteChrome";
import { SharePlayer } from "@/components/native/SharePlayer";
import { AppHook } from "@/components/native/AppHook";
import { Paragraphs } from "@/components/native/Sections";
import { siteConfig } from "@/lib/site-config";
import type { PageContent } from "@/lib/content";
import { renderCopy } from "./PageSections";

type Cta = { label: string; href: string; primary?: boolean };

export default function SharePage({ content }: { content: PageContent }) {
  const sections = content.sections ?? [];
  const faq = content.faq ?? [];
  const ctas = ((content.ctas ?? []) as Cta[]).slice(0, 2);

  return (
    <>
      <SiteHeader config={siteConfig} />
      <main id="main" className="page">
        <article className="shell share-page">
          <header className="share-hero">
            <h1>{content.h1}</h1>
            {content.heroText ? <p className="share-lead">{renderCopy(content.heroText)}</p> : null}
          </header>

          <div className="share-stage">
            <SharePlayer />
          </div>

          <div className="share-body">
            {sections.map((s) => (
              <section key={s.id} id={s.id} className="share-section">
                <h2>{s.title}</h2>
                <Paragraphs text={s.body} />
                {s.items && s.items.length ? (
                  <ul className="item-grid share-items">
                    {s.items.map((item) => (
                      <li key={item.title} className="item-card">
                        <h3>{item.title}</h3>
                        <p>{renderCopy(item.body)}</p>
                      </li>
                    ))}
                  </ul>
                ) : null}
              </section>
            ))}
          </div>

          {faq.length ? (
            <section className="share-faq">
              <h2>Questions listeners ask</h2>
              <dl>
                {faq.map((q) => (
                  <div key={q.question} className="share-faq-item">
                    <dt>{q.question}</dt>
                    <dd>{renderCopy(q.answer)}</dd>
                  </div>
                ))}
              </dl>
            </section>
          ) : null}

          <div className="share-cta">
            <p>This link plays the song only. Making one takes a voice, a style and about two minutes.</p>
            {ctas.map((cta) => (
              <Link
                key={cta.href}
                href={cta.href}
                className={cta.primary ? "btn btn--primary" : "btn btn--quiet"}
              >
                {cta.label}
              </Link>
            ))}
          </div>

          <AppHook variant="share" />
        </article>
      </main>
      <SiteFooter config={siteConfig} />
    </>
  );
}

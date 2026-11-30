import Link from "next/link";
import { SiteHeader, SiteFooter } from "@/components/site/SiteChrome";
import { siteConfig } from "@/lib/site-config";
import type { PageContent } from "@/lib/content";
import { Inline, SectionBody } from "./Sections";

function slugId(id: string) {
  return `section-${id}`;
}

export default function DocRoute({ content }: { content: PageContent }) {
  const sections = content.sections ?? [];
  const faq = content.faq ?? [];
  return (
    <>
      <SiteHeader config={siteConfig} />
      <main id="main">
        <div className="shell">
          <header className="doc-hero">
            <h1>{content.h1}</h1>
            {content.heroText ? (
              <p className="lead">
                <Inline text={content.heroText} />
              </p>
            ) : null}
          </header>

          <div className="doc-layout">
            <nav className="doc-toc" aria-label="On this page">
              <p className="doc-toc-title">On this page</p>
              {sections.map((s) => (
                <a key={s.id} href={`#${slugId(s.id)}`}>
                  {s.title}
                </a>
              ))}
              {faq.length ? <a href="#questions">Questions</a> : null}
            </nav>

            <div className="doc-body">
              {sections.map((s) => (
                <section key={s.id} id={slugId(s.id)} className="doc-section">
                  <h2>{s.title}</h2>
                  <SectionBody section={s} />
                </section>
              ))}

              <div className="doc-cta">
                <p>Make a song from your own voice and hear what it sounds like.</p>
                <Link className="btn btn--primary" href="/#take">
                  Turn your voice into a song
                </Link>
              </div>

              {faq.length ? (
                <section id="questions" className="doc-section">
                  <h2>Questions people ask</h2>
                  <dl className="faq">
                    {faq.map((f, i) => (
                      <div className="faq-item" key={i}>
                        <dt>{f.question}</dt>
                        <dd>
                          <Inline text={f.answer} />
                        </dd>
                      </div>
                    ))}
                  </dl>
                </section>
              ) : null}
            </div>
          </div>
        </div>
      </main>
      <SiteFooter config={siteConfig} />
    </>
  );
}

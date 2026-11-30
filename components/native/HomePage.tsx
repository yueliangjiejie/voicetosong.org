import Link from "next/link";

import { SiteFooter, SiteHeader } from "@/components/site/SiteChrome";
import VoiceToSongTool from "@/components/native/VoiceToSongTool";
import { Inline, Paragraphs } from "@/components/native/Sections";
import { siteConfig } from "@/lib/site-config";
import type { PageContent, PageSection } from "@/lib/content";

function WaveLine() {
  const points = [4, 16, 9, 26, 14, 34, 18, 12, 30, 20, 38, 16, 8, 28, 14, 22, 10, 32, 18, 6, 24, 12, 28, 16, 9, 20, 12, 24, 8, 14, 18, 6, 10, 20, 14, 8];
  const width = 340;
  const step = width / (points.length - 1);
  let d = "";
  points.forEach((p, i) => {
    const x = i * step;
    const y = 22 - p / 2;
    d += (i === 0 ? "M" : "L") + x.toFixed(1) + " " + y.toFixed(1) + " ";
  });
  return (
    <svg className="hero-wave" viewBox={"0 0 " + width + " 44"} aria-hidden="true" focusable="false">
      <path d={d} fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function SectionHead({ section }: { section: PageSection }) {
  return (
    <div className="section-head">
      <h2>{section.title}</h2>
      {section.body ? (
        <div className="section-lead">
          <Paragraphs text={section.body} />
        </div>
      ) : null}
    </div>
  );
}

export default function HomePage({ content }: { content: PageContent }) {
  const primaryCta = content.ctas?.find((c) => c.primary);
  const secondaryCta = content.ctas?.find((c) => !c.primary);

  return (
    <>
      <SiteHeader config={siteConfig} />
      <main id="main">
        <section className="hero-band" aria-labelledby="hero-title">
          <div className="shell hero-grid">
            <div className="hero-copy">
              <h1 id="hero-title">{content.h1}</h1>
              <WaveLine />
              <p className="hero-lead">{content.heroText}</p>
              <p className="hero-note">
                One whole song a day is free, no signup. You hear it before anyone asks you for anything.
              </p>
              <div className="hero-actions">
                {primaryCta ? (
                  <a className="quiet-link" href="#take">
                    {primaryCta.label}
                  </a>
                ) : null}
                {secondaryCta ? (
                  <Link className="quiet-link" href={secondaryCta.href}>
                    {secondaryCta.label}
                  </Link>
                ) : null}
              </div>
            </div>
            <div className="hero-tool" id="take">
              <VoiceToSongTool pricingHref="/pricing/" />
            </div>
          </div>
        </section>

        {content.sections.map((section) => {
          if (section.id === "how-it-works") {
            return (
              <section className="section" id={section.id} key={section.id} aria-labelledby="how-title">
                <div className="shell">
                  <h2 id="how-title">{section.title}</h2>
                  {section.body ? (
                    <div className="section-lead">
                      <Paragraphs text={section.body} />
                    </div>
                  ) : null}
                  <ol className="steps-grid">
                    {(section.steps ?? []).map((step, i) => (
                      <li className="step" key={step.title}>
                        <span className="step-no" aria-hidden="true">
                          {i + 1}
                        </span>
                        <div>
                          <h3>{step.title}</h3>
                          <p>
                            <Inline text={step.body} />
                          </p>
                        </div>
                      </li>
                    ))}
                  </ol>
                  {section.items?.length ? (
                    <div className="note-cards">
                      {section.items.map((item) => (
                        <div className="note-card" key={item.title}>
                          <h3>{item.title}</h3>
                          <p>
                            <Inline text={item.body} />
                          </p>
                        </div>
                      ))}
                    </div>
                  ) : null}
                </div>
              </section>
            );
          }
          if (section.id === "rights-and-limits") {
            return (
              <section className="section section--tone" id={section.id} key={section.id} aria-labelledby="rights-title">
                <div className="shell">
                  <SectionHead section={section} />
                  <div className="rights-grid">
                    {(section.items ?? []).map((item) => (
                      <div className="rights-item" key={item.title}>
                        <h3>{item.title}</h3>
                        <p>
                          <Inline text={item.body} />
                        </p>
                      </div>
                    ))}
                  </div>
                </div>
              </section>
            );
          }
          if (section.id === "faq") {
            return (
              <section className="section" id={section.id} key={section.id} aria-labelledby="faq-title">
                <div className="shell faq-grid">
                  <div>
                    <h2 id="faq-title">{section.title}</h2>
                    {section.body ? (
                      <div className="section-lead">
                        <Paragraphs text={section.body} />
                      </div>
                    ) : null}
                    <dl className="faq">
                      {(content.faq ?? []).map((item) => (
                        <div className="faq-item" key={item.question}>
                          <dt>{item.question}</dt>
                          <dd>
                            <Inline text={item.answer} />
                          </dd>
                        </div>
                      ))}
                    </dl>
                  </div>
                  <aside className="aside-note">
                    <h3>Before you record</h3>
                    <p>
                      Use your own voice. If you want another timbre, pick a library voice in the tool and read its
                      licence first.
                    </p>
                    <p>
                      <Link href="/pricing/">What the free run includes</Link>
                      <br />
                      <Link href="/privacy/">How recordings are kept</Link>
                    </p>
                  </aside>
                </div>
              </section>
            );
          }
          return (
            <section className="section" id={section.id} key={section.id}>
              <div className="shell">
                <SectionHead section={section} />
              </div>
            </section>
          );
        })}
      </main>
      <SiteFooter config={siteConfig} />
    </>
  );
}

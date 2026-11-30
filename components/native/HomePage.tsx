import Link from "next/link";

import { SiteFooter, SiteHeader } from "@/components/site/SiteChrome";
import VoiceToSongTool from "@/components/native/VoiceToSongTool";
import { Inline, Paragraphs } from "@/components/native/Sections";
import { siteConfig } from "@/lib/site-config";
import type { PageContent, PageSection } from "@/lib/content";
import { renderCopy } from "./PageSections";

const STAGES = ["Voice uploaded", "Backing track", "Mixing", "Song complete"];

function StageStrip() {
  return (
    <svg
      className="stage-strip"
      viewBox="0 0 720 108"
      role="img"
      aria-labelledby="stage-strip-title"
      focusable="false"
    >
      <title id="stage-strip-title">
        The four stages the voice to song card shows: voice uploaded, backing track, mixing, song complete.
      </title>
      {STAGES.map((label, i) => {
        const x = 4 + i * 180;
        const done = i < 2;
        return (
          <g key={label}>
            <circle cx={x + 12} cy={26} r="12" className={done ? "stage-dot is-done" : "stage-dot"} />
            <text x={x + 12} y={31} className={done ? "stage-check" : "stage-index"} textAnchor="middle">
              {done ? "\u2713" : String(i + 1)}
            </text>
            <text x={x + 32} y={31} className={done ? "stage-name is-done" : "stage-name"}>
              {label}
            </text>
          </g>
        );
      })}
      <rect x="4" y="68" width="712" height="10" rx="5" className="stage-track" />
      <rect x="4" y="68" width="356" height="10" rx="5" className="stage-fill" />
      <text x="4" y="100" className="stage-caption">
        Reading the take, then building the music
      </text>
    </svg>
  );
}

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
            <div className="hero-head">
              <h1 id="hero-title" className="hero-title">{content.h1}</h1>
              <WaveLine />
            </div>
            <div className="hero-tool" id="take">
              <VoiceToSongTool pricingHref="/pricing/" />
            </div>
            <div className="hero-foot">
              {content.heroText ? <p className="hero-lead">{renderCopy(content.heroText)}</p> : null}
              {primaryCta || secondaryCta ? (
                <p className="hero-links">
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
                </p>
              ) : null}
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
                  <figure className="stage-figure">
                    <StageStrip />
                    <figcaption>
                      How the card reads while a song is made: the four stages tick off as they finish, and one bar tracks the whole job.
                    </figcaption>
                  </figure>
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
                  <h2 id="rights-title">{section.title}</h2>
                  {section.body ? (
                    <div className="section-lead">
                      <Paragraphs text={section.body} />
                    </div>
                  ) : null}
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
                <div className="shell">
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
                    <ul className="closing-links">
                      <li>
                        <Link href="/turn-your-voice-into-a-song/">The steps of turning a voice into a song</Link>
                      </li>
                      <li>
                        <Link href="/ai-song-cover-generator/">How song covers work</Link>
                      </li>
                      <li>
                        <Link href="/voices/">The voice library and its licences</Link>
                      </li>
                      <li>
                        <Link href="/usage-rights/">What a finished song may be used for</Link>
                      </li>
                      <li>
                        <Link href="/about/">Who runs the studio</Link>
                      </li>
                    </ul>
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

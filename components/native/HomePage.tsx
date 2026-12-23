import { existsSync } from "node:fs";
import Link from "next/link";

import { SiteFooter, SiteHeader } from "@/components/site/SiteChrome";
import type { Lead } from "@/lib/audio/melody";
import DemoVideo from "./DemoVideo";
import FirstListen from "./FirstListen";
import "./first-listen.css";
import VoiceToSongTool from "@/components/native/VoiceToSongTool";
import { RecoveryNotice } from "./RecoveryNotice";
import { Inline, Paragraphs } from "@/components/native/Sections";
import { GuideLinks } from "./ToolGuide";
import { siteConfig, type Route } from "@/lib/site-config";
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

export default function HomePage({ route, content, memo = false, lead }: { route: Route; content: PageContent; memo?: boolean; lead?: Lead }) {
  const inner = memo || !!lead;
  const primaryCta = content.ctas?.find((c) => c.primary);
  const secondaryCta = content.ctas?.find((c) => !c.primary);

  return (
    <>
      <SiteHeader config={siteConfig} />
      <main id="main">
        <section className={inner ? "hero-band" : "hero-band home-studio"} aria-labelledby="hero-title">
          <div className={inner ? "shell hero-grid voice-inner" : "shell hero-grid"}>
            <div className="hero-head">
              <h1 id="hero-title" className="hero-title">{!inner && content.h1 === "Turn Your Voice Into a Song" ? <>Turn Your Voice <em>Into a Song</em></> : content.h1}</h1>
              {inner ? <p className="hero-lead">{content.heroText}</p> : null}
              {!inner && <>
                <p className="studio-copy"><span>Sing a line or upload a voice memo.<br /></span>Keep your voice and timing. Add music. Paste or upload one recording below and it becomes a full song.</p>
                <FirstListen />
              </>}
              {memo ? <a className="quiet-link" href="/iphone-voice-memo-to-song/">How to save an iPhone memo to Files</a>
                : inner && <a className="quiet-link" href="/demos/">Watch the song maker demo</a>}
            </div>
            <div className="hero-tool" id="take">
              <VoiceToSongTool
                pricingHref="/pricing/"
                memo={memo}
                home={!inner}
                lead={lead}
                hasExampleSong={inner && existsSync("public/sounds/sample-voice-8s.wav") && existsSync("public/sounds/sample-song-8s.mp3")}
              />
              <RecoveryNotice />
            </div>
            <div className="hero-foot">
              {!inner && content.heroText ? <p className="hero-lead">{renderCopy(content.heroText)}</p> : null}
              {primaryCta || secondaryCta ? (
                <p className="hero-links">
                  {primaryCta ? (
                    <a className="quiet-link" data-record-own href="#take">
                      {primaryCta.label}
                    </a>
                  ) : null}
                  {secondaryCta ? (
                    <Link className="quiet-link" href={secondaryCta.href}>
                      {secondaryCta.label}
                    </Link>
                  ) : null}
                  {!inner && <a className="quiet-link" href="/demos/">Product demos</a>}
                  <a className="quiet-link" href="/personalized-birthday-song/">Make a birthday song</a>
                </p>
              ) : null}
            </div>
          </div>
          </section>

        {!memo && <GuideLinks parent={route.path} />}
        {memo && <nav aria-label="Recording help" className="shell guide-links">
          <Link href="/combine-voice-memos/">Join several voice memos ↗</Link>
          <Link href="/spoken-word-to-music/">Set a spoken message to music ↗</Link>
          <Link href="/add-music-to-vocals/">Compare a vocal with and without backing ↗</Link>
        </nav>}
        <section className="shell effects-home" aria-labelledby="voice-inputs">
          <div>
            <p className="effects-eyebrow">START WITH YOUR VOICE</p>
            <h2 id="voice-inputs">{inner ? "Try another kind of recording" : "What would you like to make?"}</h2>
            <p>Keep your recording as the lead, change its pitch or use just the melody.</p>
          </div>
          <div className="effects-home-links">
            {inner && <Link href="/">Voice to Song ↗</Link>}
            {!inner && <a href="#take" data-record-own>Keep my voice and add music ↗</a>}
            {!inner && <Link href="/music-gift/">Turn a memory into a gift song ↗</Link>}
            {!inner && <Link href="/demos/#compare">Hear the same clip five ways ↗</Link>}
            {!memo && <Link href="/turn-your-voice-into-a-song/">Voice Memo to Song ↗</Link>}
            {!inner && <Link href="/ai-song-cover-generator/">Sing a cover in your own voice ↗</Link>}
            {lead !== "instrument" && <Link href="/voice-to-music/">Play my melody without vocals ↗</Link>}
            {lead === "humming" && <Link href="/sing-a-synth-melody/">Sing a synth melody ↗</Link>}
            {lead === "speech" && <Link href="/birthday-song-lyrics/">Write a birthday verse ↗</Link>}
            {lead !== "humming" && <Link href="/humming-to-song/">Humming to Song ↗</Link>}
            {lead !== "speech" && <Link href="/speech-to-song/">Put my words to a melody ↗</Link>}
          </div>
        </section>
        {!inner && <section className="shell effects-home" aria-labelledby="effects-home-title">
          <div>
            <p className="effects-eyebrow">AUDIO EDITING</p>
            <h2 id="effects-home-title">Change the speed or add an effect</h2>
            <p>Join two recordings, speed up a chorus or slow it down with reverb. Edit on this device and save an MP3 for free.</p>
          </div>
          <div className="effects-home-links">
            <Link href="/audio-joiner/">Audio Joiner <span aria-hidden="true">↗</span></Link>
            <Link href="/audio-trimmer/">Audio Trimmer <span aria-hidden="true">↗</span></Link>
            <Link href="/mic-test/">Mic Test <span aria-hidden="true">↗</span></Link>
            <Link href="/audio-to-midi/">Audio to MIDI <span aria-hidden="true">↗</span></Link>
            <Link href="/sped-up/">Sped Up <span aria-hidden="true">↗</span></Link>
            <Link href="/nightcore/">Nightcore <span aria-hidden="true">↗</span></Link>
            <Link href="/slowed-reverb/">Slowed + Reverb <span aria-hidden="true">↗</span></Link>
            <Link href="/tap-bpm/">Tap BPM <span aria-hidden="true">↗</span></Link>
            <Link href="/change-audio-speed/">Change Audio Speed <span aria-hidden="true">↗</span></Link>
          </div>
        </section>}
        {!inner && <section className="shell effects-home" aria-labelledby="keys-title">
          <div>
            <p className="effects-eyebrow">KEY &amp; PITCH</p>
            <h2 id="keys-title">Find a key you can sing in</h2>
            <p>Check the original key, then move the song up or down while keeping the beat. Try a two-semitone shift from <Link href="/transpose-c-to-d/">C major to D major</Link>.</p>
          </div>
          <div className="effects-home-links">
            <Link href="/key-finder/">Key Finder <span aria-hidden="true">↗</span></Link>
            <Link href="/song-key-changer/">Song Key Changer <span aria-hidden="true">↗</span></Link>
            <Link href="/change-audio-pitch/">Change Audio Pitch <span aria-hidden="true">↗</span></Link>
          </div>
        </section>}

        {!inner && <section className="shell effects-home" aria-labelledby="gifts-title">
          <div>
            <p className="effects-eyebrow">MUSIC GIFTS</p>
            <h2 id="gifts-title">Turn a shared memory into a birthday song</h2>
            <p>Start with a name and a detail only you two know. Try these <Link href="/birthday-song-lyrics/">birthday lyric ideas</Link> or write your own chorus.</p>
          </div>
          <div className="effects-home-links">
            <Link href="/personalized-birthday-song/">Personalized Birthday Song ↗</Link>
            <Link href="/birthday-song-for-mom/">Birthday Song for Mom ↗</Link>
            <Link href="/music-gift/">Personalized Music Gift ↗</Link>
          </div>
        </section>}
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
                  {!inner && <DemoVideo name="voice-to-song" title="Voice to song" duration="0:25" />}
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
                      Keep this tab open until you see Song complete.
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
                </div>
              </section>
            );
          }
          if (["what-song", "three-steps", "real-examples", "voice-song-faq", "try-it"].includes(section.id)) {
            return (
              <section className="section" id={section.id} key={section.id} aria-labelledby={`${section.id}-title`}>
                <div className="shell">
                  <h2 id={`${section.id}-title`}>{section.title}</h2>
                  {section.body ? (
                    <div className="section-lead">
                      <Paragraphs text={section.body} />
                    </div>
                  ) : null}
                  {section.steps?.length ? (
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
                  ) : null}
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
          return (
            <section className="section" id={section.id} key={section.id}>
              <div className="shell">
                <SectionHead section={section} />
              </div>
            </section>
          );
        })}

        <section className="section section--closing" aria-label="Make your song">
          <div className="shell closing-row">
            <h2>Listen and share your song for free.</h2>
            <a className="btn btn--primary" data-record-own href="#take">
              Make my song
            </a>
          </div>
        </section>
      </main>
      <SiteFooter config={siteConfig} />
    </>
  );
}

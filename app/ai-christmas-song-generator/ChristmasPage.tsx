// /ai-christmas-song-generator/ — seasonal tool page (strat-2026-12-23-09badbaf).
// The composition follows the music-gift page: the route renders its own
// static document with the shared header and stylesheet, the site's
// voice-to-song tool sits directly under the H1 (one short hint between
// them), and the copy from content/ai-christmas-song-generator.json
// (authored by christmas-seo-copy) renders below the tool, ending with the
// hub link home and the sibling pages. The copy JSON is read at build time
// through the server-only content loader; if it is missing, the page still
// renders complete, indexable English copy from the fallbacks here.
import { loadPageContent } from "@/lib/content-loader";
import { siteConfig } from "@/lib/site-config";
import { recipeStyles } from "@/components/native/recipe-styles";
import { stylesheetHref } from "@/lib/static-assets";
import { SiteHeader } from "@/components/site/SiteChrome";
import VoiceToSongTool from "@/components/native/VoiceToSongTool";
import { inline } from "@/components/Layout";
import "./christmas.css";

const FALLBACK_H1 = "AI Christmas Song Generator";
const FALLBACK_HERO =
  "Record one line, said or sung. Pick a Christmas style and hear it back as a full song you can send.";

function splitSentences(text: string): string[] {
  return (text.match(/[^.!?]+[.!?]+|[^.!?]+$/g) ?? [text])
    .map((sentence) => sentence.trim())
    .filter(Boolean);
}

export default async function ChristmasPage() {
  const content = await loadPageContent("ai-christmas-song-generator");
  const h1 = content.h1 || FALLBACK_H1;
  // One short hint after the H1; the rest of the answer sits below the tool.
  const [hint, ...rest] = splitSentences(content.heroText || FALLBACK_HERO);
  const intro = rest.join(" ");
  const sections = content.sections ?? [];
  const faq = content.faq ?? [];

  return (
    <html lang="en-US">
      <head>
        <link rel="stylesheet" href={stylesheetHref(recipeStyles)} />
      </head>
      <body data-composition="native-authored" className="christmas-page">
        <SiteHeader config={siteConfig} currentPath="/ai-christmas-song-generator/" />
        <main className="christmas-main">
          <div className="christmas-hero">
            <h1>{h1}</h1>
            {hint ? <p className="christmas-hint">{hint}</p> : null}
          </div>
          <div className="christmas-tool" id="generator">
            <VoiceToSongTool pricingHref="/pricing/" />
          </div>
          {intro ? <p className="christmas-intro">{inline(intro)}</p> : null}
          {sections.map((section) => (
            <section
              key={section.id || section.title}
              id={section.id}
              className="christmas-section"
              aria-labelledby={section.id ? `${section.id}-title` : undefined}
            >
              <h2 id={section.id ? `${section.id}-title` : undefined}>{section.title}</h2>
              {section.body ? <p>{inline(section.body)}</p> : null}
              {section.items?.length ? (
                <ul>
                  {section.items.map((item, index) => (
                    <li key={index}>
                      {item.title ? <strong>{item.title}</strong> : null}
                      {item.body ? <p>{inline(item.body)}</p> : null}
                    </li>
                  ))}
                </ul>
              ) : null}
              {section.steps?.length ? (
                <ol>
                  {section.steps.map((step, index) => (
                    <li key={index}>
                      <strong>{step.title}</strong>
                      {step.body ? <p>{inline(step.body)}</p> : null}
                    </li>
                  ))}
                </ol>
              ) : null}
            </section>
          ))}
          {faq.length ? (
            <section id="faq" className="christmas-section christmas-faq" aria-labelledby="faq-title">
              <h2 id="faq-title">Christmas song generator questions</h2>
              <div className="faq">
                {faq.map((entry, index) => (
                  <div key={index}>
                    <h3>{entry.question}</h3>
                    <p>{inline(entry.answer)}</p>
                  </div>
                ))}
              </div>
            </section>
          ) : null}
          <section id="related" className="christmas-section christmas-related" aria-labelledby="related-title">
            <h2 id="related-title">More ways to turn your voice into a song</h2>
            <p>
              This AI Christmas song generator is one of the voice-to-song tools on Voicetosong. The
              same recording flow works all year, and a song made here can be sent as a{" "}
              <a href="/music-gift/">personalized music gift</a> long after the tree comes down.
            </p>
            <ul>
              <li>
                <a href="/">Voicetosong — the voice-to-song studio</a>
              </li>
              <li>
                <a href="/music-gift/">Music Gift — send a song with a note and a card</a>
              </li>
              <li>
                <a href="/turn-your-voice-into-a-song/">Turn your voice into a song — the year-round guide</a>
              </li>
            </ul>
          </section>
        </main>
        <footer className="christmas-footer">
          <a href="/">Voicetosong</a>
          <a href="/music-gift/">Music gift</a>
          <a href="/turn-your-voice-into-a-song/">Voice into a song</a>
          <a href="/privacy/">Privacy</a>
          <a href="/terms/">Terms</a>
          <a href="/contact/">Help</a>
        </footer>
      </body>
    </html>
  );
}

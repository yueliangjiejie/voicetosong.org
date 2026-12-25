import { readFileSync } from "node:fs";
import type { Metadata } from "next";
import type { ReactNode } from "react";
import { SiteHeader } from "@/components/site/SiteChrome";
import VoiceToSongTool from "@/components/native/VoiceToSongTool";
import { recipeStyles } from "@/components/native/recipe-styles";
import { stylesheetHref } from "@/lib/static-assets";
import { absoluteSiteUrl, isPreviewDeployment, siteConfig } from "@/lib/site-config";
import { sanitizePageContent } from "@/lib/content";
import type { PageContent } from "@/lib/content";
import { shareCard } from "@/lib/share-card";

// The seasonal route renders its own document, following the /music-gift/
// GiftPage pattern (page-owned <html>, root layout keeps its analytics
// hooks): title, description, canonical, robots and the social cards come
// from generateMetadata below, exactly like the home page.
const CANONICAL_PATH = "/ai-christmas-song-generator/";
const canonical = absoluteSiteUrl(CANONICAL_PATH);
const content = sanitizePageContent(
  JSON.parse(readFileSync("content/ai-christmas-song-generator.json", "utf8")) as PageContent,
);

const pageTitle = content.title || content.h1;
const pageDescription = (content.description || content.heroText || content.h1).slice(0, 300);
const ogCard = shareCard(content.hero?.src) ?? shareCard(siteConfig.ogImage) ?? shareCard(siteConfig.brandLogo);
const ogImage = ogCard?.src ?? siteConfig.brandLogo ?? null;

export async function generateMetadata(): Promise<Metadata> {
  return {
    title: pageTitle,
    description: pageDescription,
    alternates: { canonical },
    // Indexed in production; a preview build stays out of the index the way
    // every other page does.
    robots: isPreviewDeployment() ? { index: false, follow: false } : { index: true, follow: true },
    openGraph: {
      title: pageTitle,
      description: pageDescription,
      url: canonical,
      siteName: siteConfig.brandName,
      ...(ogImage ? { images: [{ url: absoluteSiteUrl(ogImage), width: ogCard?.width, height: ogCard?.height }] } : {}),
    },
    twitter: {
      card: ogImage ? "summary_large_image" : "summary",
      title: pageTitle,
      description: pageDescription,
      ...(ogImage ? { images: [absoluteSiteUrl(ogImage)] } : {}),
    },
  };
}

const MARKDOWN_LINK = /\[([^\]]+)\]\(([^)\s]+)\)/g;

/** The frozen bodies link the hub and the sibling pages as [label](/path/);
 *  render those inline so the answers keep their anchors. */
function InlineCopy({ text }: { text: string }) {
  const nodes: ReactNode[] = [];
  let last = 0;
  let key = 0;
  for (const match of text.matchAll(MARKDOWN_LINK)) {
    const start = match.index ?? 0;
    if (start > last) nodes.push(text.slice(last, start));
    nodes.push(
      <a key={key++} href={match[2]}>{match[1]}</a>,
    );
    last = start + match[0].length;
  }
  if (last < text.length) nodes.push(text.slice(last));
  return <>{nodes}</>;
}

function Prose({ text }: { text: string }) {
  return (
    <>
      {text.split(/\n{2,}/).map((paragraph, index) => (
        <p key={index}><InlineCopy text={paragraph} /></p>
      ))}
    </>
  );
}

// The page's JSON-LD, written as the meta the postbuild injector turns into
// the script element (the same channel PageRenderer uses): the copy's own
// WebPage node first, then its FAQ and the breadcrumb back to the hub.
const homeUrl = absoluteSiteUrl("/");
const ownSchemaNode: Record<string, unknown> = { ...(content.schema ?? {}) };
delete ownSchemaNode["@context"];
const graphNodes: Record<string, unknown>[] = [ownSchemaNode];
if (content.faq?.length) {
  graphNodes.push({
    "@type": "FAQPage",
    mainEntity: content.faq.map((entry) => ({
      "@type": "Question",
      name: entry.question,
      acceptedAnswer: { "@type": "Answer", text: entry.answer },
    })),
  });
}
graphNodes.push({
  "@type": "BreadcrumbList",
  itemListElement: [
    { "@type": "ListItem", position: 1, name: siteConfig.brandName, item: { "@type": "WebPage", "@id": homeUrl, name: siteConfig.brandName, url: homeUrl } },
    { "@type": "ListItem", position: 2, name: content.h1, item: { "@type": "WebPage", "@id": canonical, name: content.h1, url: canonical } },
  ],
});

export default function AiChristmasSongGeneratorPage() {
  return (
    <html lang={siteConfig.language || "en"}>
      <head>
        <link rel="stylesheet" href={stylesheetHref(recipeStyles)} />
        <meta name="shipsite-page-graph" content={JSON.stringify({ "@context": "https://schema.org", "@graph": graphNodes })} />
      </head>
      <body data-composition="native-authored">
        <SiteHeader config={siteConfig} currentPath={CANONICAL_PATH} />
        <main className="tool-guide">
          <div className="shell">
            <section className="guide-hero page-hero">
              <h1>{content.h1}</h1>
              <p>{content.heroText}</p>
              {/* The tool entry sits straight under the H1: #take is the
                  recorder below; /music-gift/ is where the copy continues. */}
              <div className="guide-links">
                {content.ctas.map((cta) => (
                  <a key={cta.href} className={cta.primary ? "btn btn--primary" : "quiet-link"} href={cta.href}>{cta.label}</a>
                ))}
              </div>
            </section>
            {/* The working preset tool: record a spoken or sung line, pick a
                style preset, and the site's own generation bridge sings the
                full song in place. */}
            <section id="take" className="hero-tool">
              <VoiceToSongTool pricingHref="/pricing/" />
            </section>
            {/* The answers sit below the tool. */}
            <div className="guide-body">
              {content.sections.map((section) => (
                <section key={section.id} id={section.id}>
                  <h2>{section.title}</h2>
                  {section.body ? <Prose text={section.body} /> : null}
                  {section.id === "faq" && content.faq?.length ? (
                    <div className="faq">
                      {content.faq.map((entry) => (
                        <div key={entry.question}>
                          <h3>{entry.question}</h3>
                          <Prose text={entry.answer} />
                        </div>
                      ))}
                    </div>
                  ) : null}
                  {section.items?.map((item) => (
                    <div key={item.title}>
                      <h3>{item.title}</h3>
                      <Prose text={item.body} />
                    </div>
                  ))}
                </section>
              ))}
              <div className="guide-links">
                <a href="/">Voicetosong</a>
                <a href="/music-gift/">Personalized music gift</a>
                <a href="/turn-your-voice-into-a-song/">Turn your voice into a song</a>
              </div>
            </div>
          </div>
        </main>
        <footer className="shell guide-links">
          <a href="/">Voicetosong</a>
          <a href="/music-gift/">Music gifts</a>
          <a href="/turn-your-voice-into-a-song/">Voice memo to song</a>
          <a href="/privacy/">Privacy</a>
          <a href="/terms/">Terms</a>
          <a href="/contact/">Help</a>
        </footer>
      </body>
    </html>
  );
}

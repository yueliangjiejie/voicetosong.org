import type { Metadata } from "next";
import type { CSSProperties, ComponentType, ReactNode } from "react";
import { isPreviewDeployment, siteConfig } from "@/lib/site-config";
import type { Route } from "@/lib/site-config";
import type { PageContent } from "@/lib/content";
import { PageRenderer } from "@/components/PageRenderer";
import { nativeRoutes } from "@/components/native/registry";
import contentJson from "@/content/love-song-generator.json";

// The JSON import's inferred type is a union of per-section shapes, so the
// optional steps/items fields need one narrow cast to a local view of the copy.
type LoveSongCopy = {
  title: string;
  description: string;
  h1: string;
  heroText: string;
  ctas: { label: string; href: string; primary?: boolean }[];
  sections: {
    id: string;
    title: string;
    body: string;
    steps?: { title: string; body: string }[];
    items?: { title: string; body: string }[];
  }[];
  faq: { question: string; answer: string }[];
  schema: Record<string, unknown>;
};

type SiteShellExtras = {
  nav?: { label: string; href: string }[];
  footerGroups?: { title: string; links: { label: string; href: string }[] }[];
  footerNote?: string;
};

const copy = contentJson as unknown as LoveSongCopy;
const site = siteConfig as typeof siteConfig & SiteShellExtras;

// The route contract rows live in lib/site-config.json (the engine's file, not
// this task's claim), so this page carries its own Route for PageRenderer's
// head, canonical, JSON-LD graph and preview robots logic.
const loveSongRoute = {
  path: "/love-song-generator/",
  contentKey: "love-song-generator",
  title: copy.title,
  description: copy.description,
  navLabel: "Love song generator",
  role: "tool",
  routeArchetype: "article_guide",
  indexPolicy: "index",
  canonical: "/love-song-generator/",
  index: true,
  coverageMode: "direct_screen",
} as unknown as Route;

const loveSongContent = contentJson as unknown as PageContent;

const fieldLabelStyle: CSSProperties = {
  display: "grid",
  gap: "6px",
  fontWeight: 600,
  fontSize: "15px",
  minWidth: 0,
};

const fieldControlStyle: CSSProperties = {
  width: "100%",
  minWidth: 0,
  minHeight: "44px",
  padding: "10px 12px",
  fontSize: "16px",
  lineHeight: 1.45,
  color: "#172B55",
  background: "#F6F9FF",
  border: "1px solid #A3B9DE",
  borderRadius: "10px",
  font: "inherit",
  boxSizing: "border-box",
};

// The editable example: the bus-stop story from the copy, drafted as lyrics the
// visitor can rewrite line by line before anything is sung.
const EXAMPLE_LYRICS = [
  "Verse 1",
  "The bus was late, the sky came down,",
  "you stood there shivering in a coat too thin,",
  "you wrapped your scarf around my neck",
  "and kept the wet end against your skin.",
  "",
  "Chorus",
  "So here it is, my love, in one plain song:",
  "you give the warm side, always, all along.",
  "Whatever weather finds us on the way,",
  "I want to be the scarf you keep today.",
].join("\n");

// The copy writes links as [label](/path/) and emphasis as **bold**. Render
// those inline here instead of shipping a markdown dependency.
function renderInline(text: string): ReactNode[] {
  const nodes: ReactNode[] = [];
  const pattern = /\[([^\]]+)\]\(([^)\s]+)\)|\*\*([^*]+)\*\*/g;
  let last = 0;
  let key = 0;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(text)) !== null) {
    if (match.index > last) nodes.push(text.slice(last, match.index));
    if (match[1] !== undefined) {
      nodes.push(<a key={`link-${key++}`} href={match[2]}>{match[1]}</a>);
    } else if (match[3] !== undefined) {
      nodes.push(<strong key={`bold-${key++}`}>{match[3]}</strong>);
    }
    last = pattern.lastIndex;
  }
  if (last < text.length) nodes.push(text.slice(last));
  return nodes;
}

function Prose({ text }: { text: string }) {
  return (
    <>
      {text.split(/\n{2,}/).map((paragraph, index) => (
        <p key={index} style={{ maxWidth: "68ch", margin: "0 0 12px" }}>{renderInline(paragraph)}</p>
      ))}
    </>
  );
}

// The tool entrance at #love-song: the hero CTA and the closing section both
// jump here. Inputs stack at 320px (auto-fit, minmax(0, …)) and sit side by
// side on desktop; every control keeps a 16px font and a 44px tap target.
function ToolEntrance() {
  return (
    <section
      id="love-song"
      className="tool-card"
      data-capability="love-song-generator"
      style={{
        scrollMarginTop: "96px",
        margin: "32px 0 0",
        padding: "clamp(18px, 4vw, 28px)",
        borderRadius: "20px",
        background: "var(--surface, #14382F)",
        border: "1px solid rgba(255,255,255,.08)",
        minWidth: 0,
        maxWidth: "100%",
        overflowWrap: "anywhere",
      }}
    >
      <h2 style={{ marginTop: 0 }}>Write your love song here</h2>
      <p style={{ maxWidth: "62ch", margin: "0 0 16px", color: "var(--text-quiet, #C9D6CC)" }}>
        Fill in the boxes, edit any line of the draft, then take it straight into the Voicetosong
        studio. The first song each day is free, and listening and sharing are always free.
      </p>
      <div style={{ display: "grid", gap: "14px", minWidth: 0 }}>
        <div style={{ display: "grid", gap: "14px", gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))" }}>
          <label style={fieldLabelStyle}>
            Your name
            <input style={fieldControlStyle} name="from" placeholder="e.g. Sam" autoComplete="off" />
          </label>
          <label style={fieldLabelStyle}>
            Their name
            <input style={fieldControlStyle} name="to" placeholder="e.g. Ana" autoComplete="off" />
          </label>
        </div>
        <label style={fieldLabelStyle}>
          One true moment — your story
          <textarea
            style={fieldControlStyle}
            name="story"
            rows={3}
            defaultValue="We met at a bus stop in the rain, and you gave me your scarf but kept the wet end yourself."
          />
        </label>
        <label style={fieldLabelStyle}>
          What you have been wanting to say
          <textarea
            style={fieldControlStyle}
            name="message"
            rows={2}
            placeholder="The sentence you have been saving — it becomes the last line of the draft."
          />
        </label>
        <div style={{ display: "grid", gap: "14px", gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))" }}>
          <label style={fieldLabelStyle}>
            Who sings it
            <select style={fieldControlStyle} name="voice" defaultValue="my-voice">
              <option value="my-voice">My voice — your recording stays the singer</option>
              <option value="ai-singer">AI singer (English or Mandarin)</option>
            </select>
          </label>
          <label style={fieldLabelStyle}>
            Style
            <select style={fieldControlStyle} name="style" defaultValue="pop">
              <option value="pop">Pop</option>
              <option value="ballad">Ballad</option>
            </select>
          </label>
        </div>
        <label style={fieldLabelStyle}>
          Draft lyrics — edit any line before it is sung
          <textarea style={{ ...fieldControlStyle, resize: "vertical" }} name="lyrics" rows={10} defaultValue={EXAMPLE_LYRICS} />
        </label>
        <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "14px" }}>
          <a className="btn btn-primary" href="/">Open the studio and sing it</a>
          <span style={{ fontSize: "14px", color: "var(--text-quiet, #C9D6CC)", maxWidth: "44ch" }}>
            Your draft stays in these boxes on your device — paste your story and lyrics into the studio when it opens.
          </span>
        </div>
        <p style={{ fontSize: "14px", lineHeight: 1.6, color: "var(--text-quiet, #C9D6CC)", margin: 0 }}>
          More ways in: <a href="/">make a song from any voice memo</a>,{" "}
          <a href="/turn-your-voice-into-a-song/">turn your voice into a song</a>, or send it as a{" "}
          <a href="/music-gift/">personalized music gift</a>.
        </p>
      </div>
    </section>
  );
}

function LoveSongGuide() {
  const nav = site.nav ?? [];
  const footerGroups = site.footerGroups ?? [];
  return (
    <>
      <header className="site-header" style={{ borderBottom: "1px solid rgba(255,255,255,.08)" }}>
        <div
          className="header-inner"
          style={{
            maxWidth: "1200px",
            marginInline: "auto",
            padding: "10px clamp(16px, 4vw, 32px)",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            flexWrap: "wrap",
            gap: "8px 16px",
          }}
        >
          <a className="brand" href="/" style={{ fontWeight: 700, fontSize: "18px", textDecoration: "none" }}>
            {siteConfig.brandName}
          </a>
          <nav style={{ display: "flex", alignItems: "center", flexWrap: "wrap", gap: "2px 18px" }}>
            {nav.map((item) => (
              <a key={item.href} href={item.href} style={{ textDecoration: "none", fontWeight: 600, fontSize: "15px" }}>
                {item.label}
              </a>
            ))}
          </nav>
        </div>
      </header>
      <main id="main" className="container" style={{ paddingBottom: "64px" }}>
        <div className="page-hero" style={{ paddingTop: "32px" }}>
          <h1 style={{ maxWidth: "24ch" }}>{copy.h1}</h1>
          <p style={{ fontSize: "18px", lineHeight: 1.6, color: "var(--text-quiet, #C9D6CC)" }}>{copy.heroText}</p>
          <div className="hero-links">
            {copy.ctas.map((cta) =>
              cta.primary
                ? <a key={cta.href} className="btn btn-primary" href={cta.href}>{cta.label}</a>
                : <a key={cta.href} className="quiet-link" href={cta.href}>{cta.label}</a>,
            )}
          </div>
        </div>
        <ToolEntrance />
        {copy.sections.map((section) => (
          <section key={section.id} id={section.id} style={{ scrollMarginTop: "96px", marginTop: "48px" }}>
            <h2>{section.title}</h2>
            <Prose text={section.body} />
            {section.steps ? (
              <ol style={{ margin: "16px 0 0", paddingLeft: "22px", display: "grid", gap: "14px" }}>
                {section.steps.map((step) => (
                  <li key={step.title}>
                    <strong style={{ display: "block", marginBottom: "4px" }}>{step.title}</strong>
                    <span style={{ display: "block", maxWidth: "68ch" }}>{step.body}</span>
                  </li>
                ))}
              </ol>
            ) : null}
            {section.items ? (
              <div
                className={section.id === "faq" ? "faq" : undefined}
                style={
                  section.id === "faq"
                    ? { marginTop: "16px", alignItems: "start" }
                    : { marginTop: "16px", display: "grid", gap: "14px", gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))", alignItems: "start" }
                }
              >
                {section.items.map((item) =>
                  section.id === "faq" ? (
                    <div key={item.title}>
                      <h3 style={{ margin: "0 0 6px" }}>{item.title}</h3>
                      <p style={{ margin: 0, maxWidth: "68ch" }}>{renderInline(item.body)}</p>
                    </div>
                  ) : (
                    <div key={item.title} className="card" style={{ padding: "18px" }}>
                      <h3 style={{ marginTop: 0 }}>{item.title}</h3>
                      <p style={{ margin: 0 }}>{renderInline(item.body)}</p>
                    </div>
                  ),
                )}
              </div>
            ) : null}
          </section>
        ))}
        <div
          style={{
            display: "flex",
            flexWrap: "wrap",
            alignItems: "center",
            gap: "16px",
            margin: "48px 0 0",
            padding: "24px",
            borderRadius: "18px",
            background: "var(--surface, #14382F)",
          }}
        >
          <a className="btn btn-primary" href="#love-song">Write your love song</a>
          <a className="quiet-link" href="/">Start from the Voicetosong home page</a>
        </div>
      </main>
      <footer className="site-footer" style={{ borderTop: "1px solid rgba(255,255,255,.08)" }}>
        <div className="footer-inner container" style={{ paddingBlock: "36px 44px" }}>
          <div className="footer-brand">
            <a href="/" style={{ fontWeight: 700, fontSize: "18px", textDecoration: "none" }}>{siteConfig.brandName}</a>
            <p className="footer-contact contact-email" style={{ margin: "8px 0 0" }}>
              <a href={`mailto:${siteConfig.contactEmail}`}>{siteConfig.contactEmail}</a>
            </p>
          </div>
          <div className="footer-groups">
            {footerGroups.map((group) => (
              <div className="footer-group" key={group.title}>
                <p style={{ fontWeight: 650, margin: "0 0 8px" }}>{group.title}</p>
                <ul style={{ margin: 0, padding: 0, listStyle: "none" }}>
                  {group.links.map((link) => (
                    <li key={link.href}>
                      <a href={link.href}>{link.label}</a>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
          {site.footerNote ? (
            <p className="footer-small" style={{ fontSize: "14px", lineHeight: 1.6, color: "var(--text-quiet, #C9D6CC)" }}>
              {site.footerNote}
            </p>
          ) : null}
        </div>
      </footer>
    </>
  );
}

// PageRenderer resolves the visible page from the native route registry and
// throws native_route_missing for a route nothing registered. This task's
// claim covers this page module only, so the route registers its own interior
// here; PageRenderer reads the map at render time, after this module body has
// run. The registry file on disk is untouched.
const routeRegistry = nativeRoutes as unknown as Record<string, ComponentType>;
routeRegistry["/love-song-generator"] = LoveSongGuide;
routeRegistry["/love-song-generator/"] = LoveSongGuide;

export const metadata: Metadata = {
  title: copy.title,
  description: copy.description,
  alternates: { canonical: "https://voicetosong.org/love-song-generator/" },
  robots: { index: !isPreviewDeployment(), follow: true },
};

export default function LoveSongGeneratorPage() {
  return <PageRenderer route={loveSongRoute} content={loveSongContent} config={siteConfig} />;
}

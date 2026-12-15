import { SiteFooter, SiteHeader } from "@/components/site/SiteChrome";
import { siteConfig, type Route } from "@/lib/site-config";
import type { PageContent } from "@/lib/content";
import { renderCopy } from "./PageSections";
import GuideAction from "./GuideAction";

export function GuideLinks({ parent }: { parent: string }) {
  return <nav aria-label="Practical guides" className="shell guide-links">
    {siteConfig.routes.filter(r => r.guideFor === parent).map(r =>
      <a key={r.path} href={r.path}>{r.navLabel} <span aria-hidden="true">↗</span></a>)}
  </nav>;
}

export default function ToolGuide({ route, content }: { route: Route; content: PageContent }) {
  const action = content.ctas[0];
  const calculator = route.contentKey.endsWith("-calculator");
  const parent = siteConfig.routes.find(r => r.path === route.guideFor)?.navLabel ??
    (route.guideFor === "/audio-joiner/" ? "Audio Joiner" : "Music Gift");
  return <>
    <SiteHeader config={siteConfig} />
    <main id="main" className="tool-guide">
      <section className="shell guide-hero">
        <a className="quiet-link" href={route.guideFor}>← {parent}</a>
        <h1>{content.h1}</h1>
        <p className="guide-lead">{content.heroText}</p>
        <div id="try"><GuideAction action={action} slug={route.contentKey} /></div>
      </section>
      <div className="shell guide-grid">
        <article className="guide-body">
          {route.contentKey === "add-music-to-vocals" && <section>
            <h2>Compare the vocal and the mix</h2>
            <div className="guide-fields">
              <label>Voice only · 8 sec<audio controls preload="metadata" src="/sounds/sample-voice-8s.wav" /></label>
              <label>Demo mix · 6 sec<audio controls preload="metadata" src="/sounds/demo-mix-6s.mp3" /></label>
            </div>
            <p>The mix is a six-second excerpt from our <a href="/demos/">Voice to Song demo</a>.</p>
          </section>}
          {content.sections.map(s => <section key={s.id} id={s.id}>
            <h2>{s.title}</h2>
            {s.body.split(/\n{2,}/).map((para, i) => <p key={i}>{renderCopy(para)}</p>)}
            {s.table && <table aria-label={s.title}>
              <thead><tr>{s.table.columns.map(c => <th key={c} scope="col">{c}</th>)}</tr></thead>
              <tbody>{s.table.rows.map(({ cells }) => <tr key={cells[0]}>
                <th scope="row">{cells[0]}</th><td>{cells[1]}</td>
              </tr>)}</tbody>
            </table>}
          </section>)}
          <a className="quiet-link" href="#try">{calculator ? "Back to calculator" : "Back to the setup"} ↑</a>
        </article>
        <aside className="guide-aside" aria-label="On this page">
          <h2>On this page</h2>
          <ul>{content.sections.map(s => <li key={s.id}><a href={"#" + s.id}>{s.title}</a></li>)}</ul>
        </aside>
      </div>
    </main>
    <SiteFooter config={siteConfig} />
  </>;
}

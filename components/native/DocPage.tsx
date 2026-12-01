import { SiteHeader, SiteFooter } from "@/components/site/SiteChrome";
import { siteConfig, type Route } from "@/lib/site-config";
import type { PageContent } from "@/lib/content";
import { PageSections, renderCopy } from "./PageSections";

/**
 * A legal document page: one reading column, the sections in their approved
 * order, and the page's own quiet links under the heading. Legal pages share
 * this one shape by design (they are the same kind of page).
 */
export default function DocPage({ route, content }: { route: Route; content: PageContent }) {
  return (
    <>
      <SiteHeader config={siteConfig} />
      <main id="main">
        <article>
        <section className="section section--head">
          <div className="container reading-wide">
            <h1>{content.h1}</h1>
            {content.heroText ? <p className="lede">{renderCopy(content.heroText)}</p> : null}
            {content.ctas?.length ? (
              <p className="quiet-ctas">
                {content.ctas.map((c) => (
                  <a key={c.label} className="quiet-link" href={c.href}>
                    {c.label}
                  </a>
                ))}
              </p>
            ) : null}
          </div>
        </section>
        <section className="section">
          <div className="container legal-body">
            <PageSections sections={content.sections} faq={content.faq} bare />
            {siteConfig.contactEmail ? (
              <p className="doc-contact">
                Questions about this page:{" "}
                <a href={`mailto:${siteConfig.contactEmail}`}>{siteConfig.contactEmail}</a>
              </p>
            ) : null}
          </div>
        </section>
        </article>
      </main>
      <SiteFooter config={siteConfig} />
    </>
  );
}

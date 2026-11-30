import { SiteHeader, SiteFooter } from "@/components/site/SiteChrome";
import { SharePlayer } from "@/components/native/SharePlayer";
import { Inline, Paragraphs } from "@/components/native/Sections";
import { siteConfig } from "@/lib/site-config";
import type { PageContent } from "@/lib/content";

export default function SharePage({
  content,
}: {
  content?: PageContent;
  route?: unknown;
}) {
  const h1 = content?.h1 ?? "A song made with Voicetosong";
  const lead =
    content?.heroText ??
    "Someone made this song from their own voice on Voicetosong. Press play to listen; nothing here needs an account.";
  const section = content?.sections?.[0];
  const items = section?.items ?? [];
  return (
    <>
      <SiteHeader config={siteConfig} />
      <main id="main">
        <section className="share-stage">
          <div className="shell share-wrap">
            <h1 className="share-h1">{h1}</h1>
            <p className="lead share-lead">
              <Inline text={lead} />
            </p>
            <SharePlayer />
          </div>
        </section>

        <section className="section">
          <div className="shell share-notes">
            {section ? (
              <div className="share-about">
                <h2>{section.title}</h2>
                {section.body ? (
                  <div className="prose">
                    <Paragraphs text={section.body} />
                  </div>
                ) : null}
              </div>
            ) : null}
            {items.length ? (
              <dl className="share-facts-list">
                {items.map((item) => (
                  <div className="share-fact" key={item.title}>
                    <dt>{item.title}</dt>
                    <dd>
                      <Inline text={item.body} />
                    </dd>
                  </div>
                ))}
              </dl>
            ) : null}
          </div>
        </section>
      </main>
      <SiteFooter config={siteConfig} />
    </>
  );
}

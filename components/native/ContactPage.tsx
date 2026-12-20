import { SiteHeader, SiteFooter } from "@/components/site/SiteChrome";
import { siteConfig } from "@/lib/site-config";
import { Paragraphs } from "@/components/native/Sections";
import ContactForm from "@/components/native/ContactForm";
import type { PageContent } from "@/lib/content";
import { renderCopy } from "./PageSections";

export default function ContactPage({ content }: { content: PageContent }) {
  return (
    <>
      <SiteHeader config={siteConfig} />
      <main id="main">
        <section className="page-hero">
          <div className="shell">
            <h1>{content.h1}</h1>
            <a href="#write" className="btn btn--primary">Write to us</a>
            {content.heroText ? <p className="lead">{renderCopy(content.heroText)}</p> : null}
          </div>
        </section>

        <section className="section section--tight">
          <div className="shell contact-grid">
            <div className="contact-body">
              {content.sections.map((s) => (
                <section className="doc-section" id={s.id} key={s.id}>
                  <h2>{s.title}</h2>
                  {s.body ? (
                    <div className="prose">
                      <Paragraphs text={s.body} />
                    </div>
                  ) : null}
                  {s.items && s.items.length ? (
                    <ul className="contact-questions">
                      {s.items.map((item) => (
                        <li key={item.title}>
                          <strong>{item.title}</strong>
                          <Paragraphs text={item.body} />
                        </li>
                      ))}
                    </ul>
                  ) : null}
                </section>
              ))}
            </div>

            <aside className="contact-card" data-clarity-mask="true" id="write" tabIndex={-1}>
              <h2>Write to us</h2>
              <p className="contact-note">
                Tell us how you added your audio, which style you chose and what happened.
                Leave private recordings and listening links out of your first message.
              </p>
              <p className="contact-email">
                Prefer email? Write to{" "}
                <a href={`mailto:${siteConfig.contactEmail}`}>{siteConfig.contactEmail}</a> from the
                address you signed in with.
              </p>
              <ContactForm />
            </aside>
          </div>
        </section>
      </main>
      <SiteFooter config={siteConfig} />
    </>
  );
}

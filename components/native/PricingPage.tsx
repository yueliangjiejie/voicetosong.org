import { Fragment, type ReactNode } from "react";

import { SiteHeader, SiteFooter } from "@/components/site/SiteChrome";
import { siteConfig } from "@/lib/site-config";
import { Paragraphs, DataTable } from "@/components/native/Sections";
import type { PageContent, PageSection } from "@/lib/content";
import { renderCopy } from "./PageSections";

type Plan = {
  id: string;
  name: string;
  features: string[];
  soon?: boolean;
  /** The pricing contract's planned monthly price (backend/tiers.json), shown while the plan is not on sale. */
  plannedPrice?: string;
};

const PLANS: Plan[] = [
  {
    id: "free",
    name: "Free",
    features: ["One song a day, no account", "The complete song, unwatermarked", "One share link per song"],
  },
  {
    id: "creator",
    name: "Creator",
    soon: true,
    plannedPrice: "$9.99",
    features: ["More songs a month", "MP3 download of every song", "Commercial use"],
  },
  {
    id: "studio",
    name: "Studio",
    soon: true,
    plannedPrice: "$24.99",
    features: ["The largest monthly allowance", "Longer voice uploads", "Priority generation queue"],
  },
];

export default function PricingPage({ content }: { content: PageContent }) {
  const faq = content.faq ?? [];

  const renderSection = (section: PageSection): ReactNode => {
    if (section.id === "plans") {
      return (
        <section className="section section--tight" id="plans" key={section.id}>
          <div className="shell">
            <h2>{section.title}</h2>
            {section.body ? <p className="section-lead">{renderCopy(section.body)}</p> : null}
            <div className="tier-grid">
              {PLANS.map((plan) => (
                <article
                  className={plan.id === "free" ? "tier tier--popular" : "tier tier--soon"}
                  id={`plan-${plan.id}`}
                  key={plan.id}
                >
                  {plan.id === "free" ? <p className="tier-badge">Available now</p> : null}
                  <h3 className="tier-name">{plan.name}</h3>
                  <div className="tier-price-block" data-billing="monthly">
                    <p className="tier-price">
                      <span className="tier-figure">{plan.soon ? "Coming soon" : "$0"}</span>
                    </p>
                    <p className="tier-meta">
                      {plan.soon
                        ? `planned at ${plan.plannedPrice} a month; not on sale yet`
                        : "no card, no account"}
                    </p>
                  </div>
                  <ul className="tier-features">
                    {plan.features.map((feature) => (
                      <li key={feature}>{feature}</li>
                    ))}
                  </ul>
                  {plan.soon ? (
                    <a className="tier-cta tier-cta--soon" href={`/api/pay/checkout?plan=${plan.id}`} data-shipsite-checkout data-product={plan.id}>
                      Not on sale yet
                    </a>
                  ) : (
                    <a className="tier-cta tier-cta--free" href="/">
                      Make a free song
                    </a>
                  )}
                </article>
              ))}
            </div>
            <p className="tier-soon-note">
              Nothing is charged today: the planned prices above are not on sale yet, so
              checkout has not opened. The free song plays and shares in the meantime.
            </p>
          </div>
        </section>
      );
    }


    if (section.table) {
      return (
        <section className="section section--tight" id={section.id} key={section.id}>
          <div className="shell">
            <h2>{section.title}</h2>
            {section.body ? <p className="section-lead">{renderCopy(section.body)}</p> : null}
            <DataTable table={section.table} />
          </div>
        </section>
      );
    }

    if (section.id === "faq" && faq.length > 0) {
      return (
        <section className="section section--tight" id={section.id} key={section.id}>
          <div className="shell faq-grid">
            <div>
              <h2>{section.title}</h2>
              {section.body ? <p className="section-lead">{renderCopy(section.body)}</p> : null}
            </div>
            <dl className="faq">
              {faq.map((item) => (
                <div className="faq-item" key={item.question}>
                  <dt>{item.question}</dt>
                  <dd>
                    <Paragraphs text={item.answer} />
                  </dd>
                </div>
              ))}
            </dl>
          </div>
        </section>
      );
    }

    return (
      <section className="section section--tight" id={section.id} key={section.id}>
        <div className="shell">
          <h2>{section.title}</h2>
          {section.body ? <p className="section-lead">{renderCopy(section.body)}</p> : null}
          {section.items && section.items.length > 0 ? (
            <ul className="section-list">
              {section.items.map((item) => (
                <li key={item.title ?? item.body}>
                  {item.title ? <strong>{item.title}</strong> : null}
                  {item.body ? <Paragraphs text={item.body} /> : null}
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      </section>
    );
  };

  return (
    <>
      <a className="skip-link" href="#main">
        Skip to content
      </a>
      <SiteHeader config={siteConfig} />
      <main id="main">
        <section className="page-hero">
          <div className="shell">
            <h1>{content.h1}</h1>
            {content.heroText ? <p className="lead">{renderCopy(content.heroText)}</p> : null}
          </div>
        </section>
        {content.sections.map((section) => (
          <Fragment key={section.id}>{renderSection(section)}</Fragment>
        ))}
      </main>
      <SiteFooter config={siteConfig} />
    </>
  );
}

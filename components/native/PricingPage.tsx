import { Fragment, type ReactNode } from "react";

import { SiteHeader, SiteFooter } from "@/components/site/SiteChrome";
import { siteConfig } from "@/lib/site-config";
import { Paragraphs, DataTable } from "@/components/native/Sections";
import type { PageContent, PageSection } from "@/lib/content";
import { renderCopy } from "./PageSections";
import tiers from "@/backend/tiers.json";
import { RecoveryNotice } from "./RecoveryNotice";

const PLANS = [
  { id: "free", name: "Free", audience: "Listen and share",
    features: [`${tiers.anonymous.limits.songs_per_day} song a day as a guest`, `${tiers.free.limits.songs_per_month} songs a month when signed in`, "Free listening links"] },
  ...([tiers.creator, tiers.studio] as const).map(plan => {
    const annual = plan.id === "creator" ? tiers["creator-annual"] : tiers["studio-annual"];
    return {
      id: plan.id, name: plan.name, audience: plan.id === "creator" ? "Recommended for MP3 downloads" : "For frequent releases",
      price: plan.price_usd, intro: "intro_offer" in plan ? plan.intro_offer.price_usd : null,
      annual, savings: (12 * plan.price_usd - annual.price_usd).toFixed(2),
      features: [`${plan.limits.songs_per_month} songs a month`, `${plan.limits.downloads_per_month} MP3 downloads a month`, "Commercial use", "Free listening links"],
    };
  }),
];

export default function PricingPage({ content }: { content: PageContent }) {
  const faq = content.faq ?? [];

  const renderSection = (section: PageSection): ReactNode => {
    if (section.id === "plans") {
      return (
        <section className="section section--tight" id="plans" key={section.id}>
          <div className="shell">
            <h2 className="sr-only">{section.title}</h2>
            {section.body ? <p className="section-lead">{renderCopy(section.body)}</p> : null}
            <RecoveryNotice />
            <div className="billing-toggle" role="radiogroup" aria-label="Billing period">
              <input type="radio" name="billing" id="billing-monthly" defaultChecked />
              <label htmlFor="billing-monthly">Monthly</label>
              <input type="radio" name="billing" id="billing-annual" />
              <label htmlFor="billing-annual">Yearly</label>
            </div>
            <div className="tier-grid">
              {PLANS.map((plan) => (
                <article
                  className={plan.id === "creator" ? "tier tier--popular" : "tier"}
                  id={`plan-${plan.id}`}
                  key={plan.id}
                >
                  <p className="tier-badge">{plan.audience}</p>
                  <h3 className="tier-name">{plan.name}</h3>
                  {"annual" in plan ? (
                    <>
                      <div className="tier-price-block" data-billing="monthly">
                        <p className="tier-price"><span className="tier-figure">${plan.intro ?? plan.price}</span>
                          <span className="tier-per">{plan.intro ? "first month" : "/ month"}</span></p>
                        <p className="tier-meta">{plan.intro
                          ? `New customers only. Then $${plan.price}/month until canceled.`
                          : "Renews monthly until canceled."}</p>
                      </div>
                      <div className="tier-price-block" data-billing="annual">
                        <p className="tier-price"><span className="tier-figure">${plan.annual.price_usd}</span><span className="tier-per">/ year</span></p>
                        <p className="tier-meta">${plan.annual.per_month_usd}/month equivalent. Save ${plan.savings} vs. 12 months at the regular rate. Renews yearly until canceled.</p>
                      </div>
                    </>
                  ) : (
                    <div className="tier-price-block">
                      <p className="tier-price"><span className="tier-figure">$0</span></p>
                      <p className="tier-meta">No card needed. Song MP3 downloads require Creator or Studio.</p>
                    </div>
                  )}
                  <ul className="tier-features">
                    {plan.features.map((feature) => (
                      <li key={feature}>{feature}</li>
                    ))}
                  </ul>
                  {"annual" in plan && <p className="tier-meta">If you’re signed out, sign in with Google first. Review your order before paying. Choose a payment method on Waffo, then confirm.</p>}
                  {"annual" in plan ? (
                    [plan.id, plan.annual.id].map(id => (
                      <a key={id} className="tier-cta tier-cta--paid" data-billing={id === plan.id ? "monthly" : "annual"}
                         rel="nofollow" href={`/api/pay/checkout?plan=${id}&moment=page&variant=mp3`} data-shipsite-checkout data-shipsite-cta data-shipsite-moment="page"
                         data-shipsite-variant="mp3" data-shipsite-offer={id} data-product={id}>
                        Choose {plan.name} {id === plan.id ? "monthly" : "yearly"}
                      </a>
                    ))
                  ) : (
                    <a className="tier-cta tier-cta--free" href="/#take">Make a free song</a>
                  )}
                </article>
              ))}
            </div>
            <p className="tier-soon-note">
              <a rel="nofollow" href="/api/pay/portal" data-shipsite-billing-portal>Manage or cancel a subscription</a>
              {" · "}<a href="/refund-policy/">Refund policy</a>
            </p>
            <p className="tier-soon-note">Giving a song? <a href="/music-gift/">Preview a Music Gift for free</a>.
              {" "}Pay $9.90 once for an MP3 and a 30-day gift link with a QR code. Sold separately.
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
            {section.id === "comparison" && <p className="comparison-hint">Swipe the table sideways to compare all plans.</p>}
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

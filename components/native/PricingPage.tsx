import { Fragment, type ReactNode } from "react";

import { SiteHeader, SiteFooter } from "@/components/site/SiteChrome";
import { siteConfig } from "@/lib/site-config";
import { Paragraphs, DataTable } from "@/components/native/Sections";
import type { PageContent, PageSection } from "@/lib/content";
import { renderCopy } from "./PageSections";
import { RecoveryNotice } from "./RecoveryNotice";

type Plan = {
  id: string;
  name: string;
  features: string[];
  /** First-period price for new customers (backend/tiers.json intro_offer). */
  introPrice?: string;
  /** The pricing contract's monthly price (backend/tiers.json). */
  price?: string;
  /** The same plan billed yearly (backend/tiers.json), with its own checkout link. */
  annualId?: string;
  annualPrice?: string;
  /** The yearly plan's monthly equivalent (annualPrice / 12), shown as its big figure. */
  annualMonthly?: string;
};

const PLANS: Plan[] = [
  {
    id: "free",
    name: "Free",
    features: ["1 song a day as a guest", "30 songs a month when signed in", "Free listening and sharing", "No MP3 downloads"],
  },
  {
    id: "creator",
    name: "Creator",
    price: "$9.99",
    introPrice: "$3.49",
    annualId: "creator-annual",
    annualPrice: "$96",
    annualMonthly: "$8",
    features: ["60 songs a month", "60 MP3 downloads a month", "Commercial use"],
  },
  {
    id: "studio",
    name: "Studio",
    price: "$24.99",
    annualId: "studio-annual",
    annualPrice: "$240",
    annualMonthly: "$20",
    features: ["120 songs a month", "120 MP3 downloads a month", "Commercial use", "Priority generation queue"],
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
                  className={plan.id === "free" ? "tier tier--popular" : "tier"}
                  id={`plan-${plan.id}`}
                  key={plan.id}
                >
                  {plan.id === "free" ? <p className="tier-badge">Available now</p> : null}
                  <h3 className="tier-name">{plan.name}</h3>
                  <div className="tier-price-block" data-billing="monthly">
                    <p className="tier-price">
                      <span className="tier-figure">{plan.introPrice ?? plan.price ?? "$0"}</span>
                      {plan.introPrice && plan.price ? (
                        <>
                          <s className="tier-was">{plan.price}</s>
                          <span className="tier-figure-unit"> / first month</span>
                        </>
                      ) : plan.price ? (
                        <span className="tier-figure-unit"> / month</span>
                      ) : null}
                    </p>
                    <p className="tier-meta">
                      {plan.id === "creator"
                        ? "then $9.99/mo — the intro price is your first month, once, as a new customer"
                        : plan.price
                          ? <>
                              billed monthly; refunds are described in{" "}
                              <a href="/refund-policy/">the refund policy</a>
                            </>
                          : "no card, no account"}
                    </p>
                  </div>
                  <div className="tier-price-block" data-billing="yearly">
                    <p className="tier-price">
                      <span className="tier-figure">{plan.annualMonthly ?? plan.annualPrice ?? "$0"}</span>
                      {plan.annualPrice ? <span className="tier-figure-unit"> / month</span> : null}
                    </p>
                    <p className="tier-meta">
                      {plan.annualPrice
                        ? `billed ${plan.annualPrice} yearly; save 20% against paying monthly`
                        : "no card, no account"}
                    </p>
                  </div>
                  <ul className="tier-features">
                    {plan.features.map((feature) => (
                      <li key={feature}>{feature}</li>
                    ))}
                  </ul>
                  {plan.price ? (
                    <>
                      <p className="tier-meta">Monthly</p>
                      <a className="tier-cta tier-cta--paid" href={`/api/pay/checkout?plan=${plan.id}`} data-shipsite-checkout data-shipsite-cta data-shipsite-moment="page" data-shipsite-variant="mp3" data-shipsite-offer={plan.id} data-product={plan.id}>
                        {plan.introPrice
                          ? `Get ${plan.name} — ${plan.introPrice} first month, then ${plan.price}/month`
                          : `Get ${plan.name} — ${plan.price}/month`}
                      </a>
                    </>
                  ) : null}
                  {plan.annualId ? (
                    <>
                      <p className="tier-meta">Yearly</p>
                      <a className="tier-cta tier-cta--paid" href={`/api/pay/checkout?plan=${plan.annualId}`} data-shipsite-checkout data-shipsite-cta data-shipsite-moment="page" data-shipsite-variant="mp3" data-shipsite-offer={plan.annualId} data-product={plan.annualId}>
                        {`Get ${plan.name} yearly — ${plan.annualPrice} a year ($${plan.annualId === "creator-annual" ? "8" : "20"} a month)`}
                      </a>
                    </>
                  ) : (
                    <a className="tier-cta tier-cta--free" href="/">
                      Make a free song
                    </a>
                  )}
                </article>
              ))}
            </div>
            <RecoveryNotice />
            <p className="tier-soon-note">
              Subscriptions are managed from this page: the{" "}
              <a href="/api/pay/portal" data-shipsite-billing-portal>
                manage or cancel a subscription
              </a>{" "}
              link opens the plan's billing page, where payment details are changed and a
              subscription is cancelled; it asks you to sign in first if you are not.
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

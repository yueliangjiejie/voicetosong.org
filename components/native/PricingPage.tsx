import { Fragment, type ReactNode } from "react";

import { SiteHeader, SiteFooter } from "@/components/site/SiteChrome";
import { siteConfig } from "@/lib/site-config";
import { Paragraphs, DataTable } from "@/components/native/Sections";
import type { PageContent, PageSection } from "@/lib/content";
import { renderCopy } from "./PageSections";

type Plan = {
  id: string;
  name: string;
  price: number;
  annual: number;
  intro?: number;
  features: string[];
};

const PLANS: Plan[] = [
  {
    id: "free",
    name: "Free",
    price: 0,
    annual: 0,
    features: [
      "One song a day, no account",
      "30 songs a month once you sign in with Google",
      "The complete song, unwatermarked",
      "One share link per song",
    ],
  },
  {
    id: "creator",
    name: "Creator",
    price: 9.99,
    annual: 96,
    intro: 3.49,
    features: [
      "60 songs a month",
      "MP3 download of every song",
      "Commercial use",
      "Takes up to 3 minutes",
    ],
  },
  {
    id: "studio",
    name: "Studio",
    price: 24.99,
    annual: 240,
    features: [
      "120 songs a month",
      "Up to 8-minute voice uploads",
      "Priority generation queue",
      "MP3 download and commercial use",
    ],
  },
];

function money(value: number): string {
  const fixed = value.toFixed(2);
  return `$${fixed.endsWith(".00") ? fixed.slice(0, -3) : fixed}`;
}

function PriceBlock({ plan, billing }: { plan: Plan; billing: "monthly" | "annual" }): ReactNode {
  if (billing === "annual") {
    const yearly = plan.annual > 0;
    const perMonth = yearly ? plan.annual / 12 : 0;
    const save = yearly ? Math.round((1 - plan.annual / (plan.price * 12)) * 100) : 0;
    return (
      <div className="tier-price-block" data-billing="annual">
        <p className="tier-price">
          <span className="tier-figure">{money(perMonth)}</span>
          {yearly ? <span className="tier-per">/mo</span> : null}
        </p>
        <p className="tier-meta">
          {yearly ? `Billed ${money(plan.annual)} yearly · save ${save}%` : "Free forever"}
        </p>
      </div>
    );
  }
  const headline = plan.intro ?? plan.price;
  return (
    <div className="tier-price-block" data-billing="monthly">
      <p className="tier-price">
        <span className="tier-figure">{money(headline)}</span>
        {headline > 0 ? <span className="tier-per">/mo</span> : null}
        {plan.intro ? (
          <s className="tier-was" aria-label={`regular price ${money(plan.price)} a month`}>
            {money(plan.price)}
          </s>
        ) : null}
      </p>
      <p className="tier-meta">
        {plan.intro
          ? `the first month, then ${money(plan.price)}/mo`
          : plan.price > 0
            ? "billed monthly, cancel any time"
            : "no card, no account"}
      </p>
    </div>
  );
}

export default function PricingPage({ content }: { content: PageContent }) {
  const faq = content.faq ?? [];

  const renderSection = (section: PageSection): ReactNode => {
    if (section.id === "plans") {
      return (
        <section className="section section--tight" id="plans" key={section.id}>
          <div className="shell">
            <h2>{section.title}</h2>
            {section.body ? <p className="section-lead">{renderCopy(section.body)}</p> : null}
            <div className="billing-toggle" role="group" aria-label="Billing period">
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
                  {plan.id === "creator" ? <p className="tier-badge">Most popular</p> : null}
                  <h3 className="tier-name">{plan.name}</h3>
                  <PriceBlock plan={plan} billing="monthly" />
                  <PriceBlock plan={plan} billing="annual" />
                  <ul className="tier-features">
                    {plan.features.map((feature) => (
                      <li key={feature}>{feature}</li>
                    ))}
                  </ul>
                  {plan.id === "free" ? (
                    <a className="tier-cta tier-cta--free" href="/">
                      Make a free song
                    </a>
                  ) : (
                    <span className="tier-cta tier-cta--soon" aria-disabled="true">
                      Coming soon
                    </span>
                  )}
                </article>
              ))}
            </div>
            <p className="tier-soon-note">
              Nothing is charged today: the payment account is not connected yet, so checkout stays
              closed for Creator and Studio while their prices stay as listed. The free song plays and
              shares in the meantime, and MP3 downloads come with Creator and Studio.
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

import { SiteHeader, SiteFooter } from "@/components/site/SiteChrome";
import { siteConfig } from "@/lib/site-config";
import { Paragraphs, Inline, DataTable } from "@/components/native/Sections";
import ContactForm from "@/components/native/ContactForm";
import type { PageContent } from "@/lib/content";
import { renderCopy } from "./PageSections";

type Plan = {
  id: string;
  name: string;
  price: number;
  annual: number;
  intro?: number;
  quota: string;
  note?: string;
};

const PLANS: Plan[] = [
  { id: "free", name: "Free", price: 0, annual: 0, quota: "One song a day without signing in · 30 songs a month with Google" },
  { id: "creator", name: "Creator", price: 9.99, annual: 96, intro: 3.49, quota: "60 songs a month · MP3 downloads · commercial use" },
  { id: "studio", name: "Studio", price: 24.99, annual: 240, quota: "120 songs a month · priority generation queue · commercial use" },
];

const STATS: Record<string, string[]> = {
  free: ["One song a day, no account", "30 songs a month after Google sign-in", "Watermarked preview, share link", "Personal listening only"],
  creator: ["60 songs a month", "No watermark", "MP3 download", "Commercial use", "3 share links per song"],
  studio: ["120 songs a month", "Priority generation queue", "No watermark", "MP3 download", "Commercial use"],
};

function money(n: number) {
  return n === 0 ? "$0" : "$" + n.toFixed(2).replace(/\.00$/, "");
}

function TierCard({ plan, billing }: { plan: Plan; billing: "monthly" | "annual" }) {
  const yearly = plan.annual > 0;
  const monthlyEquivalent = yearly ? plan.annual / 12 : plan.price;
  const showIntro = billing === "monthly" && typeof plan.intro === "number" && plan.intro > 0;
  const headline = billing === "monthly" ? (showIntro ? plan.intro! : plan.price) : monthlyEquivalent;
  const save = yearly ? Math.round((1 - plan.annual / (plan.price * 12)) * 100) : 0;
  const popular = plan.id === "creator";
  const features = STATS[plan.id] || [];
  return (
    <article className={"tier" + (popular ? " tier--popular" : "")}>
      {popular ? <p className="tier-flag">Best value</p> : null}
      <h2 className="tier-name">{plan.name}</h2>
      <p className="tier-price">
        <span className="tier-figure">{money(headline)}</span>
        <span className="tier-per">{headline === 0 ? "" : billing === "monthly" ? "/mo" : "/mo"}</span>
      </p>
      {showIntro ? (
        <p className="tier-meta">
          <s>{money(plan.price)}</s> after the first month
        </p>
      ) : null}
      {billing === "annual" && yearly ? (
        <p className="tier-meta">
          billed {money(plan.annual)} yearly · save {save}%
        </p>
      ) : null}
      {billing === "annual" && !yearly ? <p className="tier-meta">free forever</p> : null}
      {billing === "monthly" && !showIntro && plan.price === 0 ? <p className="tier-meta">free forever</p> : null}
      <ul className="tier-list">
        {features.map((f) => (
          <li key={f}>{f}</li>
        ))}
      </ul>
      {plan.id === "free" ? (
        <a className="btn btn--secondary tier-cta" href="/#take">
          Start free
        </a>
      ) : (
        <span className="btn btn--secondary tier-cta tier-cta--soon" aria-disabled="true">
          {plan.name}: coming soon
        </span>
      )}
    </article>
  );
}

export default function PricingPage({ content }: { content: PageContent }) {
  const compare = content.sections.find((s) => s.id === "comparison");
  const faq = content.sections.find((s) => s.id === "faq");
  return (
    <>
      <SiteHeader config={siteConfig} />
      <main id="main">
        <section className="page-hero">
          <div className="shell">
            <h1>{content.h1}</h1>
            {content.heroText ? <p className="lead">{renderCopy(content.heroText)}</p> : null}
          </div>
        </section>

        <section className="section section--tight" id="plans">
          <div className="shell">
            <div className="billing-toggle" role="group" aria-label="Billing period">
              <input type="radio" name="billing" id="billing-monthly" defaultChecked />
              <label htmlFor="billing-monthly">Monthly</label>
              <input type="radio" name="billing" id="billing-annual" />
              <label htmlFor="billing-annual">Yearly · save up to 20%</label>
            </div>
            <div className="tier-grid tier-grid--monthly">
              {PLANS.map((p) => (
                <TierCard key={p.id} plan={p} billing="monthly" />
              ))}
            </div>
            <div className="tier-grid tier-grid--annual">
              {PLANS.map((p) => (
                <TierCard key={p.id} plan={p} billing="annual" />
              ))}
            </div>
            <p className="tier-soon-note">
              Paid plans open soon. Today the free song is the whole product: no
              card, no signup, and the song is yours to download.
            </p>
          </div>
        </section>

        {compare ? (
          <section className="section" id={compare.id}>
            <div className="shell">
              <h2>{compare.title}</h2>
              {compare.body ? (
                <div className="prose">
                  <Paragraphs text={compare.body} />
                </div>
              ) : null}
              {compare.table ? <DataTable table={compare.table} /> : null}
            </div>
          </section>
        ) : null}

        {faq ? (
          <section className="section section--faq" id={faq.id}>
            <div className="shell faq-grid faq-grid--stacked" style={{ display: "grid", gridTemplateColumns: "minmax(0,1fr)", gap: "24px" }}>
              <div>
                <h2>{faq.title}</h2>
                <dl className="faq-list">
                  {(faq.items || []).map((item) => (
                    <div className="faq-item" key={item.title}>
                      <dt>{item.title}</dt>
                      <dd>
                        <Paragraphs text={item.body} />
                      </dd>
                    </div>
                  ))}
                </dl>
              </div>
              <aside className="aside-note">
                <p>
                  Every plan can be cancelled at any time from the account you signed in with. Refunds and
                  cancellation are explained in the{" "}
                  <a href="/refund-policy/">refund policy</a> and the <a href="/terms/">terms of service</a>.
                </p>
                <p>
                  A song costs the same whatever plan it was made on: the plan changes how many you can make
                  and whether the file carries a watermark.
                </p>
              </aside>
            </div>
          </section>
        ) : null}
      </main>
      <SiteFooter config={siteConfig} />
    </>
  );
}

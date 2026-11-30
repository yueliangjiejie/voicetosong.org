"use client";

import { useState } from "react";
import Link from "next/link";
import { uiStringsFor } from "@/lib/ui-strings";
import type { UiStrings } from "@/lib/ui-strings";
import { renderCopy } from "./PageSections";

/** One plan line from content/pricing.json's plans section. The frozen items
 *  carry only {title, body}; the price figures sit at the head of each body,
 *  so the card parses them out of the copy instead of carrying numbers of its
 *  own — the page can then never show a price the contract does not state. */
export type PlanItem = {
  title: string;
  body: string;
};

type Props = { items: PlanItem[] };

type PlanKind = "free" | "intro" | "monthly" | "yearly";

type ParsedPlan = {
  item: PlanItem;
  name: string;
  flag?: string;
  kind: PlanKind;
  freePrice?: string;
  introPrice?: string;
  price?: string;
  monthlyPrice?: string;
  billedYearly?: string;
};

const NUM = "\\d+(?:\\.\\d+)?";
const RE_INTRO = new RegExp("^\\$(" + NUM + ") for your first month, then \\$(" + NUM + ") a month", "i");
const RE_YEARLY = new RegExp("^\\$(" + NUM + ") a month, billed \\$(" + NUM + ") yearly", "i");
const RE_MONTHLY = new RegExp("^\\$(" + NUM + ") a month\\b", "i");
const RE_FREE = new RegExp("^\\$(" + NUM + ")\\b");
const RE_FLAG = /\s+[—–-]\s+(most popular)\s*$/i;
const RE_TWIN = /\s+yearly$/i;

function parsePlan(item: PlanItem): ParsedPlan {
  const body = item.body.trim();
  // "Creator — most popular": the flag rides inside the frozen title, so the
  // dash becomes the badge boundary and both words stay on the card.
  const flagMatch = RE_FLAG.exec(item.title);
  const name = flagMatch ? item.title.slice(0, flagMatch.index).trim() : item.title;
  const flag = flagMatch ? flagMatch[1] : undefined;
  const intro = RE_INTRO.exec(body);
  if (intro) {
    return { item, name, flag, kind: "intro", introPrice: intro[1], price: intro[2] };
  }
  const yearly = RE_YEARLY.exec(body);
  if (yearly) {
    return { item, name, flag, kind: "yearly", monthlyPrice: yearly[1], billedYearly: yearly[2] };
  }
  const monthly = RE_MONTHLY.exec(body);
  if (monthly) {
    return { item, name, flag, kind: "monthly", price: monthly[1] };
  }
  const free = RE_FREE.exec(body);
  return { item, name, flag, kind: "free", freePrice: free ? free[1] : undefined };
}

function pairKey(plan: ParsedPlan): string {
  return plan.name.replace(RE_TWIN, "").trim().toLowerCase();
}

function Card({
  plan,
  yearlyLine,
  strings,
  featured,
}: {
  plan: ParsedPlan;
  yearlyLine?: string;
  strings: UiStrings;
  featured: boolean;
}) {
  const base = plan.name.replace(RE_TWIN, "").trim();
  const tier = base.toLowerCase();
  return (
    <div className={featured ? "plan-card plan-card--featured" : "plan-card"}>
      <div className="plan-head">
        <h3 className="plan-name">{plan.name}</h3>
        {plan.flag ? <span className="plan-flag">{plan.flag}</span> : null}
      </div>
      {/* Price and billing period render as one text run, so every card names
          its price exactly the way the pricing contract sells it. */}
      <p className="plan-price">
        {plan.kind === "free" ? (
          <strong>{plan.freePrice ? "$" + plan.freePrice : strings.planFree}</strong>
        ) : plan.kind === "intro" ? (
          <>
            <strong>{"$" + (plan.introPrice ?? "") + strings.planPerMo}</strong>
            <del>{"$" + (plan.price ?? "") + strings.planPerMo}</del>
          </>
        ) : plan.kind === "yearly" ? (
          <strong>{"$" + (plan.billedYearly ?? "") + strings.planPerYear}</strong>
        ) : (
          <strong>{"$" + (plan.price ?? "") + strings.planPerMo}</strong>
        )}
      </p>
      {plan.kind === "yearly" && plan.monthlyPrice ? (
        <p className="plan-billed">{"$" + plan.monthlyPrice + strings.planPerMo}</p>
      ) : null}
      {plan.kind === "intro" ? (
        <p className="plan-then">{strings.planThen(plan.price ?? "")}</p>
      ) : null}
      {/* The yearly price beside its monthly plan, so both billing figures of
          a plan read from one card (the contract's billing pairs). */}
      {yearlyLine ? <p className="plan-billed">{yearlyLine}</p> : null}
      <p className="plan-desc">{renderCopy(plan.item.body)}</p>
      {plan.kind === "free" ? (
        <Link className="btn btn--secondary plan-cta" href="/#tool">
          {strings.planStartFree}
        </Link>
      ) : (
        <a
          className="btn btn--secondary plan-cta"
          href={`/api/pay/checkout?plan=${encodeURIComponent(tier)}`}
          data-shipsite-checkout
          data-product={tier}
        >
          {`Get ${base}`}
        </a>
      )}
    </div>
  );
}

/**
 * The plan cards behind the billing toggle. Every plan the pricing contract
 * sells renders by its exact name, price and billing period — the monthly
 * view with each plan's yearly price beside it, the yearly view with the
 * billed-yearly totals. Paid cards carry real checkout links
 * (data-shipsite-checkout), so the page sells what the contract sells even
 * before any script runs.
 */
export default function PricingPlans({ items }: Props) {
  const [yearly, setYearly] = useState(false);
  const strings = uiStringsFor("en");
  const plans = items.map(parsePlan);
  const monthlyView = plans.filter((plan) => plan.kind !== "yearly");
  const yearlyView = plans.filter((plan) => plan.kind === "free" || plan.kind === "yearly");
  const yearlyTwin = (plan: ParsedPlan): ParsedPlan | undefined =>
    plan.kind === "yearly"
      ? undefined
      : yearlyView.find((p) => p.kind === "yearly" && pairKey(p) === pairKey(plan));

  return (
    <>
      <div className="billing-toggle" role="group" aria-label={strings.billingLegend}>
        <button type="button" aria-pressed={!yearly} onClick={() => setYearly(false)}>
          {strings.billingMonthly}
        </button>
        <button type="button" aria-pressed={yearly} onClick={() => setYearly(true)}>
          {strings.billingYearly}
        </button>
      </div>
      {/* Inline display:none beside the hidden attribute: an author .plan-grid
          display rule would otherwise beat the UA's [hidden] rule and stack
          both billing views on the page at once. */}
      <div className="plan-grid" hidden={yearly} style={yearly ? { display: "none" } : undefined}>
        {monthlyView.map((plan) => {
          const twin = yearlyTwin(plan);
          return (
            <Card
              key={plan.name}
              plan={plan}
              strings={strings}
              featured={pairKey(plan) === "creator"}
              yearlyLine={
                twin?.billedYearly ? "$" + twin.billedYearly + strings.planPerYear : undefined
              }
            />
          );
        })}
      </div>
      <div className="plan-grid" hidden={!yearly} style={yearly ? undefined : { display: "none" }}>
        {yearlyView.map((plan) => (
          <Card key={plan.name} plan={plan} strings={strings} featured={pairKey(plan) === "creator"} />
        ))}
      </div>
    </>
  );
}

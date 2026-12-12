"use client";
import { useEffect, useRef } from "react";
import { reportEvent } from "@/lib/events";
import siteConfig from "@/lib/site-config.json";
import tiers from "@/backend/tiers.json";

// The upgrade prompt of the voice-to-song tool. Every number is read from the
// contract (backend/tiers.json): Free (signed in) 30 songs a month and 0
// downloads, Creator 60 a month and 60 downloads; the plan without an account
// is 1 song a day. It records paywall_shown itself, through the same channel as
// the tool's task events, once each time it is shown, with its reason and the
// page path.
type Tier = { name?: string; price_usd?: number; intro_offer?: { price_usd?: number }; limits?: Record<string, number> };
const contract = tiers as unknown as Record<string, Tier>;
const lim = (id: string, key: string, fallback: number) => contract[id]?.limits?.[key] ?? fallback;

const FREE_SONGS = lim("free", "songs_per_month", 30);
const CREATOR_SONGS = lim("creator", "songs_per_month", 60);
const CREATOR_DOWNLOADS = lim("creator", "downloads_per_month", 60);
const CREATOR_INTRO = contract.creator?.intro_offer?.price_usd ?? 3.49;
const CREATOR_PRICE = contract.creator?.price_usd ?? 9.99;
// Every paid control leads with the entry offer, in the contract's numbers
// (owner request: 每个付费按钮先给入门价).
const creatorCta = `Get Creator — $${CREATOR_INTRO.toFixed(2)} first month, then $${CREATOR_PRICE.toFixed(2)}/month`;

export function UpgradePrompt({ reason, onClose }: { reason: string; onClose?: () => void }) {
  const salesOpen = siteConfig.publicSalesAllowed === true;
  const shownFor = useRef<string>("");

  useEffect(() => {
    if (shownFor.current === reason) return;
    shownFor.current = reason;
    reportEvent("paywall_shown", { where: "tool", reason, page: window.location.pathname });
  }, [reason]);

  const facts = `Free plan: ${FREE_SONGS} songs a month, 0 downloads. Creator: ${CREATOR_SONGS} a month, ${CREATOR_DOWNLOADS} downloads.`;
  const why =
    reason === "result_step"
      ? "This run stopped before a song came out. The retry is free. A plan changes how many songs and downloads you get, not whether the studio is up."
      : reason === "free_limit_downloads"
        ? `MP3 downloads are not in the free plan (0 a month). Creator includes ${CREATOR_DOWNLOADS} downloads a month.`
        : reason === "free_limit_usage"
          ? `The free plan's songs for this period are used up. Creator gives ${CREATOR_SONGS} a month.`
          : reason === "free_limit_units"
            ? `The free plan's allowance for this period is used up. Creator gives ${CREATOR_SONGS} songs a month.`
            : "A plan gives more songs and downloads.";

  return (
    <div className="tool-message tool-message--paywall" role="region" aria-label="Upgrade" data-upgrade-reason={reason}>
      <p className="tool-message__title">{facts}</p>
      <p className="tool-message__body">{why}</p>
      <div className="tool-message__actions">
        {salesOpen ? (
          <>
            <a className="btn btn--primary" href="/api/pay/checkout?plan=creator" data-shipsite-checkout data-product="creator">
              {creatorCta}
            </a>
            <a className="btn btn--secondary" href="/pricing/">
              See plans on the pricing page
            </a>
          </>
        ) : (
          <>
            <span className="tool-message__body">Paid plans are coming soon: buying is not open yet.</span>
            <a className="btn btn--secondary" href="/pricing/">
              See plans on the pricing page
            </a>
          </>
        )}
        {onClose ? (
          <button type="button" className="link-quiet" onClick={onClose}>
            Not now
          </button>
        ) : null}
      </div>
    </div>
  );
}

// One strong card with the entry offer, right after the result — the moment the
// visitor has just felt the value (owner request). It records paywall_shown
// once per show with where "result" and reason "after_result".
export function ResultOffer({ paidPlan }: { paidPlan?: string | null }) {
  const salesOpen = siteConfig.publicSalesAllowed === true;
  const shown = useRef(false);
  useEffect(() => {
    if (shown.current || !salesOpen || paidPlan === "creator" || paidPlan === "studio") return;
    shown.current = true;
    reportEvent("paywall_shown", { where: "result", reason: "after_result", page: window.location.pathname });
  }, [salesOpen, paidPlan]);
  if (!salesOpen || paidPlan === "creator" || paidPlan === "studio") return null;
  return (
    <div className="tool-message tool-message--offer" role="region" aria-label="Creator plan" data-upgrade-reason="after_result">
      <p className="tool-message__title">
        Free plan: {FREE_SONGS} songs a month, 0 downloads. Creator: {CREATOR_SONGS} songs and {CREATOR_DOWNLOADS} downloads a month.
      </p>
      <div className="tool-message__actions">
        <a className="btn btn--primary" href="/api/pay/checkout?plan=creator" data-shipsite-checkout data-product="creator">
          {creatorCta}
        </a>
        <a className="link-quiet" href="/pricing/">
          See plans on the pricing page
        </a>
      </div>
    </div>
  );
}

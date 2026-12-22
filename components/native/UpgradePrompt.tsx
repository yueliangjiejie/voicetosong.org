"use client";
import { useEffect, useRef, useState } from "react";
import { mayReport } from "@/lib/shipsite-events";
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

function useOfferView(reason: string, enabled: boolean) {
  const card = useRef<HTMLDivElement>(null);
  const recorded = useRef("");
  useEffect(() => {
    const el = card.current;
    if (!enabled || !el || recorded.current === reason || !("IntersectionObserver" in window)) return;
    let timer: number | undefined;
    let visible = false;
    const update = () => {
      window.clearTimeout(timer);
      if (!visible || document.hidden || recorded.current === reason) return;
      timer = window.setTimeout(() => {
        if (document.hidden || !visible || recorded.current === reason || !mayReport()) return;
        recorded.current = reason;
        const moment = reason === "after_result" ? "result" : reason === "free_limit_downloads" ? "export" : "limit";
        reportEvent("paywall_shown", {
          reason, moment, where: moment === "result" ? "result" : "tool", page: location.pathname,
          plan_id: "creator", offer_id: "creator", variant: "mp3",
        });
      }, 1000);
    };
    const observer = new IntersectionObserver(([entry]) => {
      visible = entry.intersectionRatio >= 0.5;
      update();
    }, { threshold: [0, 0.5] });
    observer.observe(el);
    document.addEventListener("visibilitychange", update);
    return () => {
      observer.disconnect();
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", update);
    };
  }, [reason, enabled]);
  return card;
}

export function UpgradePrompt({ reason, onClose }: { reason: string; onClose?: () => void }) {
  const salesOpen = siteConfig.publicSalesAllowed === true;
  const card = useOfferView(reason, salesOpen);
  const moment = reason === "free_limit_downloads" ? "export" : "limit";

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
    <div ref={card} className="tool-message tool-message--paywall" role="region" aria-label="Upgrade" data-upgrade-reason={reason}>
      <p className="tool-message__title">{facts}</p>
      <p className="tool-message__body">{why}</p>
      <div className="tool-message__actions">
        {salesOpen ? (
          <>
            <a className="btn btn--primary" rel="nofollow" href={`/api/pay/checkout?plan=creator&moment=${moment}`} data-shipsite-cta data-shipsite-offer="creator" data-shipsite-moment={moment} data-shipsite-variant="mp3" data-shipsite-checkout data-product="creator">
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

export function ResultOffer({ jobId, paidPlan, signedIn, keepSong, downloadRequested }: { jobId: string; downloadRequested: boolean; keepSong: () => void; paidPlan?: string | null; signedIn: boolean }) {
  const enabled = siteConfig.publicSalesAllowed === true && !paidPlan;
  const card = useOfferView("after_result", enabled);
  const [opening, setOpening] = useState(false);
  useEffect(() => {
    if (!opening) return;
    // Back from checkout can restore this page directly from the browser cache.
    const reset = () => setOpening(false);
    window.addEventListener("pageshow", reset);
    const timer = window.setTimeout(reset, 15_000);
    return () => {
      window.removeEventListener("pageshow", reset);
      window.clearTimeout(timer);
    };
  }, [opening]);
  if (!enabled) return null;
  const moment = downloadRequested ? "export" : "result";
  return (
    <div ref={card} tabIndex={-1} className="tool-message tool-message--offer" role="region" aria-label="Creator plan" data-upgrade-reason="after_result">
      <h4 aria-live="polite" className="tool-message__title">
        {downloadRequested ? "Get this song as an MP3" : "Keep a copy of your song"}
      </h4>
      <p className="tool-message__body">
        Creator includes {CREATOR_DOWNLOADS} MP3 downloads and {CREATOR_SONGS} songs a month, plus commercial use. Listening and sharing stay free.
      </p>
      <p className="tool-note"><strong>${CREATOR_INTRO.toFixed(2)} first month</strong> for new customers. Then ${CREATOR_PRICE.toFixed(2)}/month until canceled.</p>
      {!signedIn && <p className="tool-note">Sign in with Google to review your order before paying.</p>}
      <p className="tool-note">Choose a payment method on Waffo and confirm. After paying, click Done to return to this song.</p>
      <div className="tool-message__actions">
        <a className="btn btn--primary" aria-busy={opening || undefined} aria-disabled={opening || undefined}
           onClick={event => {
             if (opening) { event.preventDefault(); return; }
             keepSong();
             if (!(event.metaKey || event.ctrlKey || event.shiftKey || event.altKey)) setOpening(true);
           }} rel="nofollow" href={`/api/pay/checkout?plan=creator&moment=${moment}&variant=mp3&song=${encodeURIComponent(jobId)}`} data-shipsite-checkout data-product="creator"
           data-shipsite-cta data-shipsite-moment={moment} data-shipsite-offer="creator" data-shipsite-variant="mp3">
          {opening
            ? signedIn ? "Opening checkout…" : "Opening Google sign-in…"
            : signedIn ? "Continue to checkout" : "Sign in with Google"}
        </a>
        <a className="link-quiet" onClick={keepSong} href="/pricing/?from=song#plans">Compare plans</a>
      </div>
    </div>
  );
}

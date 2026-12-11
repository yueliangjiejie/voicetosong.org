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
type Tier = { name?: string; limits?: Record<string, number> };
const contract = tiers as unknown as Record<string, Tier>;
const lim = (id: string, key: string, fallback: number) => contract[id]?.limits?.[key] ?? fallback;

const FREE_SONGS = lim("free", "songs_per_month", 30);
const CREATOR_SONGS = lim("creator", "songs_per_month", 60);
const CREATOR_DOWNLOADS = lim("creator", "downloads_per_month", 60);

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
          <a className="btn btn--secondary" href="/pricing/">
            See plans on the pricing page
          </a>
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

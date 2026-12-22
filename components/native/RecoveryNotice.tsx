"use client";

import { useEffect, useState } from "react";

/**
 * Conversion recovery (checkout step 8): a returning visitor who once clicked
 * buy but did not pay sees, once, a quiet reminder of exactly the plan he
 * left — its real stored price and a checkout link for that same plan. The
 * backend (/api/pay/recover) owns showing it once per abandonment and
 * suppressing it after the checkout completes; this component only renders
 * what the backend answers, and never shows a countdown or a price the
 * backend did not send.
 */
type Recover = {
  plan: string;
  tier_id: string;
  tier_name: string;
  has_song: boolean;
  message: string;
  checkout_url: string;
};

export function RecoveryNotice() {
  const [back, setBack] = useState(false);
  const [returned, setReturned] = useState(false);
  useEffect(() => {
    const plans = document.getElementById("plans") ?? document.getElementById("take");
    if (!plans) return;
    let opening: HTMLAnchorElement | null = null;
    let timer: number;
    const reset = () => {
      window.clearTimeout(timer);
      opening?.removeAttribute("aria-busy");
      opening = null;
    };
    const guard = (event: MouseEvent) => {
      if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const link = (event.target as Element).closest<HTMLAnchorElement>("#plans a[data-shipsite-checkout], .recovery-note a[data-shipsite-checkout]");
      if (!link) return;
      if (opening) { event.preventDefault(); return; }
      opening = link;
      link.setAttribute("aria-busy", "true");
      timer = window.setTimeout(reset, 15000);
    };
    plans.addEventListener("click", guard);
    window.addEventListener("pageshow", reset);
    return () => {
      reset();
      plans.removeEventListener("click", guard);
      window.removeEventListener("pageshow", reset);
    };
  }, []);
  useEffect(() => {
    try {
      const song = JSON.parse(sessionStorage.getItem("vts.checkout.song") || "null");
      if (!location.pathname.startsWith("/pricing") || !/^[a-f0-9]{24}$/.test(song?.id) || !(Date.now() - song.at < 3600000)) return;
      setBack(true);
      if (new URLSearchParams(location.search).get("from") !== "song") return;
      document.querySelectorAll<HTMLAnchorElement>("#plans a[data-shipsite-checkout]").forEach(link => {
        const url = new URL(link.href);
        url.searchParams.set("song", song.id);
        link.href = url.toString();
      });
    } catch { /* private mode */ }
  }, []);
  const [recover, setRecover] = useState<Recover | null>(null);

  useEffect(() => {
    let cancelled = false;
    const check = async (event?: PageTransitionEvent) => {
      if (event && !event.persisted) return;
      if (event) setRecover(null);
      if (location.hash.startsWith("#mp3=")) return;
      // Returning from the cashier is not proof of payment. Never prompt a second purchase here.
      const params = new URLSearchParams(location.search);
      if (location.pathname.startsWith("/pricing") && params.get("welcome") === "1") {
        setReturned(true);
        return;
      }
      // Don't compete with the song the buyer has just chosen to compare plans for.
      if (!event && params.get("from") === "song") return;
      try {
        const res = await fetch("/api/pay/recover", { cache: "no-store" });
        if (!res.ok) return;
        const data = (await res.json()) as { recover?: Recover | null };
        if (!cancelled) setRecover(data.recover ?? null);
      } catch {
        // A failed recovery check never blocks the pricing page.
      }
    };
    void check();
    window.addEventListener("pageshow", check);
    return () => {
      cancelled = true;
      window.removeEventListener("pageshow", check);
    };
  }, []);

  if (returned) return (
    <aside className="recovery-note" role="status">
      <p>Back from Waffo? Payment confirmation can take a moment. <a href="/api/pay/portal" rel="nofollow">Check billing</a> before trying again.</p>
      <a href="/#take">Back to the song maker</a>
    </aside>
  );
  if (!recover) return back ? <a className="btn btn--secondary" href="/#take">Back to my song</a> : null;
  return (
    <aside className="recovery-note" data-recovery-plan={recover.tier_id} aria-label="Previous checkout">
      <p><strong>Ready to finish checkout?</strong></p>
      <p>{recover.message}</p>
      <p>Choose a payment method on Waffo and confirm your payment.{recover.has_song && " Then click Done to return to the original song."}</p>
      <a className="btn btn--primary" rel="nofollow" href={recover.checkout_url} data-shipsite-cta data-shipsite-moment="return" data-shipsite-offer={recover.tier_id} data-shipsite-variant="mp3" data-shipsite-checkout data-product={recover.tier_id}>
        Resume checkout
      </a>
      <p>No payment option works? <a href="/contact/#write">Get help</a>.</p>
      <p>Already paid? <a rel="nofollow" href="/api/pay/portal">Check billing</a> before trying again.</p>
    </aside>
  );
}

export default RecoveryNotice;

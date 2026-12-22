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
  message: string;
  checkout_url: string;
};

export function RecoveryNotice() {
  const [back, setBack] = useState(false);
  useEffect(() => {
    const plans = document.getElementById("plans");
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
      const link = (event.target as Element).closest<HTMLAnchorElement>("a[data-shipsite-checkout]");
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
    (async () => {
      try {
        if (location.hash.startsWith("#mp3=") || sessionStorage.getItem("vts.checkout.song")) return;
        if (sessionStorage.getItem("vts-recovery-seen") === "1") return;
        const res = await fetch("/api/pay/recover", { headers: { Accept: "application/json" } });
        if (!res.ok) return;
        const data = (await res.json()) as { recover?: Recover | null };
        if (cancelled || !data?.recover) return;
        sessionStorage.setItem("vts-recovery-seen", "1");
        setRecover(data.recover);
      } catch {
        // A failed recovery check never blocks the pricing page.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  if (back) return <a className="btn btn--secondary" href="/#take">Back to my song</a>;
  if (!recover) return null;
  return (
    <aside className="recovery-note" data-recovery-plan={recover.tier_id}>
      <p>{recover.message}</p>
      <a href={recover.checkout_url} data-shipsite-cta data-shipsite-moment="return" data-shipsite-offer={recover.tier_id} data-shipsite-variant="mp3" data-shipsite-checkout data-product={recover.tier_id}>
        Resume checkout
      </a>
    </aside>
  );
}

export default RecoveryNotice;

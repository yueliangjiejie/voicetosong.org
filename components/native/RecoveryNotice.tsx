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
  const [recover, setRecover] = useState<Recover | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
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

  if (!recover) return null;
  return (
    <aside className="recovery-note" data-recovery-plan={recover.tier_id}>
      <p>{recover.message}</p>
      <a href={recover.checkout_url} data-shipsite-checkout data-product={recover.tier_id}>
        Resume checkout
      </a>
    </aside>
  );
}

export default RecoveryNotice;

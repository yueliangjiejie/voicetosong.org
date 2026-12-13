"use client";
// The site's own cta_click reporter (POST /api/_site/events). Every buy press on
// the site is marked data-shipsite-cta / data-shipsite-checkout (pricing cards,
// upgrade prompts, the recovery notice), and the measurement kit's funnel marks
// the same controls — but the kit's delivery is subject to the visitor's
// Do-Not-Track choice, while the site's own key events (task_start, upload,
// song_first_play, …) reach the site's Worker regardless. This installs one
// capture listener so a buy press is always in the site's own record, and
// stands down for a press the kit already recorded, so it never counts twice.
import { useEffect } from "react";
import { reportEvent } from "@/lib/events";

function install(): void {
  const w = window as unknown as { __shipsiteCtaWatch?: boolean };
  if (w.__shipsiteCtaWatch) return;
  w.__shipsiteCtaWatch = true;
  const pressed = new WeakMap<Element, number>();
  document.addEventListener(
    "click",
    (event) => {
      const target = event.target as Element | null;
      const control = target?.closest?.("[data-shipsite-cta], [data-shipsite-checkout]");
      if (!control) return;
      const at = Date.now();
      pressed.set(control, at);
      const moment = control.getAttribute("data-shipsite-moment") || (/^\/(?:pricing|plans)\/?$/.test(window.location.pathname) ? "page" : "");
      const plan = control.getAttribute("data-shipsite-plan") || control.getAttribute("data-plan") || "";
      const offer = control.getAttribute("data-shipsite-offer") || plan;
      // The kit's funnel runs on the same click and pushes its own cta_click
      // (kit: true) into the in-page record even when it will not deliver it.
      // Wait one tick: if it recorded the press, the site stays out; if it did
      // not (a DNT browser, an install-time failure), the site reports it.
      window.setTimeout(() => {
        const kitDid = ((window as unknown as { __shipsiteEvents?: Array<{ name: string; at: string; kit?: boolean }> }).__shipsiteEvents ?? []).some(
          (entry) => entry.name === "cta_click" && entry.kit === true && Math.abs(Date.parse(entry.at) - at) <= 1200,
        );
        if (kitDid || pressed.get(control) !== at) return;
        reportEvent("cta_click", {
          ...(moment ? { moment } : {}),
          ...(plan ? { plan_id: plan } : {}),
          ...(offer ? { offer_id: offer } : {}),
        });
      }, 120);
    },
    true,
  );
}

export default function SiteCtaEvents(): null {
  useEffect(() => {
    install();
  }, []);
  return null;
}

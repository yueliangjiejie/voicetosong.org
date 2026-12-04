"use client";

import { useEffect } from "react";

// Only the owner's analytics block is read: the rest of the site config stays
// on the server (PageRenderer deliberately prunes what it sends to a page).
import siteConfig from "@/lib/site-config.json";

type AnalyticsTags = {
  ga4?: string;
  clarity?: string;
  cloudflare?: string;
  plausible?: { src?: string; domain?: string } | null;
};

type GtagWindow = Window & {
  dataLayer?: unknown[];
  gtag?: (...args: unknown[]) => void;
  clarity?: ((...args: unknown[]) => void) & { q?: unknown[] };
};

function scriptFor(head: Element, src: string): HTMLScriptElement | null {
  return Array.from(head.ownerDocument.querySelectorAll<HTMLScriptElement>("script[src]")).find((script) => script.src === src) ?? null;
}

/**
 * The owner's measurement tags, loaded on the production build only and never
 * on a preview. Shipsite keeps `analyticsTags` in lib/site-config.json current
 * from the owner's settings, so an id change needs no code here.
 */
export function SiteAnalytics() {
  useEffect(() => {
    if (process.env.NEXT_PUBLIC_BUILD_ENV !== "production") return;
    if (typeof document === "undefined") return;
    const tags = siteConfig.analyticsTags as AnalyticsTags | undefined;
    if (!tags) return;
    const head = document.head;
    const w = window as GtagWindow;

    const append = (src: string, prepare?: (el: HTMLScriptElement) => void) => {
      if (!src || scriptFor(head, src)) return;
      const el = document.createElement("script");
      el.src = src;
      el.async = true;
      el.setAttribute("data-shipsite-analytics", src);
      prepare?.(el);
      head.appendChild(el);
    };

    if (tags.ga4) {
      w.dataLayer = w.dataLayer || [];
      w.gtag = function () {
        // eslint-disable-next-line prefer-rest-params
        w.dataLayer!.push(arguments);
      };
      w.gtag("js", new Date());
      w.gtag("config", tags.ga4);
      append(`https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(tags.ga4)}`);
    }

    if (tags.clarity) {
      w.clarity =
        w.clarity ||
        function () {
          // eslint-disable-next-line prefer-rest-params
          (w.clarity!.q = w.clarity!.q || []).push(arguments);
        };
      append(`https://www.clarity.ms/tag/${encodeURIComponent(tags.clarity)}`);
    }

    if (tags.cloudflare) {
      append("https://static.cloudflareinsights.com/beacon.min.js", (el) => {
        el.setAttribute("data-cf-beacon", JSON.stringify({ token: tags.cloudflare }));
      });
    }

    const plausible = tags.plausible;
    if (plausible?.src && plausible.domain) {
      append(plausible.src, (el) => {
        el.async = false;
        el.defer = true;
        el.setAttribute("data-domain", plausible.domain!);
      });
    }
  }, []);

  return null;
}

export default SiteAnalytics;

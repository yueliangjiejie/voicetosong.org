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
    if (typeof document === "undefined" || location.pathname.startsWith("/music-gift")) return;
    const tags = siteConfig.analyticsTags as AnalyticsTags | undefined;
    if (!tags) return;
    const head = document.head;
    const w = window as GtagWindow;

    const scripts: HTMLScriptElement[] = [];
    const append = (src: string, prepare?: (el: HTMLScriptElement) => void) => {
      if (!src || scriptFor(head, src)) return;
      const el = document.createElement("script");
      el.src = src;
      el.async = true;
      el.setAttribute("data-shipsite-analytics", src);
      prepare?.(el);
      scripts.push(el);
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

    // Automated browsers are nobody's visit: their recordings carry the tag
    // the owner's dashboard filters on (every event also reports probe: 1).
    if (w.clarity && typeof navigator !== "undefined" && navigator.webdriver) {
      w.clarity("set", "test_traffic", "1");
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

    // The GA and Clarity queues above accept early events while the tool mounts.
    const load = () => {
      for (const script of scripts) if (!scriptFor(head, script.src)) head.appendChild(script);
    };
    if (typeof window.requestIdleCallback === "function") {
      const idle = window.requestIdleCallback(load, { timeout: 1200 });
      return () => window.cancelIdleCallback(idle);
    }
    const timer = window.setTimeout(load, 200);
    return () => window.clearTimeout(timer);
  }, []);

  return null;
}

export default SiteAnalytics;

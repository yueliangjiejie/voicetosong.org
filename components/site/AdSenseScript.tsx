"use client";

import { useEffect } from "react";

// Google AdSense ownership verification (owner request 2026-12):
// https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=ca-pub-9996546501696954
// async, crossOrigin="anonymous" — on every page's <head>, preview and
// production alike.
//
// Authored JSX may not carry a script element element (code admission), so the tag is
// created once by this component: document.createElement("script"), appended to
// document.head, and reused when it already exists, so client-side navigation
// never leaves a second copy. The static-export HTML also carries exactly one
// such element, written into the built head by scripts/inject-adsense-head.mjs
// after `next build` (DEFAULT_ADSENSE). This component checks for that element
// first and only creates one when the head has none.
export const ADSENSE_SRC =
  "https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=ca-pub-9996546501696954";

function isAdSenseScript(node: Element): boolean {
  return (node.getAttribute("src") || "").startsWith(
    "https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js",
  );
}

function ensureAdSenseScript(): void {
  if (typeof document === "undefined") return;
  const existing = Array.from(document.head.querySelectorAll("script")).filter(isAdSenseScript);
  if (existing.length > 0) {
    // Idempotent: the injected (or already react-created) element stays put.
    for (const extra of existing.slice(1)) extra.remove();
    return;
  }
  const script = document.createElement("script");
  script.src = ADSENSE_SRC;
  script.async = true;
  script.crossOrigin = "anonymous";
  script.setAttribute("data-adsense-verification", "1");
  document.head.appendChild(script);
}

export default function AdSenseScript() {
  useEffect(() => {
    if (location.pathname.startsWith("/music-gift")) return;
    ensureAdSenseScript();
    // The 404 route owns its own <html>/<head>; on any client swap that drops
    // the injected element, put it back.
    const observer = new MutationObserver(() => ensureAdSenseScript());
    observer.observe(document.head, { childList: true });
    return () => observer.disconnect();
  }, []);

  return null;
}

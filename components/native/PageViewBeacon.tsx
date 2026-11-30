"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";

/**
 * One page-view event per URL, fired when a page first mounts. The site's own
 * Worker keeps it in D1 (POST /api/_site/events); an event that cannot be sent
 * is dropped quietly, never shown to the visitor.
 */
export function PageViewBeacon() {
  const pathname = usePathname();
  useEffect(() => {
    if (!pathname) return;
    const body = JSON.stringify({ name: "page_view", path: pathname, entrance: true });
    try {
      if (typeof navigator !== "undefined" && typeof navigator.sendBeacon === "function") {
        navigator.sendBeacon("/api/_site/events", new Blob([body], { type: "application/json" }));
        return;
      }
      void fetch("/api/_site/events", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body,
        keepalive: true,
      }).catch(() => {});
    } catch {
      /* never an error for the visitor */
    }
  }, [pathname]);
  return null;
}

export default PageViewBeacon;

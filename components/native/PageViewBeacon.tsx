"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";

import reportEvent from "@/lib/events";

/**
 * One page-view event per URL, fired when a page first mounts, through the
 * site's one event helper (lib/events.ts): the in-page record, the owner's
 * analytics and the site's own Worker (POST /api/_site/events) all get it.
 */
export function PageViewBeacon() {
  const pathname = usePathname();
  useEffect(() => {
    if (!pathname) return;
    reportEvent("page_view", { entrance: true });
  }, [pathname]);
  return null;
}

export default PageViewBeacon;

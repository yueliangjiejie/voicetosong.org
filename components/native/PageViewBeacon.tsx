"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";

import { reportEvent } from "@/lib/events";

/**
 * One page-view event per URL, fired when a page first mounts. It goes through
 * the site's one event helper (lib/events.ts): the Worker keeps it in D1
 * (POST /api/_site/events) and Clarity gets it as a named event. An event that
 * cannot be sent is dropped quietly, never shown to the visitor.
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

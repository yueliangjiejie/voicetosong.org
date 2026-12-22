"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";

import { reportEvent, type EventProps } from "@/lib/events";
import { mayReport } from "@/lib/shipsite-events";

// Each document gets its own copy. Soft navigation and component remounts share it.
let previousPath: string | undefined;

export function PageViewBeacon() {
  const pathname = usePathname();
  useEffect(() => {
    if (!pathname || pathname === previousPath || !mayReport()) return;
    const firstView = previousPath === undefined;
    previousPath = pathname;
    const navigation = performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming | undefined;
    const referrer = document.referrer ? new URL(document.referrer).hostname : "";
    // Old tabs can still report the previous entrance rule after a release.
    const props: EventProps = { entry_schema: 2 };
    if (firstView && navigation?.type !== "reload" && navigation?.type !== "back_forward" && referrer !== location.hostname) {
      props.entrance = true;
      if (referrer) props.referrer = referrer;
      const source = new URLSearchParams(location.search).get("utm_source");
      if (source && /^[a-z0-9._-]{1,80}$/i.test(source)) props.utm_source = source.toLowerCase();
    }
    reportEvent("page_view", props);
  }, [pathname]);
  return null;
}

export default PageViewBeacon;

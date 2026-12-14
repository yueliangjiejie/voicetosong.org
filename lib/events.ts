/**
 * The site's funnel events (plan/owner-accounts.md, "Events"): the one place a
 * visitor action that matters for the owner's dashboard is reported to the
 * site's own Worker (POST /api/_site/events, kept in D1). An event that cannot
 * be sent is dropped quietly: it is never an error the visitor sees, and it
 * never carries the visitor's input or an error's text, only a short code.
 */
export type EventProps = Record<string, string | number | boolean>;

type AnalyticsWindow = Window & {
  gtag?: (...args: unknown[]) => void;
  plausible?: (...args: unknown[]) => void;
  clarity?: (...args: unknown[]) => void;
};

// 2. Production only: the owner's analytics (the ids lib/site-config.json
//    analyticsTags puts on the page) also get the event, through the scripts
//    those tags loaded. Nothing is loaded here; an absent script is skipped.
function forwardToAnalytics(name: string, props?: EventProps): void {
  if (process.env.NEXT_PUBLIC_BUILD_ENV !== "production") return;
  const w = window as AnalyticsWindow;
  try {
    if (typeof w.gtag === "function") w.gtag("event", name, { ...props });
    if (typeof w.plausible === "function") w.plausible(name, { props: { ...props } });
    // Clarity: a named event, so the owner can filter recordings by the step
    // (task_start, checkout), then the funnel step as a custom tag on the recording.
    w.clarity?.("event", name);
    w.clarity?.("set", "funnel_step", name);
    if (typeof w.clarity === "function") w.clarity("set", name, JSON.stringify(props ?? {}), true);
  } catch {
    /* never an error for the visitor */
  }
}

export function reportEvent(name: string, props?: EventProps, alreadyRecorded = false): void {
  if (typeof window === "undefined") return;
  if (navigator.webdriver) props = { ...props, probe: 1 };
  else forwardToAnalytics(name, props);
  const path = window.location.pathname;
  const at = new Date().toISOString();
  // 1. The in-page record QA's event observer reads (preview and production).
  try {
    const w = window as unknown as { __shipsiteEvents?: unknown[] };
    (w.__shipsiteEvents ??= []).push({ name, path, at, props: props ?? null });
  } catch {
    /* never an error for the visitor */
  }
  // Job outcomes are written by the Worker. Keep the browser/analytics signal
  // without writing the same outcome to the first-party funnel a second time.
  if (alreadyRecorded) return;
  const body = JSON.stringify({
    name,
    path,
    props: props ?? null,
  });
  try {
    if (typeof navigator !== "undefined" && typeof navigator.sendBeacon === "function") {
      navigator.sendBeacon("/api/_site/events", new Blob([body], { type: "application/json" }));
      return;
    }
  } catch {
    /* fall through to fetch */
  }
  void fetch("/api/_site/events", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body,
    keepalive: true,
  }).catch(() => {});
}

export default reportEvent;

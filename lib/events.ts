/**
 * The site's funnel events (plan/owner-accounts.md, "Events"): the one place a
 * visitor action that matters for the owner's dashboard is reported to the
 * site's own Worker (POST /api/_site/events, kept in D1). An event that cannot
 * be sent is dropped quietly: it is never an error the visitor sees, and it
 * never carries the visitor's input or an error's text, only a short code.
 */
export type EventProps = Record<string, string | number | boolean>;

export function reportEvent(name: string, props?: EventProps): void {
  if (typeof window === "undefined") return;
  const body = JSON.stringify({
    name,
    path: window.location.pathname,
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

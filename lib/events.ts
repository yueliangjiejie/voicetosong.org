/**
 * The site's funnel events (plan/owner-accounts.md, "Events"): the one place a
 * visitor action that matters for the owner's dashboard is reported to the
 * site's own Worker (POST /api/_site/events, kept in D1). An event that cannot
 * be sent is dropped quietly: it is never an error the visitor sees, and it
 * never carries the visitor's input or an error's text, only a short code.
 */
export type EventProps = Record<string, string | number | boolean>;

// Weak-network upload telemetry must stay anonymous: a key that could carry
// the visitor's audio, a file name, an address, an IP, a URL/query, a birth
// date or raw input is dropped before the event leaves the browser, whatever
// a caller passed. String values are bounded too.
const SENSITIVE_KEY = /(?:^|[_-])(?:audio|file(?:name)?|email|mail|ip(?:_address)?|url|query|birth(?:date|day)?|raw(?:_text)?|body|payload|lyrics|transcript)(?:$|[_-])/i;
const MAX_PROP_CHARS = 120;
function sanitizeProps(props?: EventProps): EventProps | undefined {
  if (!props) return undefined;
  const out: EventProps = {};
  for (const [key, value] of Object.entries(props)) {
    if (SENSITIVE_KEY.test(key)) continue;
    out[key] = typeof value === "string" && value.length > MAX_PROP_CHARS ? value.slice(0, MAX_PROP_CHARS) : value;
  }
  return out;
}

// One step of one attempt counts once: the same event for the same attemptId
// reported again inside this window (a retried send, a double fire) is
// dropped everywhere — the first-party record and every analytics vendor.
const DEDUP_MS = 1_000;
const lastReport = new Map<string, number>();
function isRepeat(name: string, props?: EventProps): boolean {
  const key = `${name}|${String(props?.attempt_id ?? "")}`;
  const now = Date.now();
  if (now - (lastReport.get(key) ?? 0) < DEDUP_MS) return true;
  lastReport.set(key, now);
  if (lastReport.size > 200) for (const [k, at] of lastReport) if (at < now - DEDUP_MS) lastReport.delete(k);
  return false;
}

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
  props = sanitizeProps(props);
  if (isRepeat(name, props)) return;
  // An automated browser is nobody's visit: its events carry the probe marker
  // the site's record filters, an explicit test_traffic flag for the owner's
  // dashboard, and nothing reaches the analytics vendors at all.
  if (navigator.webdriver) props = { ...props, probe: 1, test_traffic: true };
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

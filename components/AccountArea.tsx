"use client";

import { useEffect, useState } from "react";

export const takeLogin = "/api/auth/google/start?return=%2Fapi%2Fauth%2Fgoogle%2Fcomplete";

// A new tab may open in the background. The signal carries no identity or
// permissions. Each listener asks our server for the actual session.
export function watchSignIn(refresh: () => void) {
  let channel: BroadcastChannel | undefined;
  try {
    channel = new BroadcastChannel("vts-login");
    channel.onmessage = refresh;
  } catch { /* focus still works when browser storage is disabled */ }
  window.addEventListener("focus", refresh);
  return () => {
    channel?.close();
    window.removeEventListener("focus", refresh);
  };
}

type Me = { signed_in: boolean; email?: string | null; plan?: string };

const PLAN_NAMES: Record<string, string> = { free: "Free", creator: "Creator", studio: "Studio" };

// The header's account area: a Sign in control for a signed-out visitor, the
// signed-in visitor's email, plan and a Sign out control otherwise. It reads
// /api/auth/me, so it shows nothing that is not true of this browser's session.
export function AccountArea() {
  const [me, setMe] = useState<Me | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let controller: AbortController;
    function refresh() {
      controller?.abort();
      controller = new AbortController();
      fetch("/api/auth/me", { credentials: "same-origin", cache: "no-store", signal: controller.signal })
        .then((res) => (res.ok ? res.json() : null))
        .then((data) => {
          if (data && typeof data.signed_in === "boolean") setMe(data as Me);
        })
        .catch(() => {});
    }
    refresh();
    const stop = watchSignIn(refresh);
    return () => {
      controller.abort();
      stop();
    };
  }, []);

  // A signed-out visitor gets the Sign in control straight away — including in
  // the exported HTML, before /api/auth/me answers (or if it fails) — because
  // signing in is the site's front door. A signed-in visitor's view swaps in
  // once the session check answers, so nothing is shown that is not true.
  if (!me || !me.signed_in) {
    return (
      <div className="account-area" role="group" aria-label="Account">
        <a className="btn btn--secondary account-signin" href="/api/auth/google/start" data-shipsite-google-login
          rel="noopener nofollow"
          onClick={(e) => {
            const keepTake = !!document.querySelector("[data-keep-take]");
            e.currentTarget.target = keepTake ? "_blank" : "_self";
            e.currentTarget.href = keepTake ? takeLogin : "/api/auth/google/start?return=" + encodeURIComponent(location.pathname);
          }}>
          Sign in
        </a>
      </div>
    );
  }

  const plan = PLAN_NAMES[String(me.plan ?? "free")] ?? "Free";
  return (
    <div className="account-area" role="group" aria-label="Account">
      <span className="account-who" title={me.email ?? undefined}>
        {me.email ?? "Signed in"}
        <span className="account-plan"> · {plan} plan</span>
      </span>
      <button
        type="button"
        className="btn btn--secondary account-signout"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          try {
            await fetch("/api/auth/logout", { method: "POST", credentials: "same-origin" });
          } catch {}
          window.location.reload();
        }}
      >
        Sign out
      </button>
    </div>
  );
}

export default AccountArea;

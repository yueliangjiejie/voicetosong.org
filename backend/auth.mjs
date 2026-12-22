// Google sign-in for the site's own accounts. The account itself rides the
// shipsite_sessions contract; entitlements come from the payment webhook or a
// redeemed plan code. While GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET are not on
// the Worker, every sign-in route answers an honest "not connected" state.
import { html, json, recordEvent, randomToken, sha256Hex, parseCookies, sessionFor, ownerContext, allowanceFor, songLimitFor } from "./store.mjs";
import tiers from "./tiers.json" with { type: "json" };

function wantsHtml(request) {
  return (request.headers.get("accept") ?? "").includes("text/html");
}

function safeReturn(value) {
  if (!value || value.length > 1024 || !/^\/(?!\/)/.test(value) || /[\\\x00-\x1f]/.test(value)) return "/";
  const url = new URL(value, "https://local.invalid");
  if (url.pathname.startsWith("//")) return "/";
  return url.pathname + url.search + url.hash;
}

function purpose(path) {
  if (path.startsWith("/api/pay/checkout?")) return "checkout";
  if (path.startsWith("/music-gift/")) return "gift";
  return "site";
}

export function retrySignIn(path) {
  return `<a href="/api/auth/google/start?return=${encodeURIComponent(safeReturn(path))}">Try Google sign-in again</a>`;
}

// GET /api/auth/config — whether this Worker carries the site's own Google
// sign-in pair. Read by pages and by QA; no secret is named.
export function authConfig(env) {
  const ready = Boolean(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET);
  return json({
    provider: "google",
    sign_in_ready: ready,
    login_url: "/api/auth/google/start",
  });
}

// Traffic labels are for reporting only. Browsers without Fetch Metadata can still sign in.
export function requestTraffic(request) {
  const h = request.headers;
  if (/bot|spider|crawler|headless|curl\/|python-requests/i.test(h.get("user-agent") || "") ||
      /prefetch/i.test(h.get("sec-purpose") || h.get("purpose") || "")) return "automated";
  return h.get("sec-fetch-user") === "?1" && h.get("sec-fetch-mode") === "navigate" &&
    h.get("sec-fetch-site") === "same-origin" ? "interaction" : "unknown";
}

export async function googleStart(request, env, url) {
  if (!env.GOOGLE_CLIENT_ID || !env.GOOGLE_CLIENT_SECRET) {
    return wantsHtml(request)
      ? new Response(null, { status: 302, headers: { Location: "/?sign_in=google_auth_not_configured", "Cache-Control": "no-store" } })
      : json({ error: "google_auth_not_configured" }, 409);
  }
  const from = request.headers.get("referer");
  const referrer = from && URL.canParse(from) ? new URL(from) : null;
  const pricing = referrer?.origin === url.origin && /^\/pricing\/?$/.test(referrer.pathname);
  const returnTo = safeReturn(url.searchParams.get("return") ?? (pricing ? "/pricing/" : "/"));
  const state = randomToken(16);
  const redirect = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  redirect.searchParams.set("client_id", env.GOOGLE_CLIENT_ID);
  redirect.searchParams.set("redirect_uri", `${url.origin}/api/auth/google/callback`);
  redirect.searchParams.set("response_type", "code");
  redirect.searchParams.set("scope", "openid email");
  // Each tab keeps its own destination. Only the opaque nonce travels to Google.
  redirect.searchParams.set("state", state);
  const traffic = requestTraffic(request);
  await recordEvent(env, "google_signin_started", url.pathname, {
    purpose: purpose(returnTo), traffic, probe: Number(traffic === "automated"),
    flow: (await sha256Hex(state)).slice(0, 20),
  });
  return new Response(null, {
    status: 302,
    headers: {
      Location: redirect.toString(),
      "Set-Cookie": `__Host-vts_oauth_${state}=${encodeURIComponent(returnTo)}; HttpOnly; Secure; SameSite=Lax; Max-Age=600; Path=/`,
      "Cache-Control": "no-store",
    },
  });
}

export async function googleCallback(request, env, url) {
  const code = url.searchParams.get("code");
  const [state, legacyPath] = (url.searchParams.get("state") ?? "").split("|");
  const cookies = parseCookies(request);
  // Allow a sign-in already in flight when this release goes live.
  const legacy = legacyPath !== undefined && cookies.vts_oauth === state;
  const key = legacy ? "vts_oauth" : `__Host-vts_oauth_${state}`;
  const valid = /^[a-f0-9]{32}$/.test(state) && Boolean(cookies[key]);
  const returnTo = safeReturn(valid ? (legacy ? legacyPath : cookies[key]) : "/");
  const event = { purpose: purpose(returnTo), ...(valid ? { flow: (await sha256Hex(state)).slice(0, 20) } : {}) };
  const clear = response => {
    if (valid) response.headers.append("Set-Cookie", `${key}=; HttpOnly; Secure; SameSite=Lax; Max-Age=0; Path=/`);
    response.headers.set("Referrer-Policy", "no-referrer");
    return response;
  };
  const failed = async (reason, message, status) => {
    await recordEvent(env, "google_signin_failed", url.pathname, { ...event, reason });
    const params = new URL(returnTo, url.origin).searchParams;
    const plan = params.get("plan");
    const selected = event.purpose === "checkout" && ["creator", "studio", "creator-annual", "studio-annual"].includes(plan)
      ? ` Your selection: ${tiers[plan].name}${plan.endsWith("-annual") ? "" : " monthly"}.` : "";
    const plans = selected && params.has("song") ? "/pricing/?from=song#plans" : "/pricing/";
    return clear(html("Sign-in wasn’t completed", `${message}${selected}</p><p>${retrySignIn(returnTo)} · <a href="${plans}">View plans</a>`, status));
  };
  if (!valid) return failed("expired", "This sign-in has expired. Allow cookies and try again in the same browser.", 400);
  if (!code || url.searchParams.has("error")) {
    return failed(url.searchParams.get("error") === "access_denied" ? "cancelled" : "authorization", "You haven’t signed in. You can try again when you’re ready.", 400);
  }
  const ui = await googleIdentity(code, env, url.origin).catch(() => null);
  if (!ui?.sub) return failed("provider", "We couldn’t confirm your Google account. Please try again.", 502);

  const token = randomToken(32);
  const hash = await sha256Hex(token);
  const expires = new Date(Date.now() + 30 * 86400000).toISOString();
  await env.DB.prepare(
    "INSERT INTO shipsite_sessions (id, token_hash, user_sub, user_email, expires_at) VALUES (?, ?, ?, ?, ?)",
  )
    .bind(randomToken(12), hash, String(ui.sub), ui.email ?? null, expires)
    .run();
  await recordEvent(env, "google_signin_succeeded", url.pathname, event);
  return clear(new Response(null, {
    status: 302,
    headers: {
      Location: returnTo,
      "Set-Cookie": `shipsite_session=${token}; HttpOnly; Secure; SameSite=Lax; Max-Age=2592000; Path=/`,
      "Cache-Control": "no-store",
    },
  }));
}

// The recording stays in the original tab. Only close the sign-in tab once the
// browser has returned the new session cookie to this origin.
export async function googleComplete(request, env) {
  if (!await sessionFor(env, request)) {
    return html("Sign-in couldn’t be confirmed", "Allow cookies for this site and try again. Keep your recording tab open.</p><p>" + retrySignIn("/api/auth/google/complete"), 401);
  }
  return html("You’re signed in", "Return to your original tab to continue making your song. You can close this tab.<script>try { new BroadcastChannel('vts-login').postMessage('refresh') } catch {} window.close()</script>");
}

async function googleIdentity(code, env, origin) {
  const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code,
      client_id: env.GOOGLE_CLIENT_ID,
      client_secret: env.GOOGLE_CLIENT_SECRET,
      redirect_uri: `${origin}/api/auth/google/callback`,
      grant_type: "authorization_code",
    }),
  });
  if (!tokenRes.ok) return null;
  const tokens = await tokenRes.json().catch(() => null);
  if (!tokens?.access_token) return null;
  const uiRes = await fetch("https://openidconnect.googleapis.com/v1/userinfo", {
    headers: { Authorization: `Bearer ${tokens.access_token}` },
  });
  if (!uiRes.ok) return null;
  return uiRes.json();
}

export async function authMe(request, env) {
  const ctx = await ownerContext(env, request);
  if (ctx.kind === "anon") {
    const allowance = (await allowanceFor(env, ctx)) ?? { used: 0, limit: 1, remaining: 1, period: "day", resets_at: null };
    return json({
      signed_in: false,
      plan: "anonymous",
      allowance,
      limits: tiers.anonymous.limits,
    });
  }
  const allowance = (await allowanceFor(env, ctx)) ?? { used: 0, limit: songLimitFor(ctx.plan), period: "month", resets_at: null, remaining: 0 };
  return json({
    signed_in: true,
    email: ctx.email,
    plan: ctx.plan,
    allowance,
    limits: (tiers[ctx.plan] ?? tiers.free).limits,
  });
}

export async function authLogout(request, env) {
  const token = parseCookies(request).shipsite_session;
  if (token) {
    const hash = await sha256Hex(token);
    await env.DB.prepare("DELETE FROM shipsite_sessions WHERE token_hash = ?").bind(hash).run();
  }
  return new Response(null, {
    status: 204,
    headers: { "Set-Cookie": "shipsite_session=; HttpOnly; Secure; SameSite=Lax; Max-Age=0; Path=/", "Cache-Control": "no-store" },
  });
}

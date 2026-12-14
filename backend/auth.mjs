// Google sign-in for the site's own accounts. The account itself rides the
// shipsite_sessions contract; entitlements come from the payment webhook or a
// redeemed plan code. While GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET are not on
// the Worker, every sign-in route answers an honest "not connected" state.
import { html, json, randomToken, sha256Hex, parseCookies, ownerContext, allowanceFor, songLimitFor } from "./store.mjs";
import tiers from "./tiers.json" with { type: "json" };

function wantsHtml(request) {
  return (request.headers.get("accept") ?? "").includes("text/html");
}

function safeReturn(value) {
  return value && /^\/(?!\/)/.test(value) ? value : "/";
}

// GET /api/auth/config — whether this Worker carries the site's own Google
// sign-in pair. Read by pages and by QA; no secret is named, and the public
// answer carries readiness flags only (no provider names or URLs).
export function authConfig(env) {
  const ready = Boolean(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET);
  return json({
    sign_in_ready: ready,
  });
}

export async function googleStart(request, env, url) {
  if (!env.GOOGLE_CLIENT_ID || !env.GOOGLE_CLIENT_SECRET) {
    return wantsHtml(request)
      ? new Response(null, { status: 302, headers: { Location: "/?sign_in=google_auth_not_configured", "Cache-Control": "no-store" } })
      : json({ error: "google_auth_not_configured" }, 409);
  }
  const returnTo = safeReturn(url.searchParams.get("return"));
  const state = randomToken(16);
  const redirect = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  redirect.searchParams.set("client_id", env.GOOGLE_CLIENT_ID);
  redirect.searchParams.set("redirect_uri", `${url.origin}/api/auth/google/callback`);
  redirect.searchParams.set("response_type", "code");
  redirect.searchParams.set("scope", "openid email");
  redirect.searchParams.set("state", `${state}|${returnTo}`);
  return new Response(null, {
    status: 302,
    headers: {
      Location: redirect.toString(),
      "Set-Cookie": `vts_oauth=${state}; HttpOnly; Secure; SameSite=Lax; Max-Age=600; Path=/`,
      "Cache-Control": "no-store",
    },
  });
}

export async function googleCallback(request, env, url) {
  const code = url.searchParams.get("code");
  const [state, returnToRaw] = (url.searchParams.get("state") ?? "").split("|");
  const cookieState = (parseCookies(request).vts_oauth ?? "").split("|")[0];
  const returnTo = safeReturn(returnToRaw);
  if (!code || !state || state !== cookieState) {
    return html("Sign-in could not start", "That sign-in link has expired. Close this page and start again from the tool.", 400);
  }
  const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code,
      client_id: env.GOOGLE_CLIENT_ID,
      client_secret: env.GOOGLE_CLIENT_SECRET,
      redirect_uri: `${url.origin}/api/auth/google/callback`,
      grant_type: "authorization_code",
    }),
  });
  if (!tokenRes.ok) return html("Sign-in failed", "Google did not confirm the sign-in. Close this page and try again.", 502);
  const tokens = await tokenRes.json().catch(() => null);
  if (!tokens?.access_token) return html("Sign-in failed", "Google did not confirm the sign-in. Close this page and try again.", 502);
  const uiRes = await fetch("https://openidconnect.googleapis.com/v1/userinfo", {
    headers: { Authorization: `Bearer ${tokens.access_token}` },
  });
  if (!uiRes.ok) return html("Sign-in failed", "Google did not share an account for this sign-in. Try again.", 502);
  const ui = await uiRes.json().catch(() => null);
  if (!ui?.sub) return html("Sign-in failed", "Google did not share an account for this sign-in. Try again.", 502);

  const token = randomToken(32);
  const hash = await sha256Hex(token);
  const expires = new Date(Date.now() + 30 * 86400000).toISOString();
  await env.DB.prepare(
    "INSERT INTO shipsite_sessions (id, token_hash, user_sub, user_email, expires_at) VALUES (?, ?, ?, ?, ?)",
  )
    .bind(randomToken(12), hash, String(ui.sub), ui.email ?? null, expires)
    .run();
  return new Response(null, {
    status: 302,
    headers: {
      Location: returnTo,
      "Set-Cookie": `shipsite_session=${token}; HttpOnly; Secure; SameSite=Lax; Max-Age=2592000; Path=/`,
      "Cache-Control": "no-store",
    },
  });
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

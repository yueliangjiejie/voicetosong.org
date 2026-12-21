// CSP script-src (CSP_SCRIPT_SRC wrangler var):
//   unset / anything else -> no script-src of either kind (the default). The
//                            enforced header still carries base-uri,
//                            object-src, frame-src, frame-ancestors and
//                            form-action on every response.
//   "enforce"             -> script-src joins the enforced header, by an
//                            explicit per-site decision.
// The default used to be Content-Security-Policy-Report-Only with no report
// endpoint: it enforced nothing, reported nowhere, and every browser logged a
// console error about it on every page, which the QA tester reported as the
// site's defect (Mashup Creator run_0a7bd2d5-2e9-infra-qa, 2026-11-14).
// Enforcing by default is not safe yet: the sites' ad and analytics tags load
// scripts the allowlist cannot foresee, and a blocked script is a broken tool
// or lost revenue that nothing on the page reports.
// The enforce allowlist comes from dist/__shipsite/csp.json (written by the
// postbuild generate-csp-manifest.mjs): per-route sha256 hashes for inline
// scripts plus the sanctioned external script hosts, with 'wasm-unsafe-eval'
// and blob: for the in-browser tools (WebAssembly decoders, blob-URL workers
// and audio worklets). A missing manifest or an unmapped route fails open: no
// script-src is sent for that response, with a console note so the gap is
// observable.
const cspManifestCache = new WeakMap();

function loadCspManifest(env, requestUrl) {
  let cached = cspManifestCache.get(env.ASSETS);
  if (!cached) {
    cached = env.ASSETS.fetch(new URL("/__shipsite/csp.json", requestUrl))
      .then(async (response) => {
        if (!response.ok) throw new Error(`status_${response.status}`);
        const manifest = await response.json();
        if (!manifest || typeof manifest !== "object" || typeof manifest.routes !== "object" || manifest.routes === null) {
          throw new Error("malformed_manifest");
        }
        return manifest;
      })
      .catch((error) => {
        console.warn(`csp-manifest-unavailable: withholding script-src (fail-open): ${error?.message ?? error}`);
        return null;
      });
    cspManifestCache.set(env.ASSETS, cached);
  }
  return cached;
}

// Request pathname -> manifest route key. Must stay behavior-identical to
// routeKeyForDistPath in scripts/generate-csp-manifest.mjs.
export function cspRouteKey(pathname) {
  let path = pathname;
  if (path.endsWith("/index.html")) path = path.slice(0, -"/index.html".length);
  else if (path.endsWith(".html")) path = path.slice(0, -".html".length);
  while (path.length > 1 && path.endsWith("/")) path = path.slice(0, -1);
  return path === "" ? "/" : path;
}

// huggingface.co answers a model download whose Referer is a *.workers.dev
// page with a 404 and no CORS header, while the same request with no Referer,
// or with a custom-domain or pages.dev Referer, gets its CDN redirect and
// Access-Control-Allow-Origin (measured 2026-11-17). Under
// strict-origin-when-cross-origin every preview's on-device model failed to
// load and the tool fell back silently (Mashup Creator HTDemucs). A page on
// workers.dev (previews, dev Workers, a site with no domain yet) therefore
// sends no Referer off its own origin; a site on its own domain keeps the
// default policy, so ad networks, partners' referral reports and API keys
// restricted by referrer still see where the visitor came from. Must stay
// behavior-identical to referrerPolicyFor in worker.backend.mjs.
export function referrerPolicyFor(requestUrl) {
  let host = "";
  try { host = new URL(requestUrl).hostname.toLowerCase(); } catch { /* unparsable: strictest */ return "same-origin"; }
  return host === "workers.dev" || host.endsWith(".workers.dev") ? "same-origin" : "strict-origin-when-cross-origin";
}

// Search hygiene the asset layer leaves out (claude-seo audit of Beat Maker,
// 2026-11-18). Must stay behavior-identical to the same functions in
// worker.backend.mjs.
// - A visitor or crawler on plain http is sent to https once, permanently.
//   HSTS only works after a first https visit, and http answered 200, so
//   every page also existed at a second, insecure URL. Local hosts
//   (wrangler dev, the local stack) keep http.
export function httpsRedirectFor(requestUrl) {
  let url;
  try { url = new URL(requestUrl); } catch { return null; }
  if (url.protocol !== "http:") return null;
  const host = url.hostname.toLowerCase();
  if (host === "localhost" || host.endsWith(".localhost") || /^[\d.]+$/.test(host) || host.startsWith("[")) return null;
  url.protocol = "https:";
  return url.toString();
}

// - A page or crawler request is moved with 301. Any other method (a
//   webhook or form POST sent to http) gets 308, because a 301 lets the
//   client resend it as a GET without its body.
export function httpsRedirectStatus(method) {
  return method === "GET" || method === "HEAD" ? 301 : 308;
}

// - A production site whose public address is its own domain answers a request
//   on its workers.dev host with a 301 to the same path and query on that
//   domain (NEXT_PUBLIC_SITE_URL), so connecting the domain moves visitors and
//   search ranking to it instead of leaving two addresses for the same page.
//   A preview never redirects, and neither does production once it is served
//   on the domain itself.
export function canonicalHostRedirectFor(requestUrl, env) {
  if (!env || env.SHIPSITE_ENVIRONMENT !== "production") return null;
  let url; try { url = new URL(requestUrl); } catch { return null; }
  let site; try { site = new URL(env.NEXT_PUBLIC_SITE_URL || ""); } catch { return null; }
  const host = url.hostname.toLowerCase();
  const siteHost = site.hostname.toLowerCase();
  if (host !== "workers.dev" && !host.endsWith(".workers.dev")) return null;
  if (!siteHost || siteHost === host || siteHost.endsWith(".workers.dev")) return null;
  url.protocol = "https:";
  url.host = site.host;
  return url.toString();
}

const pageAliases = new Map([
  ["/team", "/about/"],
  ["/privacy-policy", "/privacy/"],
  ["/pitch-changer", "/change-audio-pitch/"],
]);

// - The asset layer's trailing-slash redirect (/pricing -> /pricing/) is a
//   307, which says "temporary"; the slash URL is the canonical one for
//   good, so the redirect says so (308 keeps the method like 307 does).
export function permanentRedirectStatus(status) {
  return status === 307 ? 308 : status;
}

// - Next's hashed build output (/_next/static/), and the platform files
//   emit-static-assets.mjs names by their hash (/__shipsite/static/), never
//   change under their name, yet they were served max-age=0, so every page
//   view re-checked every script and stylesheet. Hashed files are cached for
//   a year, on a 304 too, since a revalidation answer replaces the cached
//   headers.
export function cacheControlFor(pathname, status) {
  return (status === 200 || status === 304) && (pathname.startsWith("/_next/static/") || pathname.startsWith("/__shipsite/static/")) ? "public, max-age=31536000, immutable" : null;
}

import { handleApi } from "./backend/api.mjs";

import { sweepExpiredJobs } from "./backend/health.mjs";

export default {
  // Daily: deletes songs past the privacy page's 30-day retention period
  // and closes jobs that never finished.
  async scheduled(controller, env, ctx) {
    // Keep the production-only deletion guard even with an isolated preview.
    // gift_files cascades when its expired card or order is deleted.
    if (env.SHIPSITE_ENVIRONMENT !== "preview") {
      ctx.waitUntil(env.DB.prepare("DELETE FROM music_gifts WHERE expires<=?").bind(Date.now()).run());
    }
    ctx.waitUntil(sweepExpiredJobs(env).catch((err) => console.error("sweep_failed", err?.message ?? err)));
  },
  async fetch(request, env, ctx) {
    const secureUrl = httpsRedirectFor(request.url);
    if (secureUrl) return new Response(null, { status: httpsRedirectStatus(request.method), headers: { Location: secureUrl, "Cache-Control": "public, max-age=3600" } });
    const requestUrl = new URL(request.url);
    const canonicalUrl = canonicalHostRedirectFor(request.url, env);
    if (canonicalUrl) {
      const canonicalHeaders = new Headers({
        Location: canonicalUrl,
        "Cache-Control": "public, max-age=3600",
        "Strict-Transport-Security": "max-age=31536000; includeSubDomains; preload",
        "X-Content-Type-Options": "nosniff",
      });
      return new Response(null, { status: 301, headers: canonicalHeaders });
    }
    if (request.method === "GET" || request.method === "HEAD") {
      const path = requestUrl.pathname.replace(/\/$/, "");
      const audioTools = path === "/change-audio";
      const target = audioTools ? "/" : pageAliases.get(path);
      if (target) {
        requestUrl.pathname = target;
        if (audioTools) requestUrl.hash = "effects-home-title";
        return new Response(null, { status: audioTools ? 301 : 308, headers: {
          Location: requestUrl.href,
          "Cache-Control": "public, max-age=3600",
          "Strict-Transport-Security": "max-age=31536000; includeSubDomains; preload",
          "X-Content-Type-Options": "nosniff",
        } });
      }
    }
    // Full preset recordings are read through the internal asset binding at checkout.
    if (env.GIFT_CHECKOUT_ENABLED === "true") {
      let path;
      try { path = decodeURIComponent(requestUrl.pathname); } catch { return new Response(null,{status:400}); }
      if (/^\/music-gift\/(example|umbrella)\.mp3$/i.test(path)) {
        return new Response(null,{status:404,headers:{"Cache-Control":"no-store"}});
      }
    }
    if (requestUrl.pathname.startsWith("/api/")) {
      const apiResponse = await handleApi(request, env, requestUrl, ctx);
      const apiHeaders = new Headers(apiResponse.headers);
      // API answers get the same transport floor as pages. On a preview (any
      // host that is not the production domain) nothing may be indexed.
      apiHeaders.set("Strict-Transport-Security", "max-age=31536000; includeSubDomains; preload");
      apiHeaders.set("X-Content-Type-Options", "nosniff");
      const apiProdHost = env.NEXT_PUBLIC_SITE_URL ? new URL(env.NEXT_PUBLIC_SITE_URL).hostname : null;
      if (env.SHIPSITE_ENVIRONMENT === "preview" || !apiProdHost || requestUrl.hostname !== apiProdHost) {
        apiHeaders.set("X-Robots-Tag", "noindex, nofollow");
      }
      return new Response(apiResponse.body, { status: apiResponse.status, headers: apiHeaders });
    }
    // /share/<id>/ has no file of its own in a static export: serve the
    // read-only share page template and let it read the id from the URL.
    let assetRequest = request;
    let shareId = "";
    const shareMatch = /^\/share\/([^/]*)\/?$/.exec(requestUrl.pathname);
    if (shareMatch) {
      // Every /share/<id>/ path is the share page for that song; the page
      // itself says when the id is no song (including the literal template
      // placeholder: the page's own "not a song" state, never a bare 404 —
      // QA's route check opens it and reads the share page's h1). No id
      // spelling is special-cased into a 404, and every answer carries the
      // transport floor's X-Robots-Tag below.
      try { shareId = decodeURIComponent(shareMatch[1]); } catch { shareId = shareMatch[1]; }
      const shareUrl = new URL(request.url);
      shareUrl.pathname = "/s/";
      shareUrl.search = "?id=" + encodeURIComponent(shareId);
      // A new URL with the original request as init is refused by the Request
      // constructor (a different URL than the init request's), so build the
      // asset request from the request's own parts instead.
      assetRequest = new Request(shareUrl.toString(), {
        method: request.method,
        headers: request.headers,
        body: request.method === "GET" || request.method === "HEAD" ? undefined : request.body,
        redirect: "manual",
      });
    }
    let response = await env.ASSETS.fetch(assetRequest);
    // The share page is one static template, so its built canonical and
    // og:url name the placeholder. Point them at the page's own real address.
    if (shareMatch && shareId !== ":id" && response.status === 200 && /text\/html/.test(response.headers.get("Content-Type") || "")) {
      const shareOrigin = env.NEXT_PUBLIC_SITE_URL ? new URL(env.NEXT_PUBLIC_SITE_URL).origin : new URL(request.url).origin;
      const realShareUrl = shareOrigin + "/share/" + encodeURIComponent(shareId) + "/";
      // Match whole quoted URLs in HTML and JSON-LD. Escaped quotes in Next's
      // length-prefixed stream must be left intact or shared pages fail to load.
      const html = (await response.text()).replace(/"https?:\/\/[^"'\s<>\\]+\/share\/:id\/"/g, JSON.stringify(realShareUrl));
      response = new Response(html, { status: response.status, headers: response.headers });
    }
    const headers = new Headers(response.headers);
    const cacheControl = cacheControlFor(new URL(request.url).pathname, response.status);
    if (cacheControl) headers.set("Cache-Control", cacheControl);
    // A share page is noindex in every environment (its own choice, kept
    // from search), and a preview adds noindex on every answer, this one included.
    if (shareMatch) headers.set("X-Robots-Tag", "noindex, nofollow");
    if (requestUrl.pathname === "/music-gift/" && requestUrl.searchParams.has("order")) {
      headers.set("X-Robots-Tag", "noindex, nofollow");
      headers.set("Cache-Control", "private, no-store");
    }
    // The assets layer answers a miss (404) with no Content-Type header at
    // all. Paired with the nosniff header this worker always sets, firefox
    // reports any such script/style miss as `blocked due to MIME type ("")
    // mismatch` — which reads like a serving bug and buried a propagation
    // 404 behind a MIME mystery (run_2873ca24-9c0-infra, 2026-08-12). A body
    // without a declared type is served as plain text, so the block message
    // names an honest type and the 404 stays diagnosable as a 404.
    if (!headers.has("Content-Type")) headers.set("Content-Type", "text/plain; charset=utf-8");
    const preview = env.SHIPSITE_ENVIRONMENT === "preview";
    headers.set("Content-Security-Policy", `base-uri 'self'; object-src 'none'; frame-src 'self' https://www.youtube-nocookie.com https://googleads.g.doubleclick.net https://ep1.adtrafficquality.google https://ep2.adtrafficquality.google https://ep3.adtrafficquality.google https://www.google.com https://ad.doubleclick.net; frame-ancestors ${preview ? "https://shipsite.ai https://www.shipsite.ai" : "'none'"}; form-action 'self' https://accounts.google.com https://connect.stripe.com`);
    headers.set("Strict-Transport-Security", "max-age=31536000; includeSubDomains; preload");
    headers.set("X-Content-Type-Options", "nosniff");
    if (!preview) headers.set("X-Frame-Options", "DENY");
    else headers.delete("X-Frame-Options");
    const prodHost = env.NEXT_PUBLIC_SITE_URL ? new URL(env.NEXT_PUBLIC_SITE_URL).hostname : null;
    if (preview || !prodHost || new URL(request.url).hostname !== prodHost) {
      headers.set("X-Robots-Tag", "noindex, nofollow");
    }
    headers.set("Referrer-Policy", referrerPolicyFor(request.url));
    headers.set("Permissions-Policy", "camera=(), microphone=(self), geolocation=()");
    if (env.CF_VERSION_METADATA?.id) headers.set("X-Shipsite-Worker-Version", env.CF_VERSION_METADATA.id);
    const enforceScriptSrc = String(env.CSP_SCRIPT_SRC ?? "").toLowerCase() === "enforce";
    if (enforceScriptSrc && (headers.get("Content-Type") ?? "").toLowerCase().includes("text/html")) {
      const manifest = await loadCspManifest(env, request.url);
      // Unknown paths serve the exported 404 page, so its hashes are the
      // right ones for every 404 response regardless of the requested path.
      const routeKey = response.status === 404 ? "/404" : cspRouteKey(new URL(request.url).pathname);
      const hashes = manifest?.routes?.[routeKey];
      if (Array.isArray(hashes)) {
        const hosts = Array.isArray(manifest.hosts) ? manifest.hosts : [];
        const scriptSrc = ["script-src 'self' 'wasm-unsafe-eval' blob:", ...hosts, ...hashes.map((hash) => `'${hash}'`)].join(" ");
        headers.set("Content-Security-Policy", `${headers.get("Content-Security-Policy")}; ${scriptSrc}; worker-src 'self' blob:`);
      } else if (manifest) {
        console.warn(`csp-route-unmapped:${routeKey} — withholding script-src (fail-open)`);
      }
    }
    // Some static asset responses ignore the single byte range requested by video players.
    if (response.status === 200 && requestUrl.pathname.startsWith("/demos/") &&
        headers.get("Content-Type")?.startsWith("video/mp4")) {
      headers.set("Accept-Ranges", "bytes");
      const range = /^bytes=(\d*)-(\d*)$/.exec(request.headers.get("Range") || "");
      if (request.method === "GET" && range && (range[1] || range[2]) && !request.headers.has("If-Range")) {
        const file = await response.blob();
        const start = range[1] ? Number(range[1]) : Math.max(0, file.size - Number(range[2]));
        const end = range[1] && range[2] ? Math.min(Number(range[2]), file.size - 1) : file.size - 1;
        headers.delete("Content-Length");
        if (start > end) {
          headers.set("Content-Range", "bytes */" + file.size);
          return new Response(null, {status:416, headers});
        }
        headers.set("Content-Range", `bytes ${start}-${end}/${file.size}`);
        return new Response(file.slice(start, end + 1), {status:206, headers});
      }
    }
    const status = permanentRedirectStatus(response.status);
    return new Response(response.body, { status, statusText: status === response.status ? response.statusText : status === 404 ? "Not Found" : "Permanent Redirect", headers });
  },
};

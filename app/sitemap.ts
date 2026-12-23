import type { MetadataRoute } from "next";
import { absoluteSiteUrl, localePublicPath, normalizeRoutePath, siteConfig } from "../lib/site-config";

export const dynamic = "force-static";

export default function sitemap(): MetadataRoute.Sitemap {
  const primary: MetadataRoute.Sitemap = siteConfig.routes.filter((route) => route.index !== false).map((route) => ({
    url: absoluteSiteUrl(route.path === "/" ? "/" : route.path),
    // The page's own last content change (written when its words are), never the build time.
    ...(route.lastModified ? { lastModified: route.lastModified } : {}),
    changeFrequency: route.path === "/" ? "weekly" : "monthly",
    priority: route.path === "/" ? 1 : 0.7,
  }));
  // Locale pages ship in the same sitemap under their public /{code}/ paths;
  // a site without locales contributes nothing here.
  const locales: MetadataRoute.Sitemap = (siteConfig.locales ?? []).flatMap((locale) =>
    locale.routes.filter((route) => route.index !== false).map((route) => ({
      url: absoluteSiteUrl(localePublicPath(locale.code, route.path)),
      ...(route.lastModified ? { lastModified: route.lastModified } : {}),
      changeFrequency: normalizeRoutePath(route.path) === "/" ? "weekly" as const : "monthly" as const,
      priority: normalizeRoutePath(route.path) === "/" ? 0.8 : 0.6,
    })));
  const tools = ["/music-gift/", "/birthday-song-for-mom/", "/personalized-birthday-song/", "/audio-joiner/", "/demos/"].map(path => ({
    url: absoluteSiteUrl(path),
    ...(path !== "/demos/" ? { lastModified: "2026-12-17" } : {}),
  }))
    .filter(tool => !primary.some(route => route.url === tool.url));
  // The teaching guide (make music with your voice) is listed with its own
  // content date and drops out here if the route contract already carries it,
  // so the page is never advertised twice.
  const teaching = { url: absoluteSiteUrl("/make-music-with-your-voice/"), lastModified: "2026-12-20" };
  // Seasonal tool pages join the same contract: listed with their own content
  // date, dropped here if the route contract already carries them.
  const seasonal = { url: absoluteSiteUrl("/ai-christmas-song-generator/"), lastModified: "2026-12-23" };
  return [...primary, ...tools, ...(primary.some(route => route.url === teaching.url) ? [] : [teaching]), ...(primary.some(route => route.url === seasonal.url) ? [] : [seasonal]), ...locales];
}

import type { Metadata } from "next";
import { absoluteSiteUrl, findRoute, isPreviewDeployment, siteConfig } from "@/lib/site-config";
import { loadPageContent } from "@/lib/content-loader";
import HomePage from "@/components/native/HomePage";

// /ai-christmas-song-generator/ is registered as a route contract in
// lib/site-config.json — the same entry that lists it in app/sitemap.ts's
// primary route list. The shared registry maps the sibling song tools to the
// studio page; this landing variant renders that same HomePage interior
// directly from its own route file, so the recorder input, the style picker
// and the answers-below-the-tool layout match the other tool pages without
// touching the registry or any existing route's language.
const christmasRoute =
  findRoute("/ai-christmas-song-generator/") ?? siteConfig.routes[siteConfig.routes.length - 1];

export async function generateMetadata(): Promise<Metadata> {
  const content = await loadPageContent(christmasRoute.contentKey, christmasRoute);
  return {
    // The same fallback chain PageRenderer uses for pageTitle/pageDescription.
    title: content.title || christmasRoute.title || content.h1,
    description: (content.description || christmasRoute.description || content.heroText || content.h1).slice(0, 300),
    alternates: { canonical: absoluteSiteUrl(christmasRoute.canonical ?? christmasRoute.path) },
    robots: isPreviewDeployment()
      ? { index: false, follow: false }
      : { index: christmasRoute.index !== false, follow: true },
  };
}

export default async function AiChristmasSongGeneratorPage() {
  const content = await loadPageContent(christmasRoute.contentKey, christmasRoute);
  return <HomePage route={christmasRoute} content={content} />;
}

import type { Metadata } from "next";

import { PageRenderer } from "@/components/PageRenderer";
import { loadPageContent } from "@/lib/content-loader";
import { isPreviewDeployment, resolveRoute, siteConfig } from "@/lib/site-config";

// /share/<id>/ has no file of its own (any id may be shared), so the Worker
// rewrites that path here. The page renders through the same PageRenderer as
// every other route, which is what gives it the document head a shared link
// needs: canonical, og:*, JSON-LD and the build's version stamp.
const SHARE_ROUTE = "/share/:id";

export async function generateMetadata(): Promise<Metadata> {
  const resolved = resolveRoute(SHARE_ROUTE);
  const content = resolved ? await loadPageContent(resolved.route.contentKey, resolved.route) : null;
  return {
    title: content?.title || resolved?.route.title || siteConfig.title,
    description: (content?.description || resolved?.route.description || "").slice(0, 300),
    robots: isPreviewDeployment()
      ? { index: false, follow: false }
      : { index: resolved?.route.index ?? true, follow: true },
  };
}

export default async function SharedSongPage() {
  const resolved = resolveRoute(SHARE_ROUTE);
  if (!resolved) return null;
  const content = await loadPageContent(resolved.route.contentKey, resolved.route);
  return (
    <PageRenderer
      route={resolved.route}
      content={content}
      config={siteConfig}
      locale={resolved.locale ?? undefined}
    />
  );
}

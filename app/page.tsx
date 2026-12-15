import type { Metadata } from "next";
import { siteConfig, findRoute, isPreviewDeployment } from "@/lib/site-config";
import { loadPageContent } from "@/lib/content-loader";
import { PageRenderer } from "@/components/PageRenderer";

const homeRoute = findRoute("/") ?? siteConfig.routes[0];

export async function generateMetadata(): Promise<Metadata> {
  const content = await loadPageContent(homeRoute.contentKey, homeRoute);
  return {
    // The same chain PageRenderer uses for pageTitle/pageDescription.
    title: content.title || homeRoute.title || content.h1,
    description: (content.description || homeRoute.description || content.heroText || content.h1).slice(0, 300),
    robots: isPreviewDeployment()
      ? { index: false, follow: false }
      : { index: homeRoute.index, follow: true },
  };
}

export default async function HomePage() {
  const content = await loadPageContent(homeRoute.contentKey, homeRoute);
  // Product demo entry: a quiet text teaser only — no video or poster bytes
  // load on the home page; playback happens on /demos/ after a click.
  return <>
    <PageRenderer route={homeRoute} content={content} config={siteConfig} />
    <section aria-label="Product demo video" style={{ maxWidth: "1060px", margin: "36px auto 72px", padding: "0 20px" }}>
      <div className="app-hook" style={{ margin: "0" }}>
        <strong>See how a gift is made</strong>
        <span>Watch a short recorded Music Gift demo — English captions, hosted here, loaded only after you press play.</span>
        <a className="quiet-link" href="/demos/">Watch the demo →</a>
      </div>
    </section>
  </>;
}

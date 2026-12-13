// Importing globals.css is what pulls the Tailwind theme into Next's CSS
// pipeline (compiled, hashed, and linked into the document head). PageRenderer
// owns <html>/<head>, but Next 16 hoists imported stylesheets into the
// rendered head via React's stylesheet precedence, so the link lands beside
// the site's recipe sheet.
import "@fontsource-variable/bricolage-grotesque";
import "@fontsource-variable/instrument-sans";
import "./globals.css";

import { SiteAnalytics } from "@/components/site/SiteAnalytics";
import AdSenseScript from "@/components/site/AdSenseScript";
import SiteCtaEvents from "@/components/site/SiteCtaEvents";

export const metadata = {
  title: "Voicetosong",
  description: "Turn your voice into a song.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      {children}
      {/* The owner's measurement tags: one client component for every page,
          production build only (it renders nothing by itself). */}
      <SiteAnalytics />
      {/* Google AdSense ownership verification (owner request 2026-12): one
          client component for every page, preview and production alike. It
          appends the one element to document.head and never adds a second. */}
      <AdSenseScript />
      {/* The site's own cta_click reporter: a buy press (data-shipsite-cta /
          data-shipsite-checkout) always reaches the site's own event record,
          even when the measurement kit's delivery is gated (DNT, consent). */}
      <SiteCtaEvents />
    </>
  );
}

import { readFileSync } from "node:fs";
import { SiteHeader } from "@/components/site/SiteChrome";
import { recipeStyles } from "@/components/native/recipe-styles";
import { stylesheetHref } from "@/lib/static-assets";
import { siteConfig, isPreviewDeployment } from "@/lib/site-config";
import Gift from "./Gift";
import "./gift.css";

export const metadata = {
  title: "Free Music Gift Maker | Voicetosong",
  description: "Make a musical birthday card with a song, personal note and photos. Preview it and download a keepsake to share. No sign-up needed.",
  alternates: { canonical: "https://voicetosong.org/music-gift/" },
  robots: { index: !isPreviewDeployment(), follow: true },
};

export default function MusicGiftPage() {
  const css = readFileSync("app/music-gift/letter.css", "utf8");
  const js = readFileSync("app/music-gift/letter.js", "utf8");
  const cover = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(readFileSync("public/music-gift/cover.svg", "utf8"));
  return <html lang="en-US">
    <head><link rel="stylesheet" href={stylesheetHref(recipeStyles)} /></head>
    <body data-composition="native-authored" className="gift-page">
      <SiteHeader config={siteConfig} currentPath="/music-gift/" />
      <Gift css={css} js={js} cover={cover} />
      <footer className="gift-footer shell">
        <a href="https://voicetosong.org/">Voicetosong</a>
        <a href="/privacy/">Privacy</a><a href="/terms/">Terms</a><a href="/contact/">Help</a>
      </footer>
    </body>
  </html>;
}

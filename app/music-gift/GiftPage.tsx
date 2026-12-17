import { readFileSync } from "node:fs";
import { SiteHeader } from "@/components/site/SiteChrome";
import { recipeStyles } from "@/components/native/recipe-styles";
import { stylesheetHref } from "@/lib/static-assets";
import { siteConfig } from "@/lib/site-config";
import Gift from "./Gift";
import "./gift.css";

export default function GiftPage({birthday}: {birthday?: "mom" | "anyone"}) {
  const css = readFileSync("app/music-gift/letter.css", "utf8");
  const js = readFileSync("app/music-gift/letter.js", "utf8");
  const cover = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(readFileSync("public/music-gift/cover.svg", "utf8"));
  return <html lang="en-US">
    <head><link rel="stylesheet" href={stylesheetHref(recipeStyles)} /></head>
    <body data-composition="native-authored" className="gift-page">
      <SiteHeader config={siteConfig} currentPath="/music-gift/" />
      <Gift birthday={birthday} css={css} js={js} cover={cover} />
      <footer className="gift-footer shell">
        <a href="https://voicetosong.org/">Voicetosong</a>
        {birthday && <a href="/music-gift/">All music gifts</a>}
        {birthday === "anyone" && <a href="/birthday-song-for-mom/">Birthday song for Mom</a>}
        {birthday === "mom" && <a href="/personalized-birthday-song/">Personalized birthday song</a>}
        <a href="/birthday-song-lyrics/">Birthday lyric ideas</a>
        <a href="/privacy/">Privacy</a><a href="/terms/">Terms</a><a href="/contact/">Help</a>
      </footer>
    </body>
  </html>;
}

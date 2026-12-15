import type { Metadata } from "next";
import { SiteHeader } from "@/components/site/SiteChrome";
import { siteConfig, isPreviewDeployment } from "@/lib/site-config";
import "../globals.css";

export const metadata: Metadata = {
  title: "Product demos | Voicetosong",
  description:
    "Watch a short recorded walkthrough of building a Music Gift on voicetosong.org. English captions, hosted on our own site, and the video loads only after you press play.",
  alternates: { canonical: "https://voicetosong.org/demos/" },
  robots: { index: !isPreviewDeployment(), follow: true },
};

// Click-to-play demo player. Each <video> ships inside a closed <details>
// with preload="none", so no video bytes are fetched on page load and the
// cover image stays lazy. The toggle script starts playback inside the same
// user gesture; if scripts are blocked, the visitor presses play on the
// native controls. No autoplay, and nothing loads until the click.
const demoCss = `
.demo-page{padding-bottom:72px}
.demo-hero{max-width:64ch}
.demo-list{list-style:none;margin:30px 0 0;padding:0;display:grid;gap:40px}
.demo-card{margin:0}
.demo-card summary{display:grid;gap:12px;cursor:pointer;list-style:none}
.demo-card summary::-webkit-details-marker{display:none}
.demo-card summary:focus-visible{outline:3px solid var(--accent);outline-offset:3px;border-radius:16px}
.demo-cover{position:relative;display:block;border-radius:16px;overflow:hidden;border:1px solid var(--line);background:#10263d}
.demo-cover img{display:block;width:100%;height:auto}
.demo-play{position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);display:inline-flex;align-items:center;gap:8px;min-height:44px;padding:10px 22px;border-radius:999px;background:rgba(13,31,51,.85);color:#fff;font-weight:600}
.demo-card[open] .demo-play{display:none}
.demo-video{display:block;width:100%;height:auto;border-radius:16px;border:1px solid var(--line);background:#000}
.demo-meta{display:grid;gap:4px;max-width:70ch;font-size:15px;line-height:1.5;color:var(--muted)}
.demo-meta strong{font-size:18px;color:var(--text)}
.demo-cta{margin:26px 0 0}
.demo-footnote{margin:40px 0 0;max-width:66ch;font-size:14px;line-height:1.6;color:var(--muted)}
`;

const demoScript = `(function(){
  var box=document.getElementById('demo-music-gift');
  if(!box)return;
  var video=box.querySelector('video');
  if(!video)return;
  box.addEventListener('toggle',function(){
    if(box.open){var p=video.play();if(p&&p.catch)p.catch(function(){});}
    else if(!video.paused){video.pause();}
  });
})();`;

export default function DemosPage() {
  return <main id="main" className="shell demo-page">
    <style dangerouslySetInnerHTML={{ __html: demoCss }} />
    <header className="page-hero">
      <h1>Product demos</h1>
      <p className="demo-hero">Short recorded walkthroughs, captioned in English and hosted here on voicetosong.org. Nothing loads until you press play, so the rest of the site stays fast.</p>
    </header>
    <ol className="demo-list">
      <li>
        <details id="demo-music-gift" className="demo-card">
          <summary>
            <span className="demo-cover">
              <img src="/demos/music-gift.jpg" alt="Cover of the Music Gift demo video" loading="lazy" decoding="async" />
              <span className="demo-play" aria-hidden="true">▶ Play demo</span>
            </span>
            <span className="demo-meta">
              <strong>Music Gift — build a song gift</strong>
              <span>About one minute · English captions · recorded with our own demo data: no real customer information, no keys, and no payment is taken.</span>
            </span>
          </summary>
          <video className="demo-video" controls preload="none" playsInline poster="/demos/music-gift.jpg" aria-label="Recorded Music Gift demo with English captions">
            <source src="/demos/music-gift.mp4" type="video/mp4" />
            <track src="/demos/music-gift-demo.en.vtt" kind="subtitles" srcLang="en" label="English" default />
            Your browser can’t play embedded video. <a href="/demos/music-gift.mp4">Download the demo (MP4)</a>.
          </video>
        </details>
        <p className="demo-cta"><a href="/music-gift/">Make your own Music Gift →</a></p>
      </li>
    </ol>
    <p className="demo-footnote">Every demo is recorded on our own pages using placeholder stories and songs. Demos never show real customer information, credentials, or a completed payment.</p>
    <script dangerouslySetInnerHTML={{ __html: demoScript }} />
  </main>;
}

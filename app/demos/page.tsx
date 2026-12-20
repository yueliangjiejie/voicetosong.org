import ClipComparison from "./ClipComparison";
import { SiteHeader, SiteFooter } from "@/components/site/SiteChrome";
import { siteConfig, isPreviewDeployment } from "@/lib/site-config";
import { recipeStyles } from "@/components/native/recipe-styles";
import { stylesheetHref } from "@/lib/static-assets";
import "./demos.css";

export const metadata = {
  title: "Product demos | Voicetosong",
  description: "Watch a voice recording become a song, or turn a birthday memory into a Music Gift. Both walkthroughs include English captions and audio.",
  alternates: {canonical:"https://voicetosong.org/demos/"},
  robots: {index: !isPreviewDeployment(), follow: true},
};

const demos = [
  {id:"voice-to-song",title:"Turn a voice recording into a song",duration:"0:25",text:"Hear an eight-second recording with a pop backing track.",href:"/#take",action:"Record your voice"},
  {id:"music-gift",title:"Make a birthday song for Mom",duration:"0:34",text:"See how a walk in the rain becomes a verse, then listen to the AI vocal preview.",href:"/music-gift/",action:"Create a Music Gift"},
];

export default function DemosPage() {
  return <html lang="en-US">
    <head><link rel="stylesheet" href={stylesheetHref(recipeStyles)} /></head>
    <body data-composition="native-authored">
      <SiteHeader config={siteConfig} currentPath="/demos/"/>
      <main id="main" className="effects-hero demo-page">
        <div className="shell effects-hero-inner">
          <p className="effects-eyebrow">Product demos · English captions</p>
          <h1>Hear how it works</h1>
          <ClipComparison />
          <ol className="demo-list">{demos.map(d=><li key={d.id}>
            <video className="demo-video" controls playsInline preload="none" aria-label={d.title}
              poster={"/demos/"+d.id+".jpg"} src={"/demos/"+d.id+".mp4"}>
              <track kind="captions" src={"/demos/"+d.id+".en.vtt"} srcLang="en" label="English"/>
            </video>
            <h2>{d.title}</h2>
            <p>{d.duration} · {d.text}</p>
            <a className="quiet-link" href={d.href}>{d.action} →</a>
          </li>)}</ol>
          <p className="demo-footnote">Recorded with a sample voice and a fictional story. Generation waits are shortened.</p>
        </div>
      </main>
      <SiteFooter config={siteConfig}/>
    </body>
  </html>;
}

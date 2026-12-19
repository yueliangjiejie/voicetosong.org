import { readFileSync } from "node:fs";
import { SiteHeader } from "@/components/site/SiteChrome";
import { recipeStyles } from "@/components/native/recipe-styles";
import { stylesheetHref } from "@/lib/static-assets";
import { siteConfig } from "@/lib/site-config";
import Gift from "./Gift";
import "./gift.css";

function ChristmasAnswers() {
  return <div className="mg-answers">
    <section>
      <h2>First, the answer: three steps to turn a memory into a Christmas song</h2>
      <p>If you came looking for an ai christmas song generator, the whole idea fits in three steps — and you can try all of them without an account:</p>
      <ol>
        <li><strong>Tell one memory.</strong> Answer a few questions about your Christmas moment, and the writer turns them into verse lyrics you can edit line by line.</li>
        <li><strong>Choose the voice.</strong> Hear an AI singer perform your words in English or Mandarin, record your own voice over the music here in the browser, or use an MP3 you already have.</li>
        <li><strong>Add photos and send.</strong> Wrap the song with your pictures and share it as a christmas song gift that opens on any phone.</li>
      </ol>
    </section>
    <section>
      <h2>Christmas presets: pick a scene, add a name, hear a preview right away</h2>
      <p>Pick who it’s for — Mom, Dad, your child, your partner, a friend — type both names, and choose the scene: decorating the tree together, the stocking that still hangs years later, a snowy walk home, a first Christmas without someone. Add one true detail like “You still hang the paper star I made in second grade,” pick Warm, Tender, Joyful or Nostalgic music, and the player in the tool above sings a preview of your personalized christmas song before you share anything.</p>
    </section>
    <section>
      <h2>A real example: one family memory, complete lyrics</h2>
      <p>This one started from a single remembered line — “Dad read The Night Before Christmas in the same voice every year” — with his card message kept as the chorus, exactly how the tool builds a draft:</p>
      <blockquote className="mg-lyrics">{"Dad, we still remember\nThe worn book you read each Christmas Eve\n'Twas the night before, in your deep voice\nWhile we fought over the flashlight\nMerry Christmas, Dad\nThis year I read it to them\nSame voices, same pause before the sleigh\nSame laugh at the same old line"}</blockquote>
    </section>
    <section>
      <h2>Sending and keeping: a link, a lyric card, photo pages</h2>
      <ul>
        <li><strong>A private link.</strong> Anyone with the link opens a small gift page — the song, your note and your name, on any phone, in any browser.</li>
        <li><strong>A lyric card.</strong> Print a card with your note and a QR code that opens the song, so the gift works on paper too.</li>
        <li><strong>Photo pages.</strong> Add up to six photos and choose which lyric brings each one in; the pictures change as the song plays.</li>
        <li><strong>An offline keepsake.</strong> Download the whole gift as one file that plays without internet — keep it, or attach it to an email.</li>
      </ul>
    </section>
    <section>
      <h2>Common questions</h2>
      <details><summary>Can I share or sell a custom christmas song made here?</summary>
        <p>Every song is generated for you and labeled AI-generated. Sharing it as a personal gift is what the tool is for; the details live on the <a href="/usage-rights/">usage rights</a> page. We don’t clone celebrity or artist voices, and you should only use photos and recordings you have the right to share.</p>
      </details>
      <details><summary>Whose voice sings it?</summary>
        <p>Three choices: an AI singer in English or Mandarin, your own voice recorded over the instrumental in the browser, or an MP3 you already have. You can hear each take, switch between performances, and add a spoken ending in your own voice.</p>
      </details>
      <details><summary>How long is the song?</summary>
        <p>About as long as it takes to sing your lines — the writer keeps lyrics to roughly twelve, and most finished songs run a minute or two. The preview in the tool plays the first fifteen seconds, so you hear your own words before you send anything.</p>
      </details>
    </section>
    <section>
      <h2>Back to the tool: make another version</h2>
      <p>Every name, memory and line stays editable. Change one word, try a different mood, or start a second song for someone else on your list — the tool keeps your draft while you listen. <a href="#gift-question">Make another Christmas version in the tool</a>.</p>
    </section>
  </div>;
}

export default function GiftPage({birthday}: {birthday?: "mom" | "anyone"}) {
  const css = readFileSync("app/music-gift/letter.css", "utf8");
  const js = readFileSync("app/music-gift/letter.js", "utf8");
  const cover = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(readFileSync("public/music-gift/cover.svg", "utf8"));
  return <html lang="en-US">
    <head><link rel="stylesheet" href={stylesheetHref(recipeStyles)} /></head>
    <body data-composition="native-authored" className="gift-page">
      <SiteHeader config={siteConfig} currentPath="/music-gift/" />
      <Gift birthday={birthday} css={css} js={js} cover={cover} />
      {!birthday && <ChristmasAnswers />}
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

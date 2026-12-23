import { isPreviewDeployment } from "@/lib/site-config";
import ChristmasPage from "./ChristmasPage";

export const metadata = {
  title: "AI Christmas Song Generator — Free Personalized Christmas Songs | Voicetosong",
  description:
    "Turn a line you say or sing into a full Christmas song with the free AI Christmas song generator on Voicetosong. Record your voice, pick a style, and send the song as a gift.",
  alternates: { canonical: "https://voicetosong.org/ai-christmas-song-generator/" },
  robots: { index: !isPreviewDeployment(), follow: true },
};

export default function AiChristmasSongGeneratorPage() {
  return <ChristmasPage />;
}

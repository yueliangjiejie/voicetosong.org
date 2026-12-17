import { isPreviewDeployment } from "@/lib/site-config";
import GiftPage from "./GiftPage";

export const metadata = {
  title: "Personalized Music Gift | Voicetosong",
  description: "Send a personalized music gift with a song, photos and a note. Turn a memory into lyrics, then hear an AI singer or record your own voice.",
  alternates: { canonical: "https://voicetosong.org/music-gift/" },
  robots: { index: !isPreviewDeployment(), follow: true },
};

export default function MusicGiftPage() {
  return <GiftPage />;
}

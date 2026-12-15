import { isPreviewDeployment } from "@/lib/site-config";
import GiftPage from "./GiftPage";

export const metadata = {
  title: "Personalized Music Gift | Voicetosong",
  description: "Turn a memory into lyrics, hear an AI singer or record your own voice, then send a music gift with photos and a note.",
  alternates: { canonical: "https://voicetosong.org/music-gift/" },
  robots: { index: !isPreviewDeployment(), follow: true },
};

export default function MusicGiftPage() {
  return <GiftPage />;
}

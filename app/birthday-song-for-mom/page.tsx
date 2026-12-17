import { isPreviewDeployment } from "@/lib/site-config";
import GiftPage from "../music-gift/GiftPage";

export const metadata = {
  title: "Birthday Song for Mom – Make a Song From Your Memories",
  description: "Make a birthday song for Mom with a family memory, a wish and a photo. Edit the lyrics and preview the song before buying.",
  alternates: { canonical: "https://voicetosong.org/birthday-song-for-mom/" },
  robots: { index: !isPreviewDeployment(), follow: true },
};

export default function BirthdayPage() {
  return <GiftPage birthday="mom" />;
}

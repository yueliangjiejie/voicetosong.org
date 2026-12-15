import { isPreviewDeployment } from "@/lib/site-config";
import GiftPage from "../music-gift/GiftPage";

export const metadata = {
  title: "Birthday Song for Mom – Make a Song From Your Memories",
  description: "Write Mom a birthday song with a memory, a wish and a photo. Make it from you or the whole family. Review the lyrics and preview the music before buying.",
  alternates: { canonical: "https://voicetosong.org/birthday-song-for-mom/" },
  robots: { index: !isPreviewDeployment(), follow: true },
};

export default function BirthdayPage() {
  return <GiftPage birthday="mom" />;
}

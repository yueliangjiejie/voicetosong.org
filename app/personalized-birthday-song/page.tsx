import { isPreviewDeployment } from "@/lib/site-config";
import GiftPage from "../music-gift/GiftPage";

export const metadata = {
  title: "Personalized Birthday Song – Add Their Name and Story",
  description: "Create a personalized birthday song with a name, an inside joke and a wish. Edit the lyrics, add photos and preview your gift before you pay.",
  alternates: { canonical: "https://voicetosong.org/personalized-birthday-song/" },
  robots: { index: !isPreviewDeployment(), follow: true },
};

export default function BirthdayPage() {
  return <GiftPage birthday="anyone" />;
}

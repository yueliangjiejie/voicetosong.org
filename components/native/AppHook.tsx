/**
 * The "keep it on your home screen" hook. Four moments in the site offer it
 * (PRD F8 / SEO 3.2): after a song is made, when the free allowance runs out,
 * when a download is triggered, on a shared song page, and in the footer. It is a real install of the site itself (the browser's
 * own Add to Home Screen), not a link to a store listing that does not exist.
 */
type Variant = "result" | "quota" | "share" | "footer" | "download";

const COPY: Record<Variant, { title: string; body: string }> = {
  result: {
    title: "Keep Voicetosong on your phone",
    body: "Add this page to your home screen and your next song is one tap away. iPhone: Share, then Add to Home Screen. Android: menu, then Add to Home screen.",
  },
  quota: {
    title: "The free songs are used up for today",
    body: "Add Voicetosong to your home screen so tomorrow's free song is one tap away. iPhone: Share, then Add to Home Screen. Android: menu, then Add to Home screen.",
  },
  share: {
    title: "Make your own song",
    body: "Add Voicetosong to your home screen and record your first song whenever you like. iPhone: Share, then Add to Home Screen. Android: menu, then Add to Home screen.",
  },
  download: {
    title: "Your song is on its way to your phone",
    body: "Add Voicetosong to your home screen and the next song is one tap away. iPhone: Share, then Add to Home Screen. Android: menu, then Add to Home screen.",
  },
  footer: {
    title: "Add to your home screen",
    body: "Use Voicetosong like an app: iPhone Share, then Add to Home Screen; Android menu, then Add to Home screen.",
  },
};

export function AppHook({ variant }: { variant: Variant }) {
  const copy = COPY[variant];
  return (
    <aside className={`app-hook app-hook--${variant}`} aria-label={copy.title}>
      <p className="app-hook-title">{copy.title}</p>
      <p className="app-hook-body">{copy.body}</p>
    </aside>
  );
}

export default AppHook;

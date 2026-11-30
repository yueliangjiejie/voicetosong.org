import type { Metadata } from "next";
import { recipeStyles } from "@/components/native/recipe-styles";
import { stylesheetHref } from "@/lib/static-assets";
import SharePage from "@/components/native/SharePage";

export const metadata: Metadata = {
  title: "A shared song — Voicetosong",
  description: "Listen to a song made with Voicetosong.",
  robots: { index: false, follow: true },
};

// /s/ is not an authored plan route: PageRenderer (which owns <html>/<head>
// for the plan routes) never renders it, and the root layout deliberately
// returns children bare — so without a document here Next's auto shell has no
// <html> at all. Render the document exactly like app/not-found.tsx does.
export default function Share() {
  return (
    <html lang="en">
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <title>A shared song — Voicetosong</title>
        <meta name="robots" content="noindex, follow" />
        {recipeStyles ? <link rel="stylesheet" href={stylesheetHref(recipeStyles)} /> : null}
      </head>
      <body>
        <SharePage route="/s/" />
      </body>
    </html>
  );
}

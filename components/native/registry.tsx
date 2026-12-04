import type { ComponentType } from "react";

import type { Route, SiteConfig } from "../../lib/site-config";

import type { PageContent } from "../../lib/content";

import HomePage from "./HomePage.tsx";
import GuidePage from "./GuidePage.tsx";
import ContactPage from "./ContactPage.tsx";
import PricingPage from "./PricingPage.tsx";
import DocRoute from "./DocRoute.tsx";
import SharePage from "./SharePage.tsx";
import AudioEffectsPage from "./AudioEffectsPage.tsx";

// AUTO-COMPOSED by the per-route native authoring pass — entries are
// merged per route from each accepted patch; hand edits are overwritten.
// An unregistered route renders the deterministic composition.

export type NativeRouteProps = {
  route: Route;
  content: PageContent;
  config: SiteConfig;
};

export const nativeRoutes: Record<string, ComponentType<NativeRouteProps>> = {
  "/": HomePage,
  "/contact/": ContactPage,
  "/pricing/": PricingPage,
  "/privacy/": DocRoute,
  "/refund-policy/": DocRoute,
  "/share/:id/": SharePage,
  "/terms/": DocRoute,
  "/turn-your-voice-into-a-song/": GuidePage,
  "/ai-song-cover-generator/": GuidePage,
  "/voices/": GuidePage,
  "/usage-rights/": GuidePage,
  "/about/": GuidePage,
  "/sped-up/": ({ content }) => <AudioEffectsPage content={content} mode="sped-up" />,
  "/nightcore/": ({ content }) => <AudioEffectsPage content={content} mode="nightcore" />,
  "/slowed-reverb/": ({ content }) => <AudioEffectsPage content={content} mode="slowed-reverb" />,
  "/change-audio-speed/": ({ content }) => <AudioEffectsPage content={content} mode="speed" />,
  "/change-audio-pitch/": ({ content }) => <AudioEffectsPage content={content} mode="pitch" />,
};


import type { ComponentType } from "react";

import type { Route, SiteConfig } from "../../lib/site-config";

import type { PageContent } from "../../lib/content";

import HomePage from "./HomePage";
import GuidePage from "./GuidePage";
import ContactPage from "./ContactPage";
import PricingPage from "./PricingPage";
import DocRoute from "./DocRoute";
import SharePage from "./SharePage";
import AudioEffectsPage from "./AudioEffectsPage";
import AudioJoinerTool from "./AudioJoinerTool";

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
  "/audio-joiner/": () => <AudioJoinerTool />,
};


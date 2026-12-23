import type { ComponentType } from "react";

import ToolGuide from "./ToolGuide";
import { siteConfig, type Route, type SiteConfig } from "../../lib/site-config";

import type { PageContent } from "../../lib/content";

import HomePage from "./HomePage";
import GuidePage from "./GuidePage";
import ContactPage from "./ContactPage";
import PricingPage from "./PricingPage";
import DocRoute from "./DocRoute";
import SharePage from "./SharePage";
import AudioEffectsPage from "./AudioEffectsPage";
import AudioTrimmerPage from "./AudioTrimmerPage";
import MicTestPage from "./MicTestPage";
import TapBpmPage from "./TapBpmPage";
import AudioToMidiPage from "./AudioToMidiPage";

// AUTO-COMPOSED by the per-route native authoring pass — entries are
// merged per route from each accepted patch; hand edits are overwritten.
// An unregistered route renders the deterministic composition.

export type NativeRouteProps = {
  route: Route;
  content: PageContent;
  config: SiteConfig;
};

export const nativeRoutes: Record<string, ComponentType<NativeRouteProps>> = {
  ...Object.fromEntries(siteConfig.routes.filter(r => r.guideFor).map(r => [r.path, ToolGuide])),
  "/": HomePage,
  "/contact/": ContactPage,
  "/pricing/": PricingPage,
  "/privacy/": DocRoute,
  "/refund-policy/": DocRoute,
  "/share/:id/": SharePage,
  "/terms/": DocRoute,
  "/turn-your-voice-into-a-song/": ({ content, route }) => <HomePage route={route} content={content} memo />,
  "/voice-to-music/": ({ content, route }) => <HomePage route={route} content={content} lead="instrument" />,
  "/humming-to-song/": ({ content, route }) => <HomePage route={route} content={content} lead="humming" />,
  "/speech-to-song/": ({ content, route }) => <HomePage route={route} content={content} lead="speech" />,
  "/ai-song-cover-generator/": GuidePage,
  "/voices/": GuidePage,
  "/usage-rights/": GuidePage,
  "/about/": GuidePage,
  "/sped-up/": ({ content, route }) => <AudioEffectsPage route={route} content={content} mode="sped-up" />,
  "/nightcore/": ({ content, route }) => <AudioEffectsPage route={route} content={content} mode="nightcore" />,
  "/slowed-reverb/": ({ content, route }) => <AudioEffectsPage route={route} content={content} mode="slowed-reverb" />,
  "/change-audio-speed/": ({ content, route }) => <AudioEffectsPage route={route} content={content} mode="speed" />,
  "/key-finder/": ({ content, route }) => <AudioEffectsPage route={route} content={content} mode="key-finder" />,
  "/song-key-changer/": ({ content, route }) => <AudioEffectsPage route={route} content={content} mode="pitch" keyChange />,
  "/audio-trimmer/": AudioTrimmerPage,
  "/mic-test/": MicTestPage,
  "/tap-bpm/": TapBpmPage,
  "/audio-to-midi/": AudioToMidiPage,
  "/change-audio-pitch/": ({ content, route }) => <AudioEffectsPage route={route} content={content} mode="pitch" />,
};


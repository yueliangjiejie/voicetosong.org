// Every word the site's own code writes for a visitor lives here, keyed.
// Pages pass uiStringsFor(language) into client components as props; a client
// component never imports lib/site-config and never writes a literal.

export type UiStrings = {
  // chrome
  skipToContent: string;
  menuOpen: string;
  menuClose: string;
  primaryNavLabel: string;
  headerCta: string;
  footerHeading: string;

  // tool: voice row
  toolTitle: string;
  recordStart: string;
  recordStop: string;
  recordHint: string;
  recordTimerLabel: string;
  dropTitle: string;
  dropHint: string;
  dropSwap: string;
  dropChoose: string;
  voiceReplace: string;
  voicePreview: string;
  voicePause: string;
  micDeniedTitle: string;
  micDeniedBody: string;
  readErrorTitle: string;
  readErrorBody: string;
  takeTooLongTitle: string;
  resumeLostBody: string;
  mixErrorTitle: string;
  mixErrorBody: string;
  takeTooLongBody: string;
  tooLongNote: (limit: number) => string;
  uploadLimit: (limit: string, paid: boolean) => string;
  clipLimit: (length: string, limit: string) => string;

  // tool: controls
  styleLabel: string;
  styleHint: string;
  stylePop: string;
  styleBallad: string;
  styleEdm: string;
  planCodeLabel: string;
  planCodeHint: string;
  planCodePlaceholder: string;

  // tool: primary + progress
  primaryNotReady: string;
  primaryReady: string;
  primaryWorking: string;
  progressLabel: string;
  stageUploaded: string;
  stageBacking: string;
  stageVocals: string;
  stageMixing: string;
  stageDone: string;
  stageLineBacking: string;
  stageLineMixing: string;
  stageLineConverting: string;
  elapsedLine: (seconds: number) => string;

  // tool: result
  resultTitle: string;
  play: string;
  pause: string;
  seekLabel: string;
  downloadLocked: string;
  downloadReady: string;
  downloadPreparing: string;
  shareAction: string;
  shareCopied: string;
  shareFailed: string;
  resetAction: string;
  songOf: (style: string, voice: string) => string;
  ownVoiceShort: string;
  waitBusyTitle: string;
  waitOfflineTitle: string;
  waitLine: (tries: number, waited: string, nextAt: string | null) => string;
  waitRetryNow: string;
  waitRetrying: string;
  offlineLine: (elapsed: string, offline: string) => string;
  usedLine: (style: string, voice: string, source: string) => string;
  idleHint: string;
  needVoice: string;
  needVoiceBody: string;
  notConnectedTitle: string;
  notConnectedShort: string;
  notConnectedBody: string;
  maintenanceTitle: string;
  maintenanceBody: string;
  engineLine: string;
  quotaAnonTitle: string;
  quotaAnonBody: (n: number) => string;
  quotaUserTitle: string;
  quotaUserBody: (name: string, n: number) => string;
  quotaUpgrade: string;
  quotaWaitTitle: string;
  quotaWaitBody: string;
  siteCapTitle: string;
  siteCapBody: string;
  providerErrorTitle: string;
  providerErrorBody: string;
  timeoutErrorTitle: string;
  timeoutErrorBody: string;
  retryAction: string;
  allowanceLine: (used: number, limit: number, period: string) => string;

  // download gate
  downloadGateTitle: string;
  downloadGateBody: string;
  downloadGatePlanBad: string;
  downloadGateLocked: string;
  upgradeCta: string;
  pricingLink: string;

  // share page
  shareTitle: string;
  shareSub: (style: string) => string;
  shareCta: string;
  shareDisclaimer: string;

  // billing toggle + plan cards
  billingLegend: string;
  billingMonthly: string;
  billingYearly: string;
  planFree: string;
  planPerMo: string;
  planPerYear: string;
  planStartFree: string;
  planThen: (price: string) => string;
  planSave: (pct: number) => string;
  planGet: (name: string) => string;
  planSoon: string;

  // contact form
  contactOptional: string;
  contactName: string;
  contactEmail: string;
  contactMessage: string;
  contactSend: string;
  contactSending: string;
  contactStatusOk: string;
  contactStatusFail: string;
  contactStatusEmpty: string;
  contactStatusBadEmail: string;
  contactStatusIdle: string;

  // misc
  previewVoiceTitle: string;
  heroImageAlt: string;
  heroImageCaption: string;
  rightsImageAlt: string;
  rightsImageCaption: string;
  stripDaily: string;
  stripLength: string;
  stripPlan: string;
  demoTitle: string;
  demoAction: string;
  demoNote: string;
  demoCredit: string;
  waveVoiceLabel: (s: string) => string;
  moreOptions: string;
  voiceLabel: string;
  voiceOwn: string;
  voiceLibLabel: string;
  voiceLibEmpty: string;
  readingFile: string;
};

const en: UiStrings = {
  skipToContent: "Skip to content",
  menuOpen: "Menu",
  menuClose: "Close menu",
  primaryNavLabel: "Primary",
  headerCta: "Make my song",
  footerHeading: "Site",

  toolTitle: "Voice to song",
  recordStart: "Record your voice",
  recordStop: "Stop recording",
  recordHint: "Sing, hum or speak",
  recordTimerLabel: "Recording",
  dropTitle: "Or drop a voice file here",
  dropHint: "MP3, WAV, M4A, AAC or OGG",
  dropSwap: "Swap the recording",
  dropChoose: "Choose a file",
  voiceReplace: "Replace",
  voicePreview: "Preview voice",
  voicePause: "Pause",
  micDeniedTitle: "Microphone is blocked",
  micDeniedBody: "Allow the microphone in your browser to record, or upload a voice file instead.",
  readErrorTitle: "Could not read that file",
  readErrorBody: "Try an MP3, WAV, M4A, AAC or OGG recording. Very short or silent files cannot be turned into a song.",
  takeTooLongTitle: "This recording is longer than the engine can take",
  resumeLostBody:
    "Your song was not finished on the server. Start again with the same recording: it takes about a minute.",
  takeTooLongBody:
    "After decoding, this file runs past the length limit for a solo voice take (28 seconds), so no song was started. Trim the recording to 28 seconds or less and upload it again; a shorter file size alone does not help, the decoded length is what counts.",
  mixErrorTitle: "The voice and the backing did not line up",
  mixErrorBody:
    "Your voice take and the generated backing could not be mixed cleanly. Measured on this take:",
  tooLongNote: (limit: number) =>
    `That recording is longer than ${limit} seconds, so the arrangement uses its first ${limit} seconds.`,
  uploadLimit: (limit: string, paid: boolean) =>
    paid ? `Up to ${limit} per take on your plan.` : `Up to ${limit} per take on the free plan.`,
  clipLimit: (length: string, limit: string) => `Your clip: ${length} of ${limit} per take.`,

  styleLabel: "Pick a style",
  styleHint: "The backing track follows this choice",
  stylePop: "Pop",
  styleBallad: "Ballad",
  styleEdm: "EDM",
  planCodeLabel: "Plan code (optional)",
  planCodeHint: "From your plan email. It unlocks the MP3 download.",
  planCodePlaceholder: "From your plan email",

  primaryNotReady: "Make my song",
  primaryReady: "Make my song",
  primaryWorking: "Making your song…",
  progressLabel: "Making your song",
  stageUploaded: "Voice uploaded",
  stageBacking: "Backing track",
  stageVocals: "Vocals ready",
  stageMixing: "Mixing",
  stageDone: "Song complete",
  stageLineBacking: "Writing a backing track up to 30 seconds long in your style.",
  stageLineMixing: "Laying your voice over the backing track.",
  stageLineConverting: "Singing it in your chosen voice.",
  elapsedLine: (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")} so far`,

  resultTitle: "Your song",
  play: "Play",
  pause: "Pause",
  seekLabel: "Seek in the song",
  downloadLocked: "Download MP3",
  downloadReady: "Download MP3",
  downloadPreparing: "Preparing download…",
  shareAction: "Copy share link",
  shareCopied: "Share link copied",
  shareFailed: "Could not copy. Select the link and copy it.",
  resetAction: "Make another song",
  songOf: (style: string, voice: string) => `${style} song, sung in ${voice}`,
  waitBusyTitle: "The song studio is full",
  waitOfflineTitle: "The song studio can't be reached",
  waitLine: (tries: number, waited: string, nextAt: string | null) => {
    const next = nextAt ? Math.max(0, Math.round((Date.parse(nextAt) - Date.now()) / 1000)) : 0;
    return `Queued ${waited}, try ${tries}. Your take is kept and this page tries again by itself${next > 0 ? ` in about ${next} seconds` : " now"}${tries > 1 ? ", and every 20 seconds after that" : ""}. After 9 minutes without an answer the job stops and your free song is not spent.`;
  },
  waitRetryNow: "Try again now",
  waitRetrying: "Asking the studio now…",
  offlineLine: (elapsed: string, offline: string) =>
    `The site can't be reached right now (offline for ${offline}). Your song is kept on the server; this page keeps trying for 90 seconds more before it stops.`,
  usedLine: (style: string, voice: string, source: string) =>
    source === "voice library" ? `${style}, sung in the ${voice} voice from the voice library.` : `${style}, sung in ${voice}.`,
  ownVoiceShort: "your own voice",

  idleHint: "Your song clip plays here: your recording mixed with the arrangement.",
  needVoice: "No voice yet. Record or upload yours to start.",
  needVoiceBody: "Record a line below, or drop a voice file, then press Make my song.",
  notConnectedTitle: "Arrangement engine in maintenance",
  notConnectedShort:
    "the arrangement studio is offline for maintenance, so no song can be made right now. Your take stays on this device.",
  notConnectedBody:
    "The arrangement studio is temporarily unavailable for maintenance. Nothing is charged or spent: your daily free song is still yours, so please try again later.",
  maintenanceTitle: "Arrangement engine in maintenance",
  maintenanceBody:
    "The song arrangement engine is temporarily unavailable, so no new song can be arranged right now. Nothing is charged or spent and your daily free song stays yours; recording and the five sound-effect tools still work. Please try again later.",
  engineLine:
    "Each take is arranged by the song studio, running self-hosted ACE-Step 1.5 Turbo: your short recording guides the arrangement, and your browser mixes the original take with it. Backings are at most 30 seconds long.",
  quotaAnonTitle: "That's today's free song",
  quotaAnonBody: (n: number) => `You've used your ${n} free song for today. It comes back at midnight UTC.`,
  quotaUserTitle: "Monthly songs used up",
  quotaUserBody: (name: string, n: number) => `Your ${name} plan covers ${n} songs a month and they're all used.`,
  quotaUpgrade: "See paid plans",
  quotaWaitTitle: "Allowance resets soon",
  quotaWaitBody: "Your songs come back at midnight UTC.",
  siteCapTitle: "Free songs are resting",
  siteCapBody: "The free queue is full for today. It opens again at midnight UTC, and paid plans have their own lane.",
  providerErrorTitle: "The song didn't finish",
  providerErrorBody: "The music engine returned an error and your allowance wasn't spent. Check your recording (at least a few seconds of voice) and try again.",
  timeoutErrorTitle: "The song took too long",
  timeoutErrorBody: "The music engine did not answer in time, so nothing was charged. Try again in a moment; your recording is still here.",
  retryAction: "Try again",
  allowanceLine: (used: number, limit: number, period: string) =>
    `${limit - used} of ${limit} free ${period === "day" ? "today" : "this month"}`,


  downloadGateTitle: "MP3 downloads are plan-verified",
  downloadGateBody:
    "Listening and sharing are free forever. The MP3 download unlocks when the server verifies your plan: a Creator or Studio subscription, or the plan code from your plan email.",
  downloadGatePlanBad: "That plan code isn't recognised, so the MP3 stays locked. Codes come with a Creator or Studio plan email.",
  downloadGateLocked: "The download needs a verified plan. This song stays playable and shareable either way.",
  upgradeCta: "Upgrade to Creator",
  pricingLink: "See plans",

  shareTitle: "A song made with Voicetosong",
  shareSub: (style: string) => `A ${style.toLowerCase()} song, sung in the maker's own voice.`,
  shareCta: "Make your own song: the first one each day is free",
  shareDisclaimer: "Shared by its maker. Voicetosong only publishes songs people choose to share.",

  billingLegend: "Billing period",
  billingMonthly: "Monthly",
  billingYearly: "Yearly",
  planFree: "$0",
  planPerMo: "/month",
  planPerYear: "/year",
  planStartFree: "Start free",
  planThen: (price) => `then $${price}/month`,
  planSave: (pct) => `save ${pct}%`,
  planGet: (name) => `Get ${name}`,
  planSoon: "Coming soon",
  contactOptional: "optional",
  contactName: "Your name",
  contactEmail: "Your email",
  contactMessage: "Your message",
  contactSend: "Send message",
  contactSending: "Sending…",
  contactStatusOk: "Message saved to our support inbox. For urgent requests, email hello@voicetosong.org.",
  contactStatusFail: "We could not confirm receipt. Retry or email hello@voicetosong.org.",
  contactStatusEmpty: "Write a message before sending.",
  contactStatusBadEmail: "Enter a valid email address so we can reply.",
  contactStatusIdle: "We reply by email.",

  previewVoiceTitle: "Your voice",
  heroImageAlt: "A singer on a dim stage, head bowed, holding a microphone in one hand",
  heroImageCaption: "From a stage take or a phone memo.",
  rightsImageAlt: "A studio condenser microphone on a stand",
  rightsImageCaption: "Your recording is used to make your song, and it is deleted when you ask.",
  stripDaily: "One free song a day, no signup",
  stripLength: "Short takes up to 30 seconds, arranged into a backing track",
  stripPlan: "Listen and share free; the MP3 download is plan-verified",
  demoTitle: "No recording handy?",
  demoAction: "Try a sample voice",
  demoNote: "It uses your one free song for today.",
  demoCredit: "Sample voice: The Gettysburg Address, read for LibriVox (public domain).",
  waveVoiceLabel: (s: string) => `Waveform of the voice, ${s}`,
  moreOptions: "More options",
  voiceLabel: "Sing with",
  voiceOwn: "Your own voice",
  voiceLibLabel: "Voice library (source and licence on each voice)",
  voiceLibEmpty: "Library voices unlock when the studio's engine key is connected.",
  readingFile: "Reading your recording…",
};

const strings: Record<string, UiStrings> = { en };

export function uiStringsFor(language: string): UiStrings {
  const tag = (language || "en").toLowerCase();
  const base = tag.split("-")[0];
  return strings[base] ?? strings.en;
}

export function formatNumber(value: number, language: string, options?: Intl.NumberFormatOptions): string {
  return new Intl.NumberFormat(language || "en", options).format(value);
}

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
  mic: Record<"pending" | "waiting" | "cancelled" | "denied" | "missing" | "busy" | "unsupported" | "failed" | "short", string>;
  cancelMic: string;
  uploadInstead: string;
  stopToUpload: string;
  signInSongs: (count: number) => string;
  estimate: string;
  longerWait: string;
  takeDuration: (seconds: number) => string;
  readErrorTitle: string;
  readErrorBody: string;
  resumeLostBody: string;
  mixErrorTitle: string;
  mixErrorBody: string;
  tooLongNote: (limit: number) => string;
  uploadLimit: (limit: string, mb: number) => string;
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
  stageChecking: string;
  stageRechecking: string;
  stageUploading: string;
  uploadConfirming: string;
  uploadSlow: string;
  uploadInterrupted: string;
  uploadRetry: string;
  playRetry: string;
  mp3Options: string;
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
  waitRenderingTitle: string;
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
  /** Why a run ended without a song, with what to do next, by error code. */
  reason: (code: string) => string;
  allowanceLine: (used: number, limit: number, period: string) => string;

  // download gate
  downloadGateTitle: string;
  downloadGateBody: string;
  downloadGatePlanBad: string;
  downloadGateLocked: string;
  downloadLockedPaid: string;
  downloadRetryBody: string;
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
  readingHint: string;
  uploadBusy: string;
  takeWorkingTitle: string;
  takeWorkingRestored: string;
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
  mic: {
    pending: "Waiting for microphone…",
    cancelled: "Recording canceled. Try again or upload an audio file.",
    waiting: "Choose Allow in your browser. If no prompt appears, check microphone access in site settings.",
    denied: "Microphone access is blocked. Allow it in site settings, then try again or upload a file.",
    missing: "No microphone found. Connect one or upload a voice file.",
    busy: "Your microphone may be in use. Close other recording apps and try again, or upload a file.",
    unsupported: "This browser can’t record here. Open the page in another browser or upload a file.",
    failed: "Couldn’t start recording. Try again or upload a voice file.",
    short: "Record at least one second of voice, then try again.",
  },
  cancelMic: "Cancel",
  uploadInstead: "Upload instead",
  stopToUpload: "Stop recording to upload",
  signInSongs: n => `Sign in for ${n} free songs a month`,
  estimate: "Allow about a minute. Keep this tab open.",
  longerWait: "Still working. Keep this tab open. No need to submit again.",
  takeDuration: s => s < 60 ? `${Math.round(s)} seconds` : `${Math.round(s / 60)} minutes`,
  readErrorTitle: "Could not read that file",
  readErrorBody: "Try an MP3, WAV, M4A, AAC or OGG recording. Very short or silent files cannot be turned into a song.",
  resumeLostBody:
    "Your song was not finished on the server. Start again with the same recording: it takes about a minute.",
  mixErrorTitle: "We couldn’t finish the mix",
  mixErrorBody:
    "Try again to finish the mix. We’ll check your existing song first.",
  tooLongNote: (limit: number) =>
    `That recording is longer than ${Math.round(limit / 60)} minutes, so the song uses its first ${Math.round(limit / 60)} minutes.`,
  uploadLimit: (limit, mb) => `Choose a file up to ${mb} MB, then trim to ${limit}.`,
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
  stageChecking: "Checking connection…",
  stageRechecking: "Rechecking connection… Your recording is safe here.",
  stageUploading: "Sending voice…",
  uploadConfirming: "Waiting for server confirmation…",
  uploadSlow: "Still waiting. Check your connection and keep this tab open.",
  uploadInterrupted: "Couldn’t confirm the upload",
  uploadRetry: "Your recording is still here. Check your connection and try again.",
  playRetry: "Audio couldn’t play. Tap the waveform to try again.",
  mp3Options: "View MP3 plan below",
  stageUploaded: "Voice uploaded",
  stageBacking: "Backing track",
  stageVocals: "Vocals ready",
  stageMixing: "Mixing",
  stageDone: "Song complete",
  stageLineBacking: "Writing the backing track in your style.",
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
  shareAction: "Copy free share link",
  shareCopied: "Share link copied",
  shareFailed: "Could not copy. Select the link and copy it.",
  resetAction: "Make another song",
  songOf: (style: string, voice: string) => `${style} song, sung in ${voice}`,
  waitBusyTitle: "The song studio is full",
  waitOfflineTitle: "The song studio can't be reached",
  waitRenderingTitle: "The song studio is writing your backing track",
  waitLine: (tries: number, waited: string, nextAt: string | null) => {
    const next = nextAt ? Math.max(0, Math.round((Date.parse(nextAt) - Date.now()) / 1000)) : 0;
    return `Queued for ${waited} · attempt ${tries}. We’ll check again${next > 0 ? ` in about ${next} seconds` : " now"}. Your recording is saved. If the song fails, you keep your credit.`;
  },
  waitRetryNow: "Try again now",
  waitRetrying: "Asking the studio now…",
  offlineLine: (elapsed: string, offline: string) =>
    `Connection lost for ${offline}. Keep this tab open. We’ll check the same song again automatically.`,
  usedLine: (style: string, voice: string, source: string) =>
    source === "voice library" ? `${style}, sung in the ${voice} voice from the voice library.` : `${style}, sung in ${voice}.`,
  ownVoiceShort: "your own voice",

  idleHint: "Your finished song plays here.",
  needVoice: "No voice yet. Record or upload yours to start.",
  needVoiceBody: "Record a line below, or drop a voice file, then press Make my song.",
  notConnectedTitle: "Song creation is temporarily offline",
  notConnectedShort:
    "You can record and preview here. Keep this tab open to keep your take.",
  notConnectedBody:
    "Your recording is still in this tab. Keep it open and try again in a few minutes. No credit was used.",
  engineLine:
    "Our self-hosted ACE-Step 1.5 Turbo engine makes the backing. Listen to your mix before sharing.",
  quotaAnonTitle: "You’ve used today’s free song.",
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
  reason: (code: string): string => {
    const why: Record<string, string> = {
      generation_timed_out:
        "The music engine took too long to answer, so this take was not finished. Your allowance was not spent.",
      voice_unavailable:
        "The voice recording could not be read for this run. Record again or upload the file once more.",
      audio_duration_mismatch:
        "The finished song did not match the length of your take, so it was not delivered. Run the same take once more.",
      magenta_trial_duration_limit:
        "This take is longer than the engine accepts right now. Shorten the recording and try again.",
      magenta_http_400:
        "The engine refused this take, most often because the recording is silent or too short. Use a clean take of a few seconds or more.",
      bridge_full:
        "The song engine is busy at the moment. Nothing was spent: try again in about a minute.",
      bridge_offline:
        "The song engine is not answering right now. Nothing was spent: try again in a few minutes.",
      store_failed:
        "The result could not be saved. Nothing was spent: run the same take once more.",
      audio_too_long: "This take is longer than the limit for your plan. Shorten it and try again.",
      upload_too_long: "This upload is longer than the limit for your plan. Shorten it and try again.",
      missing_voice: "No voice recording reached the song engine. Record again or upload the file once more.",
      missing_duration: "The length of your recording could not be measured. Re-save it as MP3 or WAV and try again.",
    };
    return (
      why[code] ??
      "The music engine returned an error and your allowance wasn't spent. Check your recording (at least a few seconds of voice) and try again."
    );
  },
  allowanceLine: (used: number, limit: number, period: string) =>
    `${Math.max(0, limit - used)} ${limit - used === 1 ? "song" : "songs"} left ${period === "day" ? "today" : "this month"}.`,


  downloadGateTitle: "MP3 downloads are plan-verified",
  downloadGateBody:
    "Listening and sharing are free forever. The MP3 download unlocks when the server verifies your plan: a Creator or Studio subscription, or the plan code from your plan email.",
  downloadGatePlanBad: "That plan code isn't recognised, so the MP3 stays locked. Codes come with a Creator or Studio plan email.",
  downloadGateLocked: "The download needs a verified plan. This song stays playable and shareable either way.",
  downloadLockedPaid: "Download MP3 (paid plan)",
  downloadRetryBody: "The download could not start. Check your connection and try again in a moment.",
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
  stripLength: "Takes run up to 28 seconds",
  stripPlan: "Listen and share free; the MP3 download is plan-verified",
  demoTitle: "No recording handy?",
  demoAction: "Load a sample clip",
  demoNote: "Preview the sample free. Making a song uses one song credit.",
  demoCredit: "Sample voice: The Gettysburg Address, read for LibriVox (public domain).",
  waveVoiceLabel: (s: string) => `Waveform of the voice, ${s}`,
  moreOptions: "More options",
  voiceLabel: "Sing with",
  voiceOwn: "Your own voice",
  voiceLibLabel: "Voice library (source and licence on each voice)",
  voiceLibEmpty: "Library voices are not available right now. Record or upload your own voice instead.",
  readingFile: "Reading your recording…",
  readingHint: "Processing your file: reading and checking it…",
  uploadBusy: "Your recording is kept for this song. Preview it below; you can swap it once this run ends.",
  takeWorkingTitle: "Recording locked while your song is being made",
  takeWorkingRestored: "We’re finishing the same song. You can choose a different recording once this run ends.",
};

const pt: UiStrings = {
  ...en,
  recordStart: "Grave sua voz",
  recordStop: "Parar gravação",
  recordTimerLabel: "Gravando",
  mic: {
    pending: "Aguardando o microfone…",
    cancelled: "Gravação cancelada. Tente novamente ou envie um arquivo de áudio.",
    waiting: "Toque em Permitir no navegador. Se o aviso não aparecer, confira o acesso ao microfone nas configurações do site.",
    denied: "Microfone bloqueado. Libere o acesso nas configurações do site e tente de novo ou envie um arquivo.",
    missing: "Nenhum microfone encontrado. Conecte um microfone ou envie um arquivo.",
    busy: "O microfone pode estar em uso. Feche outros apps de gravação e tente de novo ou envie um arquivo.",
    unsupported: "Este navegador não permite gravar aqui. Abra a página em outro navegador ou envie um arquivo.",
    failed: "Não foi possível iniciar a gravação. Tente de novo ou envie um arquivo.",
    short: "Grave pelo menos um segundo de voz e tente de novo.",
  },
  cancelMic: "Cancelar",
  uploadInstead: "Enviar um arquivo",
  stopToUpload: "Pare a gravação para enviar",
  dropTitle: "Ou arraste um áudio aqui",
  dropHint: "MP3, WAV, M4A, AAC ou OGG",
  dropChoose: "Escolher arquivo",
  dropSwap: "Trocar gravação",
  voiceReplace: "Substituir",
  voicePreview: "Ouvir gravação",
  voicePause: "Pausar",
  styleLabel: "Escolha um estilo",
  voiceLabel: "Cantar com",
  voiceOwn: "Sua própria voz",
  primaryReady: "Faça minha música",
  primaryNotReady: "Faça minha música",
  primaryWorking: "Criando sua música…",
  readingFile: "Lendo a gravação…",
  readingHint: "Conferindo o arquivo…",
  takeDuration: s => s < 60 ? `${Math.round(s)} segundos` : `${Math.round(s / 60)} minutos`,
  uploadLimit: (limit, mb) => `Selecione até ${limit} · Arquivos até ${mb} MB`,
  clipLimit: (length, limit) => `Seu áudio tem ${length} de ${limit} permitidos.`,
  moreOptions: "Mais opções",
  idleHint: "Sua música vai aparecer aqui.",
  progressLabel: "Criando sua música",
  waitOfflineTitle: "Sem conexão com o estúdio. Tentaremos novamente.",
  waitBusyTitle: "O estúdio está ocupado. Sua música está na fila.",
  waitRenderingTitle: "Criando o acompanhamento da sua música.",
  waitLine: (_, waited) => `Tempo na fila ${waited}. Vamos verificar o andamento automaticamente.`,
  offlineLine: (_, offline) => `Sem conexão há ${offline}. Mantenha esta aba aberta. Vamos verificar a mesma música automaticamente.`,
  waitRetryNow: "Verificar agora",
  waitRetrying: "Verificando…",
  readErrorTitle: "Não foi possível abrir o áudio",
  readErrorBody: "Tente outro arquivo de áudio com pelo menos um segundo de voz.",
  needVoice: "Adicione sua voz primeiro.",
  needVoiceBody: "Grave ou envie um áudio para começar.",
  demoTitle: "Não tem uma gravação?",
  demoAction: "Usar um exemplo",
  demoNote: "Ouça a amostra grátis. Criar uma música usa um crédito.",
  estimate: "Leva cerca de um minuto. Mantenha esta aba aberta.",
  longerWait: "Ainda estamos trabalhando. Mantenha esta aba aberta. Não precisa enviar de novo.",
  stageChecking: "Verificando a conexão…",
  stageRechecking: "Verificando a conexão de novo… Sua gravação continua aqui.",
  stageUploading: "Enviando áudio…",
  uploadConfirming: "Aguardando confirmação do servidor…",
  uploadSlow: "Ainda aguardando. Confira sua conexão e mantenha esta aba aberta.",
  uploadInterrupted: "Não foi possível confirmar o envio",
  uploadRetry: "A gravação continua aqui. Confira sua conexão e tente de novo.",
  playRetry: "Não foi possível reproduzir o áudio. Toque na onda para tentar de novo.",
  mp3Options: "Ver plano de MP3 abaixo",
  uploadBusy: "Sua gravação foi mantida. Ouça abaixo; você poderá trocar o áudio quando o processo terminar.",
  takeWorkingTitle: "Gravação protegida enquanto a música é criada",
  takeWorkingRestored: "Estamos finalizando a mesma música. Você poderá escolher outra gravação quando o processo terminar.",
  stageUploaded: "Áudio enviado",
  stageBacking: "Acompanhamento",
  stageMixing: "Mixagem",
  stageDone: "Música pronta",
  stageLineBacking: "Criando o acompanhamento.",
  stageLineMixing: "Mixando sua voz com o acompanhamento.",
  elapsedLine: s => `Tempo decorrido ${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`,
  quotaAnonTitle: "Você já usou a música grátis de hoje.",
  quotaAnonBody: () => "A próxima fica disponível à meia-noite UTC.",
  quotaUserTitle: "Você já usou as músicas deste mês.",
  signInSongs: n => `Entre para criar até ${n} músicas grátis por mês`,
  allowanceLine: (used, limit, period) => `${limit - used} de ${limit} disponíveis ${period === "day" ? "hoje" : "neste mês"}`,
  resultTitle: "Sua música",
  play: "Reproduzir",
  pause: "Pausar",
  resetAction: "Criar outra música",
};

const strings: Record<string, UiStrings> = { en, pt };

export function uiStringsFor(language: string): UiStrings {
  const tag = (language || "en").toLowerCase();
  const base = tag.split("-")[0];
  return strings[base] ?? strings.en;
}

export function formatNumber(value: number, language: string, options?: Intl.NumberFormatOptions): string {
  return new Intl.NumberFormat(language || "en", options).format(value);
}

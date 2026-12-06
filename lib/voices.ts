// The site's own voice catalogue (PRD mw-2 / 2.3: own voice by default, plus a
// library whose every entry names its source, its licence class and
// the date that was last checked).
//
// The three built-in voices are synthetic voice styles of unspecified,
// non-real characters: not impersonations of public or comedy figures and not
// recordings of any such person (commit 7300c0e, owner decision 2026-12-07).
// The source and licence class below are this site's own catalogue labels:
// no third-party licence record stands behind them, so the copy never
// promises more than the site's terms grant.
// Voices read from the engine provider's catalogue are appended at run time by
// the backend (/api/generate/voices); their source and licence are only ever
// "subject to the provider's stated terms".
export type VoiceLicenceClass = "own-recording" | "site-terms";

export type VoiceEntry = {
  /** stable id, sent to the engine as `lib:<id>` or used as-is for own voice */
  id: string;
  label: string;
  /** where the voice comes from */
  source: string;
  /** licence class (PRD 2.3): the built-ins are granted only by the site's own terms */
  licenceClass: VoiceLicenceClass;
  /** the licence class in the words a visitor reads */
  licenceLabel: string;
  /** one line on what the voice sounds like */
  note: string;
  /** the date the source and licence were last checked (PRD 2.3) */
  verifiedAt: string;
};

const VERIFIED_AT = "2026-11-30";

export const OWN_VOICE: VoiceEntry = {
  id: "own",
  label: "My own voice",
  source: "Your microphone or your own recording",
  licenceClass: "own-recording",
  licenceLabel: "Own recording",
  note: "Your voice and your responsibility: nothing is licensed from anyone else for it.",
  verifiedAt: VERIFIED_AT,
};

export const BUILTIN_VOICES: VoiceEntry[] = [
  {
    id: "cartoon",
    label: "Cartoon",
    source: "Voicetosong built-in synthetic voice style",
    licenceClass: "site-terms",
    licenceLabel: "Use granted by the Voicetosong terms, plan permitting",
    note: "A squeaky cartoon-character synth: high, rubbery and comic, the voice of a Saturday-morning sidekick.",
    verifiedAt: VERIFIED_AT,
  },
  {
    id: "monster",
    label: "Monster",
    source: "Voicetosong built-in synthetic voice style",
    licenceClass: "site-terms",
    licenceLabel: "Use granted by the Voicetosong terms, plan permitting",
    note: "A growling monster synth: low, gravelly and slow, made for a heavy hook or a joke villain's line.",
    verifiedAt: VERIFIED_AT,
  },
  {
    id: "crooner",
    label: "Crooner",
    source: "Voicetosong built-in synthetic voice style",
    licenceClass: "site-terms",
    licenceLabel: "Use granted by the Voicetosong terms, plan permitting",
    note: "A crooning synth in the old lounge style: smooth, wide vibrato and a wink — a send-up, never an imitation of a named singer.",
    verifiedAt: VERIFIED_AT,
  },
];

export const VOICE_CATALOGUE: VoiceEntry[] = [OWN_VOICE, ...BUILTIN_VOICES];

/** The voice an id from `?voice=` names, or undefined when there is no match. */
export function voiceById(id: string | null | undefined): VoiceEntry | undefined {
  if (!id) return undefined;
  return VOICE_CATALOGUE.find((voice) => voice.id === id);
}

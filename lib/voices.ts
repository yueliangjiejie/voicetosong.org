// The site's own voice catalogue (PRD mw-2 / 2.3: own voice by default, plus a
// licensed library whose every entry names its source, its licence class and
// the date the licence was last checked).
//
// These three synth voices are the site's own built-in styles: they are
// original synth voices, not imitations of a named person, and they are
// royalty-free for any song the tool makes (the licence class below says so
// once, in the licence row). Each note describes what that voice actually
// sounds like, so no two cards tell a visitor the same thing twice.
// Voices read from the connected engine catalogue are appended to this list at
// run time by the tool.
export type VoiceLicenceClass = "own-recording" | "royalty-free-commercial";

export type VoiceEntry = {
  /** stable id, sent to the engine as `lib:<id>` or used as-is for own voice */
  id: string;
  label: string;
  /** where the voice comes from */
  source: string;
  /** licence class (PRD 2.3) */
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
  note: "Your voice, your rights: no permission needed and nothing licensed from anyone else.",
  verifiedAt: VERIFIED_AT,
};

export const BUILTIN_VOICES: VoiceEntry[] = [
  {
    id: "cartoon",
    label: "Cartoon",
    source: "Voicetosong original synth voice",
    licenceClass: "royalty-free-commercial",
    licenceLabel: "Royalty-free, commercial use",
    note: "A squeaky cartoon-character synth: high, rubbery and comic, the voice of a Saturday-morning sidekick.",
    verifiedAt: VERIFIED_AT,
  },
  {
    id: "monster",
    label: "Monster",
    source: "Voicetosong original synth voice",
    licenceClass: "royalty-free-commercial",
    licenceLabel: "Royalty-free, commercial use",
    note: "A growling monster synth: low, gravelly and slow, made for a heavy hook or a joke villain's line.",
    verifiedAt: VERIFIED_AT,
  },
  {
    id: "crooner",
    label: "Parody crooner",
    source: "Voicetosong original synth voice",
    licenceClass: "royalty-free-commercial",
    licenceLabel: "Royalty-free, commercial use",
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

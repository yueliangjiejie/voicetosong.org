// The site's own voice catalogue (PRD mw-2: own voice by default, plus a
// licensed library whose every entry names its source and licence class).
//
// These three synth voices are the site's own built-in styles: they are
// original synth voices, not imitations of a named person, and they are
// royalty-free for any song the tool makes. Voices read from the connected
// engine catalogue are appended to this list at run time by the tool.
export type VoiceEntry = {
  /** stable id, sent to the engine as `lib:<id>` or used as-is for own voice */
  id: string;
  label: string;
  /** where the voice comes from */
  source: string;
  /** licence class in one or two words */
  licence: string;
  /** one line on what the licence allows */
  note: string;
};

export const OWN_VOICE: VoiceEntry = {
  id: "own",
  label: "My own voice",
  source: "Your microphone or your own recording",
  licence: "own recording",
  note: "Your voice, your rights: no permission needed and nothing licensed from anyone else.",
};

export const BUILTIN_VOICES: VoiceEntry[] = [
  {
    id: "cartoon",
    label: "Cartoon",
    source: "Voicetosong built-in synth voice",
    licence: "royalty-free",
    note: "An original synth voice, free to use in any song the tool makes.",
  },
  {
    id: "monster",
    label: "Monster",
    source: "Voicetosong built-in synth voice",
    licence: "royalty-free",
    note: "An original synth voice, free to use in any song the tool makes.",
  },
  {
    id: "crooner",
    label: "Crooner",
    source: "Voicetosong built-in synth voice",
    licence: "royalty-free",
    note: "An original synth style, not an imitation of any named singer.",
  },
];

export const VOICE_CATALOGUE: VoiceEntry[] = [OWN_VOICE, ...BUILTIN_VOICES];

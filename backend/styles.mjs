// The three styles the tool offers, mapped to the instrumental prompts the
// music engine receives. The prompt asks for a backing track with no lead
// vocal: the visitor's own recording is the lead vocal of the finished song.
export const STYLE_PROMPTS = {
  pop: "Upbeat modern pop instrumental backing track: warm drums, bass, bright synth chords and a catchy hook feel. No lead vocals, instrumental only.",
  ballad: "Slow emotional ballad instrumental backing track: piano, warm strings, soft drums. No lead vocals, instrumental only.",
  edm: "Energetic EDM dance instrumental backing track: four-on-the-floor kick, sidechained synths and a big drop feel. No lead vocals, instrumental only.",
};

export const STYLES = Object.keys(STYLE_PROMPTS);

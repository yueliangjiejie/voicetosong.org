"use client";

import { useRef, useState } from "react";

const tracks = [
  ["Original", "voice-8s.wav"],
  ["Pop", "pop.mp3"],
  ["Ballad", "ballad.mp3"],
  ["EDM", "edm.mp3"],
  ["Speech to Song", "speech.wav"],
];

export default function ClipComparison() {
  const player = useRef<HTMLAudioElement>(null);
  const [selected, setSelected] = useState(0);
  const [error, setError] = useState(false);
  const choose = (index: number) => {
    const audio = player.current;
    if (!audio) return;
    setError(false);
    setSelected(index);
    audio.src = "/sounds/sample-" + tracks[index][1];
    audio.play().catch(e => { if (e.name !== "AbortError") setError(true); });
  };

  return <section className="clip-comparison" id="compare" aria-labelledby="compare-title">
    <h2 id="compare-title">One voice, five ways</h2>
    <p>Play the same eight seconds from a public domain LibriVox reading of the Gettysburg Address.</p>
    <div>{tracks.map(([label], index) =>
      <button type="button" key={label} aria-pressed={selected === index} onClick={() => choose(index)}>{label}</button>
    )}</div>
    <audio controls preload="none" ref={player} aria-label={tracks[selected][0]} src="/sounds/sample-voice-8s.wav" />
    {error && <p role="alert">Playback failed. Try the player controls or choose a different version.</p>}
    <p aria-live="polite">{selected === 4
      ? <>Speech to Song changes the pitch. Hear the processed voice alone before adding music. <a href="/speech-to-song/">Try it with your words</a></>
      : <>Pop, Ballad and EDM keep the original voice and timing. Only the backing changes. <a href="/#take">Add music to your voice</a></>}</p>
  </section>;
}

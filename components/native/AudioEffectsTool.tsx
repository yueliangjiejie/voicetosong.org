"use client";

import { useEffect, useRef, useState } from "react";
import { reportEvent } from "@/lib/events";

export type EffectMode = "sped-up" | "nightcore" | "slowed-reverb" | "speed" | "pitch";

const presets = {
  "sped-up": { rate: 1.25, filename: "sped-up", heading: "More pace. More energy.", detail: "Speed and pitch rise together." },
  nightcore: { rate: 1.25, filename: "nightcore", heading: "Faster. Brighter. Higher.", detail: "Speed and pitch rise together, with a light brightness boost." },
  "slowed-reverb": { rate: 0.8, filename: "slowed-reverb", heading: "Slower. Deeper. Wider.", detail: "Speed and pitch fall together, with a soft reverb." },
  speed: { rate: 1, filename: "speed-changed", heading: "Set your own pace.", detail: "This speed control also changes pitch." },
  pitch: { rate: 1, filename: "pitch-changed", heading: "Move the pitch, keep the time.", detail: "The audio length stays approximately the same." },
} as const;

function makeImpulse(context: OfflineAudioContext): AudioBuffer {
  const length = Math.round(context.sampleRate * 2.2);
  const impulse = context.createBuffer(2, length, context.sampleRate);
  for (let channel = 0; channel < 2; channel += 1) {
    const data = impulse.getChannelData(channel);
    for (let i = 0; i < length; i += 1) {
      const fade = Math.pow(1 - i / length, 2.5);
      data[i] = (Math.random() * 2 - 1) * fade;
    }
  }
  return impulse;
}

async function renderEffect(input: AudioBuffer, mode: EffectMode, rate: number): Promise<AudioBuffer> {
  const tail = mode === "slowed-reverb" ? 2.2 : 0;
  const sampleRate = 44100;
  const context = new OfflineAudioContext(2, Math.ceil((input.duration / rate + tail) * sampleRate), sampleRate);
  const source = context.createBufferSource();
  source.buffer = input;
  source.playbackRate.value = rate;

  const color = context.createBiquadFilter();
  if (mode === "nightcore") {
    color.type = "highshelf";
    color.frequency.value = 3500;
    color.gain.value = 2.5;
  } else if (mode === "slowed-reverb") {
    color.type = "lowpass";
    color.frequency.value = 7200;
  } else {
    color.type = "allpass";
  }
  source.connect(color);
  const dry = context.createGain();
  dry.gain.value = mode === "slowed-reverb" ? 0.8 : 0.95;
  color.connect(dry);
  dry.connect(context.destination);

  if (mode === "slowed-reverb") {
    const reverb = context.createConvolver();
    reverb.buffer = makeImpulse(context);
    const wet = context.createGain();
    wet.gain.value = 0.28;
    color.connect(reverb);
    reverb.connect(wet);
    wet.connect(context.destination);
  }
  source.start();
  return context.startRendering();
}

// Overlap-add restores the original duration after playback-rate pitch shifting.
// A shared alignment offset keeps stereo channels in sync.
function restoreDuration(input: AudioBuffer, targetFrames: number): AudioBuffer {
  const output = new AudioBuffer({ length: targetFrames, numberOfChannels: input.numberOfChannels, sampleRate: input.sampleRate });
  const size = 2048;
  const hop = 512;
  const ratio = input.length / targetFrames;
  const sources = Array.from({ length: input.numberOfChannels }, (_, i) => input.getChannelData(i));
  const targets = Array.from({ length: input.numberOfChannels }, (_, i) => output.getChannelData(i));
  const weights = new Float32Array(targetFrames);
  const source = sources[0];
  const target = targets[0];
  for (let outAt = 0; outAt < targetFrames; outAt += hop) {
    const expected = Math.round(outAt * ratio);
    let inAt = expected;
    if (outAt > 0 && outAt + hop < targetFrames) {
      let best = -Infinity;
      const score = (candidate: number) => {
        let dot = 0, inputPower = 0, outputPower = 0;
        for (let i = 64; i < hop; i += 8) {
          const previous = target[outAt + i] / (weights[outAt + i] || 1);
          const next = source[candidate + i] || 0;
          dot += previous * next;
          inputPower += next * next;
          outputPower += previous * previous;
        }
        return dot / Math.sqrt(inputPower * outputPower + 1e-12);
      };
      for (let candidate = Math.max(0, expected - 128); candidate <= Math.min(input.length - hop, expected + 128); candidate += 4) {
        const value = score(candidate);
        if (value > best) { best = value; inAt = candidate; }
      }
      const coarse = inAt;
      for (let candidate = Math.max(0, coarse - 3); candidate <= Math.min(input.length - hop, coarse + 3); candidate += 1) {
        const value = score(candidate);
        if (value > best) { best = value; inAt = candidate; }
      }
    }
    for (let i = 0; i < size && outAt + i < targetFrames; i += 1) {
      const weight = Math.sin(Math.PI * (i + 0.5) / size) ** 2;
      weights[outAt + i] += weight;
      for (let channel = 0; channel < sources.length; channel += 1) {
        targets[channel][outAt + i] += (sources[channel][inAt + i] || 0) * weight;
      }
    }
  }
  for (let i = 0; i < targetFrames; i += 1) {
    if (weights[i] > 0) for (const target of targets) target[i] /= weights[i];
  }
  return output;
}

function pcm16(channel: Float32Array): Int16Array {
  const out = new Int16Array(channel.length);
  for (let i = 0; i < channel.length; i += 1) {
    const value = Math.max(-1, Math.min(1, channel[i]));
    out[i] = value < 0 ? value * 32768 : value * 32767;
  }
  return out;
}

async function encodeMp3(buffer: AudioBuffer, onProgress: (value: number) => void): Promise<Blob> {
  const { Mp3Encoder } = await import("@breezystack/lamejs");
  const encoder = new Mp3Encoder(2, buffer.sampleRate, 128);
  const left = pcm16(buffer.getChannelData(0));
  const right = buffer.numberOfChannels > 1 ? pcm16(buffer.getChannelData(1)) : left;
  const chunks: BlobPart[] = [];
  const block = 1152 * 20;
  for (let i = 0; i < left.length; i += block) {
    const encoded = encoder.encodeBuffer(left.subarray(i, i + block), right.subarray(i, i + block));
    if (encoded.length) chunks.push(new Uint8Array(encoded));
    onProgress(55 + Math.round((i / left.length) * 40));
    if ((i / block) % 4 === 0) await new Promise((resolve) => window.setTimeout(resolve, 0));
  }
  const end = encoder.flush();
  if (end.length) chunks.push(new Uint8Array(end));
  return new Blob(chunks, { type: "audio/mpeg" });
}

export default function AudioEffectsTool({ mode }: { mode: EffectMode }) {
  const [rate, setRate] = useState<number>(presets[mode].rate);
  const [semitones, setSemitones] = useState(0);
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const [resultUrl, setResultUrl] = useState<string | null>(null);
  const [error, setError] = useState("");
  const resultRef = useRef<string | null>(null);

  useEffect(() => () => { if (resultRef.current) URL.revokeObjectURL(resultRef.current); }, []);

  useEffect(() => {
    setRate(presets[mode].rate);
    setSemitones(0);
    if (resultRef.current) URL.revokeObjectURL(resultRef.current);
    resultRef.current = null;
    setResultUrl(null);
  }, [mode]);

  const clearResult = () => {
    if (resultRef.current) URL.revokeObjectURL(resultRef.current);
    resultRef.current = null;
    setResultUrl(null);
    setError("");
  };

  const runEffect = async () => {
    if (!file || busy) return;
    clearResult();
    setBusy(true);
    setProgress(5);
    let context: AudioContext | null = null;
    try {
      context = new AudioContext();
      const decoded = await context.decodeAudioData(await file.arrayBuffer());
      if (decoded.duration > 180) throw new Error("Please use a file under 3 minutes.");
      setProgress(25);
      const rendered = await renderEffect(decoded, mode, mode === "pitch" ? 2 ** (semitones / 12) : rate);
      const result = mode === "pitch" ? restoreDuration(rendered, Math.round(decoded.duration * rendered.sampleRate)) : rendered;
      setProgress(55);
      const mp3 = await encodeMp3(result, setProgress);
      const url = URL.createObjectURL(mp3);
      resultRef.current = url;
      setResultUrl(url);
      setProgress(100);
      reportEvent("audio_effect_render", { mode, seconds: Math.round(decoded.duration) });
    } catch (cause) {
      setError(cause instanceof Error && cause.message.startsWith("Please use")
        ? cause.message : "This browser could not process the file. Try an MP3 or WAV under 3 minutes.");
    } finally {
      if (context) void context.close();
      setBusy(false);
    }
  };

  const pitch = Math.round(12 * Math.log2(rate) * 10) / 10;
  return (
    <section className="effects-tool" aria-label="Audio effects editor">
      <div className="effects-workspace">
        <div className="effects-input">
          <span className="effects-step">01 / YOUR AUDIO</span>
          <h2>Choose a track. Shape the mood.</h2>
          <p>Your audio stays in this browser. Use a recording you own or have permission to edit.</p>
          <input id="effects-file" type="file" accept="audio/*,.mp3,.wav,.m4a,.ogg" disabled={busy}
            onChange={(event) => {
              clearResult();
              const next = event.target.files?.[0] ?? null;
              if (next && next.size > 30_000_000) {
                setFile(null);
                setError("Please use a file under 30 MB.");
              } else {
                setFile(next);
              }
            }} />
          <label className="effects-file-button" htmlFor="effects-file">Choose audio file</label>
          <span className="effects-file-name">{file ? file.name : "MP3, WAV, M4A or OGG · up to 3 minutes / 30 MB"}</span>
        </div>
        <div className="effects-settings">
          <span className="effects-step">02 / SETTINGS</span>
          <h2>{presets[mode].heading}</h2>
          {mode === "speed" ? <>
            <label htmlFor="effects-rate">Speed <strong>{rate.toFixed(2)}×</strong></label>
            <input id="effects-rate" type="range" min="0.5" max="2" step="0.01" value={rate} disabled={busy}
              onChange={(event) => { setRate(Number(event.target.value)); clearResult(); }} />
          </> : mode === "pitch" ? <>
            <label htmlFor="effects-pitch">Pitch <strong>{semitones > 0 ? "+" : ""}{semitones} semitones</strong></label>
            <input id="effects-pitch" type="range" min="-6" max="6" step="1" value={semitones} disabled={busy}
              onChange={(event) => { setSemitones(Number(event.target.value)); clearResult(); }} />
          </> : <p>Preset: {presets[mode].rate.toFixed(2)}× speed.</p>}
          <p>{presets[mode].detail}{mode === "speed" && rate !== 1 ? ` Current pitch change: ${pitch > 0 ? "+" : ""}${pitch} semitones.` : ""}</p>
          <button className="effects-render" type="button" data-tool-primary disabled={!file || busy} onClick={runEffect}>
            {busy ? `Making your version · ${progress}%` : "Make my version"}
          </button>
          {error ? <p className="effects-error" role="alert">{error}</p> : null}
        </div>
      </div>
      <div className="effects-result" aria-live="polite">
        <div>
          <span className="effects-step">03 / LISTEN & KEEP</span>
          <h2>Your version, ready when you are.</h2>
          <p>{resultUrl ? "Listen before downloading your MP3." : "Your finished audio will appear here after processing."}</p>
        </div>
        {resultUrl ? (
          <div className="effects-result-actions">
            <audio controls src={resultUrl} aria-label="Preview edited audio" />
            <a href={resultUrl} download={`${file?.name.replace(/\.[^.]+$/, "") || "audio"}-${presets[mode].filename}.mp3`}
              onClick={() => reportEvent("audio_effect_download", { mode })}>Download MP3</a>
          </div>
        ) : null}
      </div>
    </section>
  );
}

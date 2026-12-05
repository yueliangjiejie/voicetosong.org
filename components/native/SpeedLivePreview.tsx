"use client";
import { useEffect, useRef, useState } from 'react';
import { createSpeedNode, speedSemitones, type StretchNode } from '@/lib/audio/speed-engine';

const clock = (t: number) => `${Math.floor(Math.max(0, t) / 60)}:${String(Math.floor(Math.max(0, t) % 60)).padStart(2, '0')}`;
export default function SpeedLivePreview({ buffer, sourceUrl, rate, keepPitch, start, end, peaks, busy, pitch, loop = false }: {
  buffer: AudioBuffer; sourceUrl: string; rate: number; keepPitch: boolean; start: number; end: number; peaks: number[]; busy: boolean; pitch?: number; loop?: boolean;
}) {
  const [playing, setPlaying] = useState(false);
  const [loading, setLoading] = useState(false);
  const [position, setPosition] = useState(0);
  const [error, setError] = useState('');
  const player = useRef<{ context: AudioContext; node: StretchNode } | null>(null);
  const original = useRef<HTMLAudioElement | null>(null);
  const playingRef = useRef(false);
  const positionRef = useRef(0);
  const shift = pitch ?? speedSemitones(rate, keepPitch);
  const latest = useRef({ rate, keepPitch, start, end, shift, loop });
  latest.current = { rate, keepPitch, start, end, shift, loop };
  const active = useRef(true);
  const playRequest = useRef(0);
  useEffect(() => {
    active.current = true;
    return () => { active.current = false; const p = player.current; player.current = null; if (p) { p.node.disconnect(); p.node.port.close(); void p.context.close(); } };
  }, [buffer]);
  const stop = () => {
    playRequest.current++; playingRef.current = false; setPlaying(false);
    const p = player.current;
    if (p && p.context.state !== "closed") void p.node.schedule({ active: false, output: p.context.currentTime });
  };
  const seek = (at: number) => {
    const bounds = latest.current;
    const limit = bounds.end || buffer.duration;
    const next = Math.max(bounds.start, Math.min(limit, at));
    positionRef.current = next; setPosition(next);
    const p = player.current;
    if (p) void p.node.schedule({ input: next, output: p.context.currentTime, active: playingRef.current, rate: bounds.rate, semitones: bounds.shift });
  };
  useEffect(() => {
    const p = player.current;
    if (p) void p.node.schedule({ output: p.context.currentTime, rate, semitones: shift, active: playingRef.current });
  }, [rate, keepPitch, shift]);
  useEffect(() => { stop(); seek(start); }, [start, end]);
  useEffect(() => { if (busy) { stop(); original.current?.pause(); } }, [busy]);
  const toggle = async () => {
    if (playingRef.current) { stop(); return; }
    if (loading) return;
    const request = ++playRequest.current;
    original.current?.pause(); setLoading(true); setError('');
    try {
      if (!player.current) {
        const context = new AudioContext({ sampleRate: buffer.sampleRate });
        // Resume during this user gesture, before awaiting the worklet loader.
        await context.resume();
        let node: StretchNode;
        try { node = await createSpeedNode(context); } catch (e) { await context.close(); throw e; }
        if (!active.current) { node.port.close(); await context.close(); return; }
        player.current = { context, node };
        node.onprocessorerror = () => { stop(); setLoading(false); if (active.current) setError('The local audio processor stopped. Reload the page before trying again.'); };
        await node.addBuffers([buffer.getChannelData(0).slice(), buffer.getChannelData(Math.min(1, buffer.numberOfChannels - 1)).slice()]);
        if (!active.current) return;
        node.connect(context.destination);
        await node.setUpdateInterval(0.05, time => {
          if (!active.current || !playingRef.current) return;
          const limit = latest.current.end || buffer.duration;
          const at = Math.max(latest.current.start, Math.min(limit, time));
          positionRef.current = at; setPosition(at);
          if (time >= limit) { if (latest.current.loop) seek(latest.current.start); else stop(); }
        });
        player.current = { context, node };
      }
      if (!active.current || request !== playRequest.current) return;
      const p = player.current!; await p.context.resume();
      const bounds = latest.current;
      const limit = bounds.end || buffer.duration;
      const at = positionRef.current >= limit ? bounds.start : Math.max(bounds.start, positionRef.current);
      // Ignore old time notifications until the worklet acknowledges the new position.
      playingRef.current = false;
      await p.node.schedule({ output: p.context.currentTime, input: at, active: true, rate: bounds.rate, semitones: bounds.shift });
      if (!active.current || request !== playRequest.current) {
        if (active.current) void p.node.schedule({ active: false, output: p.context.currentTime });
        return;
      }
      playingRef.current = true; setPlaying(true);
    } catch (e) { stop(); if (active.current) setError(e instanceof Error ? e.message : 'Could not start the local speed engine.'); }
    finally { if (active.current) setLoading(false); }
  };
  return <div className="speed-preview">
    <div className="effects-preview-heading"><strong>Live preview</strong><span>{pitch !== undefined ? `${pitch > 0 ? '+' : ''}${pitch} semitones · Same speed` : `${rate.toFixed(2)}× · ${keepPitch ? 'Keep pitch' : 'Tape mode'}`}</span></div>
    <svg viewBox="0 0 720 96" aria-label="Audio waveform; seek with the playback position slider" role="img" onClick={e => { const r = e.currentTarget.getBoundingClientRect(); seek((e.clientX - r.left) / r.width * buffer.duration); }}>
      <rect x={start / buffer.duration * 720} y="0" width={Math.max(0, ((end || buffer.duration) - start) / buffer.duration * 720)} height="96" fill="#245bff" opacity="0.08" />
      {peaks.map((v, i) => <line key={i} x1={i * 4 + 2} x2={i * 4 + 2} y1={48 - Math.max(1, v * 44)} y2={48 + Math.max(1, v * 44)} style={{ stroke: i / peaks.length <= position / buffer.duration ? '#245bff' : '#b7c9ff' }} />)}
    </svg>
    <button className="speed-play" type="button" onClick={() => void toggle()} disabled={busy || loading}>{loading ? 'Loading local engine…' : playing ? 'Pause preview' : 'Play preview'}</button>
    <label htmlFor="speed-seek">Source position <span>{clock(position)} / {clock(buffer.duration)}</span></label>
    <input id="speed-seek" type="range" min={start} max={end || buffer.duration} step="0.05" value={position} onChange={e => seek(Number(e.target.value))} disabled={busy} />
    <p>{pitch !== undefined ? 'Move the pitch slider while listening. Preview and export use the same engine at the original speed. Large shifts can introduce artifacts.' : 'Move the speed slider or pitch switch while listening. Changes use the same engine as the export. Extreme speeds can introduce artifacts.'}</p>
    {error ? <p role="alert" className="effects-error">{error}</p> : null}
    <details className="speed-original"><summary>Compare original audio · 1×</summary>
    <audio ref={original} controls src={sourceUrl} onPlay={() => { stop(); if (busy) original.current?.pause(); }} aria-label="Original audio at normal speed" />
    <p>The original plays at 1×. Starting either player pauses the other.</p></details>
  </div>;
}

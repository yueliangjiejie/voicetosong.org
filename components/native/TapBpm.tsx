"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { emptyTaps, estimateBpm, IDLE_MS, recordTap, type TapState } from "@/lib/audio/tap-bpm";
import "./tap-bpm.css";

export default function TapBpm() {
  const [state, setState] = useState<TapState>(emptyTaps);
  const [paused, setPaused] = useState(false);
  const current = useRef<TapState>(emptyTaps());
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const tapButton = useRef<HTMLButtonElement>(null);
  const tap = useCallback(() => {
    const next = recordTap(current.current, performance.now());
    if (next === current.current) return;
    current.current = next;
    setPaused(false);
    setState(next);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      // Keep the last number for reading, but the next tap starts a new count.
      setPaused(true);
    }, IDLE_MS);
  }, []);
  const reset = useCallback(() => {
    clearTimeout(timer.current);
    current.current = emptyTaps();
    setState(current.current);
    setPaused(false);
    tapButton.current?.focus();
  }, []);

  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (e.code !== "Space" || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
      const target = e.target;
      if (target instanceof HTMLElement && target !== tapButton.current &&
          (target.isContentEditable || target.closest("button,a,input,textarea,select,[role=button],[role=textbox]"))) return;
      e.preventDefault();
      if (!e.repeat) tap();
    }
    window.addEventListener("keydown", key);
    return () => {
      window.removeEventListener("keydown", key);
      clearTimeout(timer.current);
    };
  }, [tap]);

  const estimate = estimateBpm(state.intervals);
  const bpm = estimate ? estimate.bpm.toFixed(1) : "—";
  return <div className="tap-bpm" id="tap-tool" aria-label="Tap tempo calculator">
    <div className="tap-bpm-readout">
      <strong data-testid="tap-value">{bpm}</strong><span>BPM</span>
      <p role="status" aria-live="polite">
        {paused ? "Paused. Tap again to start a fresh count." :
          !state.taps ? "Start tapping to calculate the tempo." :
          state.taps < 2 ? "Tap again on the next beat." :
          state.taps < 4 ? "Keep tapping for a steadier estimate." :
          "Tempo estimate from your recent taps."}
      </p>
    </div>
    <div className="tap-bpm-stats"><span>Accepted taps: <b>{state.taps}</b></span>
      <span>Beat interval: <b>{estimate ? Math.round(estimate.intervalMs) + " ms" : "—"}</b></span>
      {estimate && estimate.ignored > 0 && <span>Irregular intervals skipped: <b>{estimate.ignored}</b></span>}
    </div>
    <div className="tap-bpm-controls">
      <button type="button" className="tap-primary" ref={tapButton} onClick={tap}
        onKeyDown={e => {if (e.key === "Enter") {e.preventDefault(); if (!e.repeat) tap();}}}>
        Tap the beat <small>or press Space</small>
      </button>
      <button type="button" className="tap-reset" onClick={reset}>Reset</button>
    </div>
    <p className="tap-bpm-note">Tap once per beat while listening. Range: 30–240 BPM. No microphone or audio upload; timing is calculated on this device.</p>
  </div>;
}

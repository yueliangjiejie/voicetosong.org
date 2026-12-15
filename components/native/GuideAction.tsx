"use client";

import { useState } from "react";
import type { PageCta } from "@/lib/content";
import { reportEvent } from "@/lib/events";

export default function GuideAction({ action, slug }: { action: PageCta; slug: string }) {
  const [bpm, setBpm] = useState("120");
  const [target, setTarget] = useState("96");
  const [duration, setDuration] = useState("180");
  const [speed, setSpeed] = useState("125");
  const tempo = slug === "bpm-speed-calculator";
  const sped = slug === "sped-up-song-calculator";
  const rate = tempo ? Math.round(100 * Number(target) / Number(bpm)) : Number(speed);
  const seconds = Math.round(Number(duration) * 100 / rate);
  const field = (label: string, value: string, set: (v: string) => void, min: number, max: number) =>
    <label>{label}<input type="number" min={min} max={max} step="1" value={value} onChange={e => set(e.target.value)} /></label>;
  const button = (href: string) => <a className="btn btn--primary" href={href}
    onClick={() => reportEvent("guide_to_tool", { tool: href.split(/[?#]/)[0] })}>{action.label}</a>;
  if (!tempo && !sped) return <p className="guide-cta">{button(action.href)}</p>;

  const whole = (v: string, max: number) => Number.isInteger(+v) && +v > 0 && +v <= max;
  const valid = tempo ? whole(bpm, 999) && whole(target, 999) && +target >= +bpm / 2 && +target <= +bpm * 2 :
    (!bpm || whole(bpm, 999)) && whole(duration, 86400) && whole(speed, 150) && rate >= 105;
  return <div className="guide-calc">
    <div className="guide-fields">
      {sped && field("Length in seconds", duration, setDuration, 1, 86400)}
      {field(tempo ? "Original BPM" : "BPM (optional)", bpm, setBpm, 1, 999)}
      {tempo ? field("Target BPM", target, setTarget, 1, 999) : field("Speed (%)", speed, setSpeed, 105, 150)}
    </div>
    <output aria-live="polite">{valid ? <>
      {tempo ? rate + "% speed · Keep pitch on" :
        Math.floor(seconds / 60) + ":" + String(seconds % 60).padStart(2, "0") + " · +" + (12 * Math.log2(rate / 100)).toFixed(2) + " semitones"}
      {bpm && " · " + Number((+bpm * rate / 100).toFixed(2)) + " BPM"}
    </> : tempo ? "Use whole BPM from 1 to 999. Target must be 0.5–2× the original." :
      "Enter whole seconds (1–86,400), speed (105–150%) and optional BPM (1–999)."}</output>
    {valid && button(action.href.split("?")[0] + "?rate=" + rate + "#editor")}
  </div>;
}

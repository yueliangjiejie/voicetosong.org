"use client";
import { useEffect, useState } from "react";
import { localStore, type SavedPreset, type LibraryItem, type EffectSettings } from "@/lib/audio/local-store";

import { AUDIO_PRO_PREVIEW } from "@/lib/audio/pro-policy.mjs";
import { parsePresetFile, presetFile } from "@/lib/audio/preset-file";

export default function AudioLocalLibrary({ mode, settings, apply, result, advanced = true }: {
  advanced?: boolean; mode: string; settings: EffectSettings; apply: (settings: EffectSettings) => void; result: Omit<LibraryItem, "id" | "version" | "createdAt"> | null;
}) {
  const [presets, setPresets] = useState<SavedPreset[]>([]);
  const [items, setItems] = useState<LibraryItem[]>([]);
  const [name, setName] = useState("");
  const [message, setMessage] = useState("");
  const [playing, setPlaying] = useState<string | null>(null);
  const [estimate, setEstimate] = useState("");
  const refresh = async () => {
    const [p, l] = await Promise.all([localStore<SavedPreset>("presets", "list"), localStore<LibraryItem>("library", "list")]);
    setPresets(p.filter(item => item.mode === mode)); setItems(l.sort((a, b) => b.createdAt - a.createdAt));
    const quota = await navigator.storage?.estimate?.();
    setEstimate(quota?.usage !== undefined ? `Browser origin storage: ${(quota.usage / 1048576).toFixed(1)} MB used.` : "");
  };
  useEffect(() => { void refresh().catch(e => setMessage(e.message)); }, [mode]);
  useEffect(() => () => { if (playing) URL.revokeObjectURL(playing); }, [playing]);
  const action = async (work: () => Promise<unknown>, success: string) => {
    try { await work(); await refresh(); setMessage(success); } catch (e) { setMessage(e instanceof Error ? e.message : "Browser storage failed."); }
  };
  const download = (item: LibraryItem) => {
    const url = URL.createObjectURL(item.blob); const a = document.createElement("a"); a.href = url; a.download = item.name; a.click(); setTimeout(() => URL.revokeObjectURL(url), 30000);
  };
  return <section className="audio-local-panel" aria-label="Presets and local audio library">
    <h2>Keep your sound</h2><p>{AUDIO_PRO_PREVIEW ? "Free preview of new features. " : ""}Saved only in this browser. Clearing browser data removes saved audio and presets; keep a downloaded copy.</p>
    <h3>Effect presets</h3>
    <label htmlFor="preset-name">Preset name</label>
    <input id="preset-name" maxLength={80} value={name} onChange={e => setName(e.target.value)} />
    <button type="button" disabled={!advanced || !name.trim()} onClick={() => void action(async () => {
      const record: SavedPreset = { id: crypto.randomUUID(), version: 1, mode, name: name.trim(), settings, isDefault: false };
      await localStore("presets", "put", record); setName("");
    }, "Preset saved.")}>Save current settings</button>
    <label htmlFor="preset-import">Import preset JSON (this tool only)</label>
    <input id="preset-import" disabled={!advanced} type="file" accept=".json,application/json" onChange={e => {
      const file = e.target.files?.[0]; e.target.value = "";
      if (!file || !advanced) return;
      void action(async () => {
        if (file.size > 32000) throw new Error("Preset files must be under 32 KB.");
        const imported = parsePresetFile(await file.text(), mode);
        await localStore("presets", "put", { ...imported, id: crypto.randomUUID(), version: 1, mode, isDefault: false });
      }, "Preset imported. Apply it to hear the settings.");
    }} />
    <p>Preset files contain settings only, never your audio. Import does not replace existing presets.</p>
    <ul>{presets.map(preset => <li key={preset.id}>
      <strong>{preset.name}{preset.isDefault ? " · default" : ""}</strong>
      <button type="button" disabled={!advanced} onClick={() => { if (advanced) apply(preset.settings); }}>Apply</button>
      <button type="button" onClick={() => {
        const url = URL.createObjectURL(new Blob([presetFile(mode, preset.name, preset.settings)], { type: "application/json" }));
        const link = document.createElement("a"); link.href = url; link.download = `voicetosong-${mode}-preset.json`; link.click(); setTimeout(() => URL.revokeObjectURL(url), 30000);
      }}>Export JSON</button>
      <button type="button" disabled={!advanced} onClick={() => { const value = window.prompt("Rename preset", preset.name); if (value?.trim()) void action(() => localStore("presets", "put", { ...preset, name: value.trim().slice(0, 80) }), "Preset renamed."); }}>Rename</button>
      <button type="button" disabled={!advanced} onClick={() => void action(async () => {
        for (const p of presets) await localStore("presets", "put", { ...p, isDefault: p.id === preset.id });
      }, "Default saved for this tool.")}>Use as default</button>
      <button type="button" onClick={() => void action(() => localStore("presets", "delete", preset.id), "Preset deleted.")}>Delete</button>
    </li>)}</ul>
    <h3>Audio library on this device</h3>
    <p>Save finished audio and its settings for replay and download. To edit again, select your original file. {estimate}</p>
    <button type="button" disabled={!advanced || !result} onClick={() => void action(() => localStore("library", "put", { ...result!, id: crypto.randomUUID(), version: 1, createdAt: Date.now() }), "Finished audio saved on this device.")}>Save finished audio</button>
    {playing ? <audio controls src={playing} aria-label="Play library audio" /> : null}
    <ul>{items.map(item => <li key={item.id}><strong>{item.name}</strong><span>{item.mode} · {(item.blob.size / 1048576).toFixed(1)} MB</span>
      <button type="button" onClick={() => setPlaying(URL.createObjectURL(item.blob))}>Listen</button>
      <button type="button" onClick={() => download(item)}>Download</button>
      <button type="button" onClick={() => void action(() => localStore("library", "delete", item.id), "Audio deleted.")}>Delete</button>
    </li>)}</ul>
    {items.length ? <button type="button" onClick={() => { if (window.confirm("Delete all finished audio saved in this browser? Downloaded files are kept.")) void action(() => localStore("library", "clear"), "Local audio library cleared."); }}>Clear audio library</button> : <p>No saved audio yet.</p>}
    <p role="status">{message}</p>
  </section>;
}

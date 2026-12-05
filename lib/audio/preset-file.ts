import type { EffectSettings } from './local-store';

const modes = ['sped-up', 'nightcore', 'slowed-reverb', 'speed', 'pitch'];
export function parsePresetFile(text: string, mode: string): { name: string; settings: EffectSettings } {
  const data = JSON.parse(text);
  if (!modes.includes(mode) || data?.version !== 1 || data?.kind !== 'voicetosong-preset' || data?.mode !== mode || typeof data?.name !== 'string' || !data.name.trim() || data.name.length > 80) throw new Error('Choose a valid preset for this tool.');
  const v = data.settings;
  const within = (key: string, min: number, max: number) => typeof v?.[key] === 'number' && Number.isFinite(v[key]) && v[key] >= min && v[key] <= max;
  const minRate = mode === 'slowed-reverb' || mode === 'speed' ? 0.5 : mode === 'pitch' ? 1 : 1.05;
  const maxRate = mode === 'slowed-reverb' ? 0.95 : mode === 'speed' ? 2 : mode === 'pitch' ? 1 : 1.5;
  if (!within('rate', minRate, maxRate) || !within('volume', 0, 1) || !within('bass', 0, 6) || !within('room', 0, 0.5) || !within('semitones', -12, 12) || (v.keepPitch !== undefined && typeof v.keepPitch !== 'boolean')) throw new Error('Preset settings are outside this tool’s supported range.');
  return { name: data.name.trim(), settings: { rate: v.rate, volume: v.volume, bass: v.bass, room: v.room, semitones: v.semitones, ...(mode === 'speed' ? { keepPitch: v.keepPitch ?? true } : {}) } };
}
export function presetFile(mode: string, name: string, settings: EffectSettings): string {
  return JSON.stringify({ kind: 'voicetosong-preset', version: 1, mode, name, settings }, null, 2);
}

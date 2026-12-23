// Estimate a steady beat from user-generated timestamps, not an audio recording.
export const MIN_INTERVAL = 250; // 240 BPM
export const MAX_INTERVAL = 2000; // 30 BPM
export const IDLE_MS = 3000;
export const RECENT_INTERVALS = 8;

export type TapState = { last: number | null; intervals: number[]; taps: number };
export function emptyTaps(): TapState {
  return { last: null, intervals: [], taps: 0 };
}

export function recordTap(state: TapState, now: number): TapState {
  if (!Number.isFinite(now)) return state;
  if (state.last === null || now - state.last > MAX_INTERVAL) {
    return { last: now, intervals: [], taps: 1 };
  }
  const interval = now - state.last;
  if (interval < MIN_INTERVAL) return state; // accidental double tap; preserve anchor
  return {
    last: now,
    intervals: [...state.intervals, interval].slice(-RECENT_INTERVALS),
    taps: state.taps + 1,
  };
}

export function estimateBpm(intervals: readonly number[]) {
  const sorted = intervals.filter(x => Number.isFinite(x) && x >= MIN_INTERVAL && x <= MAX_INTERVAL)
    .slice(-RECENT_INTERVALS).sort((a, b) => a - b);
  if (!sorted.length) return null;
  const mid = Math.floor(sorted.length / 2);
  const median = sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
  // A single missed beat or inaccurate tap should not halve/double a stable reading.
  const steady = sorted.length >= 3 ? sorted.filter(x => Math.abs(x - median) <= median * 0.25) : sorted;
  const accepted = steady.length ? steady : sorted;
  const mean = accepted.reduce((a, b) => a + b, 0) / accepted.length;
  return { bpm: 60000 / mean, intervalMs: mean, used: accepted.length, ignored: sorted.length - accepted.length };
}

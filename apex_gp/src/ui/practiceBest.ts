import type { TrackId } from '../sim/factory';

const sessionRecords = new Map<TrackId, number>();
const storageKey = (track: TrackId) => 'rushform.practice.best.v1.' + track;

export function practiceBest(track: TrackId): number {
  let best = sessionRecords.get(track) ?? Infinity;
  try {
    const saved = Number(localStorage.getItem(storageKey(track)));
    if (saved > 0 && Number.isFinite(saved)) best = Math.min(best, saved);
  } catch { /* Session records also work with storage disabled. */ }
  return best;
}

export function recordPracticeLap(track: TrackId, seconds: number): boolean {
  if (!Number.isFinite(seconds) || seconds <= 0 || seconds >= practiceBest(track)) return false;
  sessionRecords.set(track, seconds);
  try { localStorage.setItem(storageKey(track), String(seconds)); } catch { /* Session only. */ }
  return true;
}

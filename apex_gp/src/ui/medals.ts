import { aiLapEstimate } from '../sim/race/weekend';
import type { TrackId } from '../sim/factory';

/** Lap-time medals per circuit, set from the AI's own measured pace so every track is as hard. */
export const MEDALS = ['gold', 'silver', 'bronze'] as const;
export type Medal = (typeof MEDALS)[number];
const FACTOR: Record<Medal, number> = { gold: 1, silver: 1.03, bronze: 1.07 };

export const medalTarget = (track: TrackId, medal: Medal): number => aiLapEstimate(track, 0.97) * FACTOR[medal];

/** The best medal a lap earns, or null. */
export const medalFor = (track: TrackId, seconds: number): Medal | null =>
  Number.isFinite(seconds) ? MEDALS.find((m) => seconds <= medalTarget(track, m)) ?? null : null;

/** The next medal to drive for, or null once gold is won. */
export function nextMedal(track: TrackId, best: number): Medal | null {
  const have = medalFor(track, best);
  return have === null ? 'bronze' : have === 'gold' ? null : MEDALS[MEDALS.indexOf(have) - 1];
}

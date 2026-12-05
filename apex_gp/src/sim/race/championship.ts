import type { TrackId } from '../factory';
import { sanitizeWeekend, type WeekendSettings } from './weekend';

/**
 * Championship: a season of Grand Prix rounds on the race calendar, with points carried over.
 * Pure data and rules (no DOM, no storage); the UI saves it between page loads, because changing
 * track reloads the page.
 */
export interface RoundResult {
  track: TrackId;
  /** Driver codes in finishing order (index 0 = winner). */
  order: string[];
  /** Points scored this round, by driver code. */
  points: Record<string, number>;
}

export interface Championship {
  version: 1;
  /** Weekend settings for every round (laps, opponents, difficulty, grid). */
  settings: WeekendSettings;
  calendar: TrackId[];
  /** Index of the next round to race (= rounds done). */
  round: number;
  results: RoundResult[];
}

export function newChampionship(settings: WeekendSettings, calendar: readonly TrackId[]): Championship {
  if (!calendar.length) throw new Error('championship needs at least one round');
  return { version: 1, settings: { ...settings }, calendar: [...calendar], round: 0, results: [] };
}

export const isComplete = (c: Championship): boolean => c.round >= c.calendar.length;
export const currentTrack = (c: Championship): TrackId | null => isComplete(c) ? null : c.calendar[c.round];

/** Record the current round's result (codes in finishing order, with the points each scored). */
export function recordRound(c: Championship, rows: readonly { code: string; points: number }[]): Championship {
  const track = currentTrack(c);
  if (!track) throw new Error('championship already complete');
  const points: Record<string, number> = {};
  for (const r of rows) points[r.code] = r.points;
  return { ...c, round: c.round + 1, results: [...c.results, { track, order: rows.map((r) => r.code), points }] };
}

export interface Standing { code: string; points: number; wins: number; best: number }

/**
 * Standings: most points first; ties broken by wins, then by best single finish, then code
 * (stable). `best` is the best finishing position (1 = a win).
 */
export function standings(c: Championship): Standing[] {
  const by = new Map<string, Standing>();
  for (const r of c.results) {
    r.order.forEach((code, i) => {
      const s = by.get(code) ?? { code, points: 0, wins: 0, best: Infinity };
      s.points += r.points[code] ?? 0;
      if (i === 0) s.wins++;
      s.best = Math.min(s.best, i + 1);
      by.set(code, s);
    });
  }
  return [...by.values()].sort((a, b) => b.points - a.points || b.wins - a.wins || a.best - b.best || a.code.localeCompare(b.code));
}

/** Validate a stored championship against the tracks that exist; null if unusable. */
export function sanitizeChampionship(raw: unknown, isTrack: (v: unknown) => v is TrackId): Championship | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Partial<Championship>;
  if (r.version !== 1 || !Array.isArray(r.calendar) || !r.calendar.length || !r.calendar.every(isTrack)) return null;
  if (!Number.isInteger(r.round) || (r.round as number) < 0 || (r.round as number) > r.calendar.length) return null;
  if (!Array.isArray(r.results) || r.results.length !== r.round) return null;
  for (const res of r.results) {
    if (!res || !isTrack(res.track) || !Array.isArray(res.order) || typeof res.points !== 'object' || !res.points) return null;
  }
  return { version: 1, settings: sanitizeWeekend(r.settings), calendar: [...r.calendar], round: r.round as number, results: r.results as RoundResult[] };
}

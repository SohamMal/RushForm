import { Rng } from '../math/rng';
import { PENALTY_MODES, type PenaltyMode } from './stewards';
import { AI_DRIVERS, PLAYER_DRIVER, skillFor, type Difficulty, type Driver } from './roster';

/**
 * Race-weekend rules that sit around a Race: who is entered, grid order, AI qualifying times.
 * Pure data and rules; no physics.
 */
export type GridMode = 'qualifying' | 'back' | 'random' | 'pole';
export const GRID_MODES: readonly GridMode[] = ['qualifying', 'back', 'random', 'pole'];

export interface WeekendSettings {
  laps: number;
  opponents: number;
  difficulty: Difficulty;
  grid: GridMode;
  penalties: PenaltyMode;
  /** A formation lap before the start. */
  formation?: boolean;
}

export const LAP_CHOICES = [3, 5, 10, 20] as const;
export const OPPONENT_CHOICES = [3, 5, 9, 19] as const;

export function defaultWeekend(): WeekendSettings {
  return { laps: 5, opponents: 9, difficulty: 'medium', grid: 'qualifying', penalties: 'standard', formation: true };
}

export function sanitizeWeekend(raw: unknown): WeekendSettings {
  const d = defaultWeekend();
  if (!raw || typeof raw !== 'object') return d;
  const r = raw as Record<string, unknown>;
  const pick = <T>(v: unknown, opts: readonly T[], fb: T): T => (opts as readonly unknown[]).includes(v) ? (v as T) : fb;
  return {
    laps: pick(r.laps, LAP_CHOICES, d.laps as 5),
    opponents: pick(r.opponents, OPPONENT_CHOICES, d.opponents as 9),
    difficulty: pick(r.difficulty, ['easy', 'medium', 'hard', 'expert'] as const, d.difficulty),
    grid: pick(r.grid, GRID_MODES, d.grid),
    penalties: pick(r.penalties, PENALTY_MODES, d.penalties),
    formation: typeof r.formation === 'boolean' ? r.formation : true,
  };
}

/** Entry order that spreads a small field across teams: teammate first, then one per team, then the rest. */
const ENTRY_ORDER = ['VAN', 'ILV', 'KAD', 'OKA', 'DUR', 'HAL', 'FEL', 'VAR', 'QUI', 'ARR', 'RES', 'SOR', 'BRA', 'CAS', 'LUN', 'MAR', 'NOV', 'WAL', 'TSA'];

export function entrants(opponents: number): Driver[] {
  const byCode = new Map(AI_DRIVERS.map((d) => [d.code, d]));
  return ENTRY_ORDER.slice(0, Math.min(opponents, ENTRY_ORDER.length)).map((c) => byCode.get(c) as Driver);
}

/**
 * Solo flying-lap times of this AI on each circuit against its pace setting (first: Parco Reale, Monza layout),
 * measured with tools/ai-lap.ts (2026-12-05, 500 Hz, AI assists ABS/TC Medium; second timed lap).
 * Used for AI qualifying times. tests/ai.test.ts re-measures two points to keep this honest.
 */
export const AI_LAP_TABLE: Record<string, { pace: number[]; lap: number[] }> = {
  monza: { pace: [0.72, 0.78, 0.85, 0.9, 0.94, 0.97, 1.0, 1.03], lap: [95.862, 93.296, 91.056, 89.648, 89.112, 88.762, 88.064, 87.818] },
  // Same method, 2026-12-05 (TRACK=<id> npx vite-node tools/ai-lap.ts ...). Above pace ~0.94 the AI is
  // grip-limited on these layouts and gains little; Mexico at 1.03 had one 25 deg slide and lost time.
  mexico: { pace: [0.72, 0.78, 0.85, 0.9, 0.94, 0.97, 1.0, 1.03], lap: [95.218, 92.136, 89.557, 88.582, 88.334, 88.298, 88.264, 88.642] },
  silverstone: { pace: [0.72, 0.78, 0.85, 0.9, 0.94, 0.97, 1.0, 1.03], lap: [118.570, 113.950, 109.656, 107.034, 105.630, 105.490, 105.144, 105.228] },
  sakhir: { pace: [0.72, 0.78, 0.85, 0.9, 0.94, 0.97, 1.0, 1.03], lap: [112.372, 108.546, 105.186, 103.405, 102.473, 102.329, 101.657, 101.424] },
};

export function aiLapEstimate(trackId: string, pace: number): number {
  const t = AI_LAP_TABLE[trackId] ?? AI_LAP_TABLE.monza;
  const { pace: xs, lap: ys } = t;
  if (pace <= xs[0]) return ys[0] + (xs[0] - pace) * 30;
  for (let i = 1; i < xs.length; i++) {
    if (pace <= xs[i]) {
      const u = (pace - xs[i - 1]) / (xs[i] - xs[i - 1]);
      return ys[i - 1] + (ys[i] - ys[i - 1]) * u;
    }
  }
  return ys[ys.length - 1] - (pace - xs[xs.length - 1]) * 8;
}

/** Track limits are a Strict rule: otherwise a lap with all four wheels off still counts. A reset or reversed lap never does. */
export function countsInQualifying(lap: { valid: boolean; broken: boolean }, penalties: PenaltyMode | undefined): boolean {
  return lap.valid || (penalties !== 'strict' && !lap.broken);
}

export interface QualiResult { entry: number; driver: Driver; time: number }

/**
 * Qualifying classification. The player's time is their real best valid lap (NaN = no time: back of
 * the grid). AI times are their measured solo lap at their pace plus a seeded spread that grows
 * as consistency drops (they do not run a simulated session; see docs/AI.md).
 */
export function qualifying(drivers: readonly Driver[], difficulty: Difficulty, seed: number, playerTime: number, trackId = 'monza'): QualiResult[] {
  const rng = new Rng(seed * 7 + 3);
  const res: QualiResult[] = [{ entry: 0, driver: PLAYER_DRIVER, time: playerTime }];
  drivers.forEach((d, i) => {
    const sk = skillFor(d, difficulty, seed);
    const spread = 0.15 + 0.9 * (1 - sk.consistency);
    res.push({ entry: i + 1, driver: d, time: aiLapEstimate(trackId, sk.pace) + rng.range(-0.5, 1) * spread });
  });
  return res.sort((a, b) => (Number.isFinite(a.time) ? a.time : 1e9) - (Number.isFinite(b.time) ? b.time : 1e9));
}

/** Grid order (entry indices, pole first) for a grid mode. */
export function gridOrder(mode: GridMode, drivers: readonly Driver[], difficulty: Difficulty, seed: number, quali?: QualiResult[]): number[] {
  const ai = drivers.map((d, i) => ({ e: i + 1, pace: skillFor(d, difficulty, seed).pace }));
  ai.sort((a, b) => b.pace - a.pace);
  const aiOrder = ai.map((a) => a.e);
  switch (mode) {
    case 'qualifying': return quali ? quali.map((q) => q.entry) : [...aiOrder, 0];
    case 'back': return [...aiOrder, 0];
    case 'pole': return [0, ...aiOrder];
    case 'random': {
      const rng = new Rng(seed * 13 + 5);
      const all = [0, ...aiOrder];
      for (let i = all.length - 1; i > 0; i--) { const j = Math.floor(rng.next() * (i + 1)); [all[i], all[j]] = [all[j], all[i]]; }
      return all;
    }
  }
}

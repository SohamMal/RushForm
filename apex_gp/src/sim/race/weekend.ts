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
const ENTRY_ORDER: readonly Driver[] = [
  ...AI_DRIVERS.filter((d, i) => AI_DRIVERS.findIndex((o) => o.team === d.team) === i),
  ...AI_DRIVERS.filter((d, i) => AI_DRIVERS.findIndex((o) => o.team === d.team) !== i),
];

export function entrants(opponents: number): Driver[] {
  return ENTRY_ORDER.slice(0, Math.min(opponents, ENTRY_ORDER.length));
}

/**
 * Solo flying-lap times of this AI on each circuit against its pace setting (first: Brianza Park, Monza layout),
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
  // Same method, 2026-12-12 (TRACK=<id> npx vite-node tools/ai-lap.ts ...), second timed lap. Where the fastest pace (1.03) left the
  // track (spa, zandvoort: wall contact), the entry is the pace-1.0 lap minus 0.2 s instead of the invalid lap.
  melbourne: { pace: [0.72, 0.78, 0.85, 0.9, 0.94, 0.97, 1.0, 1.03], lap: [111.231, 107.517, 104.119, 102.100, 101.278, 100.888, 100.883, 100.901] },
  montreal: { pace: [0.72, 0.78, 0.85, 0.9, 0.94, 0.97, 1.0, 1.03], lap: [88.264, 85.284, 82.310, 80.930, 79.876, 79.954, 79.872, 80.538] },
  yasmarina: { pace: [0.72, 0.78, 0.85, 0.9, 0.94, 0.97, 1.0, 1.03], lap: [128.574, 125.168, 121.964, 120.580, 119.952, 120.016, 120.468, 120.594] },
  shanghai: { pace: [0.72, 0.78, 0.85, 0.9, 0.94, 0.97, 1.0, 1.03], lap: [117.308, 112.943, 108.609, 106.592, 105.728, 104.642, 105.336, 104.581] },
  sepang: { pace: [0.72, 0.78, 0.85, 0.9, 0.94, 0.97, 1.0, 1.03], lap: [117.268, 112.892, 108.682, 106.691, 105.792, 106.564, 107.734, 107.913] },
  hockenheim: { pace: [0.72, 0.78, 0.85, 0.9, 0.94, 0.97, 1.0, 1.03], lap: [98.150, 94.500, 91.243, 90.032, 88.906, 88.436, 88.670, 88.846] },
  sochi: { pace: [0.72, 0.78, 0.85, 0.9, 0.94, 0.97, 1.0, 1.03], lap: [123.864, 119.310, 114.918, 112.990, 112.430, 112.968, 113.940, 114.222] },
  budapest: { pace: [0.72, 0.78, 0.85, 0.9, 0.94, 0.97, 1.0, 1.03], lap: [101.877, 97.600, 93.688, 91.386, 90.009, 89.408, 89.254, 89.427] },
  catalunya: { pace: [0.72, 0.78, 0.85, 0.9, 0.94, 0.97, 1.0, 1.03], lap: [99.763, 95.623, 91.790, 89.687, 89.158, 88.924, 90.164, 91.340] },
  zandvoort: { pace: [0.72, 0.78, 0.85, 0.9, 0.94, 0.97, 1.0, 1.03], lap: [94.032, 90.028, 86.171, 84.087, 82.680, 81.967, 82.274, 82.074] },
  austin: { pace: [0.72, 0.78, 0.85, 0.9, 0.94, 0.97, 1.0, 1.03], lap: [126.086, 121.738, 117.538, 115.272, 114.212, 113.438, 112.876, 112.548] },
  saopaulo: { pace: [0.72, 0.78, 0.85, 0.9, 0.94, 0.97, 1.0, 1.03], lap: [89.054, 85.308, 81.523, 79.281, 78.084, 79.329, 80.050, 80.618] },
  spielberg: { pace: [0.72, 0.78, 0.85, 0.9, 0.94, 0.97, 1.0, 1.03], lap: [82.359, 79.543, 77.070, 75.655, 74.870, 74.830, 74.940, 76.406] },
  spa: { pace: [0.72, 0.78, 0.85, 0.9, 0.94, 0.97, 1.0, 1.03], lap: [128.646, 123.869, 119.464, 117.293, 116.273, 115.829, 115.656, 115.456] },
  // India universe city circuits, same method, 2026-12-22, second timed lap; no offs or wall hits at any pace.
  mumbai: { pace: [0.72, 0.78, 0.85, 0.9, 0.94, 0.97, 1.0, 1.03], lap: [106.062, 102.140, 98.320, 96.150, 94.657, 94.003, 93.875, 94.233] },
  delhi: { pace: [0.72, 0.78, 0.85, 0.9, 0.94, 0.97, 1.0, 1.03], lap: [71.874, 69.788, 67.858, 67.204, 66.648, 66.510, 67.156, 67.498] },
  sahyadri: { pace: [0.72, 0.78, 0.85, 0.9, 0.94, 0.97, 1.0, 1.03], lap: [120.898, 116.640, 112.336, 110.048, 109.380, 109.282, 109.398, 110.563] },
  jaipur: { pace: [0.72, 0.78, 0.85, 0.9, 0.94, 0.97, 1.0, 1.03], lap: [71.800, 69.827, 67.914, 66.875, 66.286, 66.095, 66.824, 68.004] },
  wonders: { pace: [0.72, 0.78, 0.85, 0.9, 0.94, 0.97, 1.0, 1.03], lap: [134.618, 129.212, 124.058, 121.040, 119.002, 118.619, 118.530, 119.381] }, // the Wonders Ring with the road through Agra
  taj: { pace: [0.72, 0.78, 0.85, 0.9, 0.94, 0.97, 1.0, 1.03], lap: [69.241, 67.476, 65.802, 64.857, 64.283, 64.007, 64.088, 64.480] },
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
export function qualifying(drivers: readonly Driver[], difficulty: Difficulty, seed: number, playerTime: number, trackId = 'monza', lapFraction?: (team: number) => number, player: Driver = PLAYER_DRIVER): QualiResult[] {
  const rng = new Rng(seed * 7 + 3);
  const res: QualiResult[] = [{ entry: 0, driver: player, time: playerTime }];
  drivers.forEach((d, i) => {
    const sk = skillFor(d, difficulty, seed);
    const spread = 0.15 + 0.9 * (1 - sk.consistency);
    res.push({ entry: i + 1, driver: d, time: aiLapEstimate(trackId, sk.pace) * (1 + (lapFraction?.(d.team) ?? 0)) + rng.range(-0.5, 1) * spread });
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

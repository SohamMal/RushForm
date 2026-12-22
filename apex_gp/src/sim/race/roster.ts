import type { AiSkill } from '../ai/aiDriver';
import { Rng } from '../math/rng';

/**
 * Two sets of teams and drivers, picked by WINK_NAMES. The invented set has no link to anyone. The wink set nods
 * to the 2026 season with changed names: that lowers the legal risk but does not remove it (no licence). Set
 * WINK_NAMES to false to ship only invented names. Colours are approximations; no logos, sponsors or likenesses.
 */
export const WINK_NAMES: boolean = true;
export interface Team {
  id: string;
  name: string;
  /** Livery colours (CSS): base body colour, darker shade, accent, stripe/number colour. */
  base: string;
  dark: string;
  accent: string;
  stripe: string;
}

const INVENTED_TEAMS: readonly Team[] = [
  { id: 'apex', name: 'RUSHFORM', base: '#0b2238', dark: '#071728', accent: '#c8f53a', stripe: '#f4f6f2' },
  { id: 'vortex', name: 'VORTEX', base: '#b3121f', dark: '#6e0a12', accent: '#f4f6f2', stripe: '#1a1a1a' },
  { id: 'solaris', name: 'SOLARIS', base: '#e2a21b', dark: '#8a5c08', accent: '#1d1f24', stripe: '#ffffff' },
  { id: 'nordwind', name: 'NORDWIND', base: '#9aa6ae', dark: '#555f66', accent: '#00b3a4', stripe: '#0c1418' },
  { id: 'kairos', name: 'KAIROS', base: '#4b1f7a', dark: '#2a0f47', accent: '#e8c04a', stripe: '#ffffff' },
  { id: 'halcyon', name: 'HALCYON', base: '#5fb8ff', dark: '#2a6fa8', accent: '#ffffff', stripe: '#0d2235' },
  { id: 'ironbark', name: 'IRONBARK', base: '#1f4a2c', dark: '#0f2a18', accent: '#f2d43a', stripe: '#ffffff' },
  { id: 'meridian', name: 'MERIDIAN', base: '#eef0f2', dark: '#a9b0b6', accent: '#d2283a', stripe: '#16181c' },
  { id: 'corsair', name: 'CORSAIR', base: '#141518', dark: '#050506', accent: '#ff4fa3', stripe: '#ffffff' },
  { id: 'tempest', name: 'TEMPEST', base: '#f0e04a', dark: '#a39516', accent: '#1f43c9', stripe: '#101010' },
];

// Same ids and same order as the invented set, so saved careers and academy indices keep working.
// Ten teams: there is no nod to an eleventh.
const WINK_TEAMS: readonly Team[] = [
  { id: 'apex', name: 'Ingolstadt', base: '#b9bec4', dark: '#6d7278', accent: '#f50537', stripe: '#111111' },
  { id: 'vortex', name: 'Cavallo', base: '#dc0000', dark: '#8a0000', accent: '#ffffff', stripe: '#111111' },
  { id: 'solaris', name: 'Papaya', base: '#ff8000', dark: '#a85400', accent: '#111111', stripe: '#ffffff' },
  { id: 'nordwind', name: 'Silberstern', base: '#1c1f22', dark: '#0c0e10', accent: '#27f4d2', stripe: '#c9ced3' },
  { id: 'kairos', name: 'Kannapolis', base: '#eef0f2', dark: '#a9b0b6', accent: '#e6002b', stripe: '#16181c' },
  { id: 'halcyon', name: 'Blue Ox', base: '#121c3f', dark: '#0a1028', accent: '#e10600', stripe: '#ffd200' },
  { id: 'ironbark', name: 'Grove', base: '#0a3fd1', dark: '#06267f', accent: '#ffffff', stripe: '#00a0de' },
  { id: 'meridian', name: 'Enstone', base: '#0078d7', dark: '#004a87', accent: '#ff87bc', stripe: '#ffffff' },
  { id: 'corsair', name: 'Faenza', base: '#f4f6fa', dark: '#b5bccb', accent: '#1634cc', stripe: '#e10600' },
  { id: 'tempest', name: 'British Green', base: '#00594f', dark: '#00352f', accent: '#cedc00', stripe: '#ffffff' },
];

export const TEAMS: readonly Team[] = WINK_NAMES ? WINK_TEAMS : INVENTED_TEAMS;

/** Second-tier teams for the junior series. Empty with invented names. */
export const F2_TEAMS: readonly string[] = WINK_NAMES
  ? ['Invincta Racing', 'Hightech', 'Campus Racing', 'Dames Racing', 'Empe Motorsport', 'Primo Racing', 'Rodan Motorsport', 'Artois Grand Prix', 'Axe Racing', 'Van Ambers Racing', 'Tridente']
  : [];

export interface Driver {
  /** Shown instead of the team of `team` (the junior series). */
  teamName?: string;
  name: string;
  /** Three-letter timing-screen code. */
  code: string;
  number: number;
  team: number;
  /** 0..1 relative ability inside the field (spreads pace and consistency). */
  rating: number;
}

const INVENTED_DRIVERS: readonly Driver[] = [
  { name: 'Teodor Vance', code: 'VAN', number: 7, team: 0, rating: 0.72 },
  { name: 'Marco Ilves', code: 'ILV', number: 3, team: 1, rating: 0.95 },
  { name: 'Ana Restrepo', code: 'RES', number: 16, team: 1, rating: 0.86 },
  { name: 'Jonah Kade', code: 'KAD', number: 4, team: 2, rating: 0.92 },
  { name: 'Yuki Sorensen', code: 'SOR', number: 81, team: 2, rating: 0.84 },
  { name: 'Lars Okafor', code: 'OKA', number: 1, team: 3, rating: 1.0 },
  { name: 'Mateo Brandt', code: 'BRA', number: 22, team: 3, rating: 0.78 },
  { name: 'Céline Duret', code: 'DUR', number: 10, team: 4, rating: 0.7 },
  { name: 'Ravi Castellan', code: 'CAS', number: 31, team: 4, rating: 0.66 },
  { name: 'Niko Hale', code: 'HAL', number: 44, team: 5, rating: 0.88 },
  { name: 'Priya Lund', code: 'LUN', number: 63, team: 5, rating: 0.8 },
  { name: 'Oskar Feld', code: 'FEL', number: 14, team: 6, rating: 0.6 },
  { name: 'Diego Marrin', code: 'MAR', number: 27, team: 6, rating: 0.55 },
  { name: 'Emil Varga', code: 'VAR', number: 55, team: 7, rating: 0.74 },
  { name: 'Sasha Novak', code: 'NOV', number: 23, team: 7, rating: 0.68 },
  { name: 'Theo Quint', code: 'QUI', number: 18, team: 8, rating: 0.5 },
  { name: 'Ines Walcott', code: 'WAL', number: 2, team: 8, rating: 0.58 },
  { name: 'Felix Arran', code: 'ARR', number: 11, team: 9, rating: 0.45 },
  { name: 'Mira Tsang', code: 'TSA', number: 77, team: 9, rating: 0.52 },
];

// Ratings are this game's own estimates, not official figures. The player takes the second Ingolstadt seat.
const WINK_DRIVERS: readonly Driver[] = [
  { name: 'N. Falkenberg', code: 'FLK', number: 27, team: 0, rating: 0.76 },
  { name: 'C. Leclair', code: 'LCL', number: 16, team: 1, rating: 0.95 },
  { name: 'L. Hamlin', code: 'HML', number: 44, team: 1, rating: 0.91 },
  { name: 'L. Morris', code: 'MOR', number: 1, team: 2, rating: 0.95 },
  { name: 'O. Pastore', code: 'PAS', number: 81, team: 2, rating: 0.91 },
  { name: 'G. Russo', code: 'RSO', number: 63, team: 3, rating: 0.95 },
  { name: 'K. Antonini', code: 'ANN', number: 12, team: 3, rating: 0.95 },
  { name: 'E. Orcan', code: 'ORC', number: 31, team: 4, rating: 0.7 },
  { name: 'O. Beaumont', code: 'BMT', number: 87, team: 4, rating: 0.7 },
  { name: 'M. Verstraten', code: 'VRS', number: 3, team: 5, rating: 1.0 },
  { name: 'I. Hadley', code: 'HDL', number: 6, team: 5, rating: 0.76 },
  { name: 'C. Saenz', code: 'SAE', number: 55, team: 6, rating: 0.82 },
  { name: 'A. Alban', code: 'ALN', number: 23, team: 6, rating: 0.76 },
  { name: 'P. Gaspard', code: 'GSP', number: 10, team: 7, rating: 0.8 },
  { name: 'F. Colombo', code: 'CLM', number: 43, team: 7, rating: 0.62 },
  { name: 'L. Larson', code: 'LRS', number: 30, team: 8, rating: 0.68 },
  { name: 'A. Lindberg', code: 'LDB', number: 41, team: 8, rating: 0.6 },
  { name: 'F. Alonzo', code: 'ALZ', number: 14, team: 9, rating: 0.8 },
  { name: 'L. Strand', code: 'STD', number: 18, team: 9, rating: 0.52 },
];

/** 19 AI drivers; the player is the second driver of team 0. */
export const AI_DRIVERS: readonly Driver[] = WINK_NAMES ? WINK_DRIVERS : INVENTED_DRIVERS;

/** The team a driver is listed under. */
export const teamNameOf = (d: Driver): string => d.teamName ?? TEAMS[d.team].name;

export const PLAYER_DRIVER: Driver = { name: 'You', code: 'YOU', number: 26, team: 0, rating: 0 };

export type Difficulty = 'easy' | 'medium' | 'hard' | 'expert';
export const DIFFICULTIES: readonly Difficulty[] = ['easy', 'medium', 'hard', 'expert'];

/**
 * Pace window per difficulty: the fraction of estimated grip the slowest and the fastest driver use.
 * Measured solo laps of Brianza Park with this AI (tools/ai-lap.ts, 2026-12-05): pace 0.85 -> 1:31.1,
 * 0.90 -> 1:29.6, 0.94 -> 1:29.1, 0.97 -> 1:28.8, 1.00 -> 1:28.1, 1.03 -> 1:27.8.
 */
const PACE: Record<Difficulty, [number, number]> = {
  easy: [0.74, 0.82],
  medium: [0.83, 0.9],
  hard: [0.9, 0.97],
  expert: [0.96, 1.03],
};

/** Skill for one AI driver at a difficulty (deterministic for a seed). */
export function skillFor(d: Driver, difficulty: Difficulty, seed: number): AiSkill {
  const [lo, hi] = PACE[difficulty];
  const rng = new Rng(seed * 977 + d.number * 131);
  const pace = lo + (hi - lo) * d.rating;
  return {
    pace,
    braking: pace * 0.95,
    consistency: 0.55 + 0.4 * d.rating + rng.range(-0.05, 0.05),
    aggression: 0.3 + 0.6 * rng.next(),
    reaction: 0.18 + 0.25 * rng.next(),
  };
}

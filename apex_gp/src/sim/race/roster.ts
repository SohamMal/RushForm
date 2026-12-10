import type { AiSkill } from '../ai/aiDriver';
import { Rng } from '../math/rng';

/**
 * Fictional teams and drivers. Every name, colour scheme and number is invented for RUSHFORM; none
 * represents a real team, sponsor or driver (ASSET_POLICY.md: no real liveries or likenesses).
 */
export interface Team {
  id: string;
  name: string;
  /** Livery colours (CSS): base body colour, darker shade, accent, stripe/number colour. */
  base: string;
  dark: string;
  accent: string;
  stripe: string;
}

export const TEAMS: readonly Team[] = [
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

export interface Driver {
  name: string;
  /** Three-letter timing-screen code. */
  code: string;
  number: number;
  team: number;
  /** 0..1 relative ability inside the field (spreads pace and consistency). */
  rating: number;
}

/** 19 AI drivers; the player is the second RUSHFORM driver. */
export const AI_DRIVERS: readonly Driver[] = [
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

export const PLAYER_DRIVER: Driver = { name: 'You', code: 'YOU', number: 26, team: 0, rating: 0 };

export type Difficulty = 'easy' | 'medium' | 'hard' | 'expert';
export const DIFFICULTIES: readonly Difficulty[] = ['easy', 'medium', 'hard', 'expert'];

/**
 * Pace window per difficulty: the fraction of estimated grip the slowest and the fastest driver use.
 * Measured solo laps of Parco Reale with this AI (tools/ai-lap.ts, 2026-12-05): pace 0.85 -> 1:31.1,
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

import { AI_DRIVERS, F2_TEAMS, PLAYER_DRIVER, TEAMS, skillFor, type Driver } from '../race/roster';
import { aiLapEstimate } from '../race/weekend';
import { NEUTRAL_SPEC, REFERENCE_CAR_PACE, lapFractionFor, specForCarPace, type CarSpec } from '../vehicle/carSpec';
import type { Career } from './career';

/**
 * Turns career state into the `Driver` lists the race code already understands. Pure.
 * Rookies and junior drivers get invented names (no real people), picked from the code so they never change.
 */
const FIRST = ['Aiden', 'Bela', 'Cora', 'Dario', 'Elif', 'Faye', 'Goran', 'Hana', 'Ivo', 'Jaya', 'Kofi', 'Lena', 'Milo', 'Nadia', 'Orin', 'Pia', 'Quin', 'Rafa', 'Sofia', 'Tomas'];
const LAST = ['Aldous', 'Brightwell', 'Calloway', 'Dunmore', 'Eskil', 'Farrow', 'Galloway', 'Harlow', 'Ismay', 'Jorvik', 'Kestrel', 'Lindqvist', 'Marlowe', 'Northcott', 'Okonjo', 'Pellegrin', 'Quayle', 'Rourke', 'Sandoval', 'Thorne'];

function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}
export function inventedName(code: string): string {
  const h = hash(code);
  return `${FIRST[h % FIRST.length]} ${LAST[(h >>> 8) % LAST.length]}`;
}

export const JUNIOR_PLAYER_TEAM = 9;
const known = new Map(AI_DRIVERS.map((d) => [d.code, d]));

/** The 19 AI drivers of an F1 season with their current team and rating. */
export function f1Entrants(c: Career): Driver[] {
  return c.drivers.map((d) => {
    const base = known.get(d.code);
    return { name: base?.name ?? inventedName(d.code), code: d.code, number: base?.number ?? 60 + (hash(d.code) % 39), team: d.team, rating: d.rating };
  });
}

/** The junior-series field: invented drivers spread over the livery set (they are not the F1 teams). */
export function juniorEntrants(c: Career): Driver[] {
  return (c.junior?.field ?? []).map((d, i) => ({
    name: inventedName(d.code), code: d.code, number: 50 + i, team: 1 + (i % (TEAMS.length - 1)), rating: d.rating, teamName: F2_TEAMS[i],
  }));
}

/** The player's entry: their name and the team they drive for (RUSHFORM until they accept an offer). */
export function careerPlayer(c: Career): Driver {
  // In the juniors the player drives for the F2 team after the nine rivals'.
  return { ...PLAYER_DRIVER, name: c.player.name, team: c.player.team, teamName: c.stage === 'junior' ? F2_TEAMS[JUNIOR_PLAYER_TEAM] : undefined };
}

/** Everyone the player races against in the career's current round, limited to `opponents`. */
export function careerOpponents(c: Career, opponents: number): Driver[] {
  const all = c.stage === 'junior' ? juniorEntrants(c) : f1Entrants(c);
  return all.slice(0, opponents);
}

const POINTS_TABLE = [25, 18, 15, 12, 10, 8, 6, 4, 2, 1];

/**
 * A stand-in result for a round the player misses (a ban): the AI drivers ordered by driver rating, car and a seeded
 * term, with the usual points. The player is not listed.
 */
export function aiRoundRows(c: Career): { code: string; points: number }[] {
  const ch = c.stage === 'junior' ? c.junior?.championship : c.championship;
  const round = ch?.round ?? 0;
  const carOf = new Map(c.teams.map((t) => [t.index, t.carPace]));
  const field = c.stage === 'junior' ? juniorEntrants(c) : f1Entrants(c);
  const scored = field.map((d) => {
    const noise = (hash(`${c.seed}:${c.season}:${round}:${d.code}`) / 4294967296 - 0.5) * 0.3;
    return { code: d.code, score: d.rating * 0.5 + (c.stage === 'junior' ? 0.25 : (carOf.get(d.team) ?? 0.5) * 0.5) + noise };
  });
  scored.sort((a, b) => b.score - a.score || a.code.localeCompare(b.code));
  return scored.map((s, i) => ({ code: s.code, points: POINTS_TABLE[i] ?? 0 }));
}

/** Car performance for every team in an F1 round (the junior series uses the standard car for everyone). */
export function careerTeamSpecs(c: Career): CarSpec[] | undefined {
  return c.stage === 'f1' ? c.teams.map((t) => specForCarPace(t.carPace)) : undefined;
}

/** How much slower each team's car makes an AI qualifying lap (fraction of lap time), or undefined outside F1. */
export function careerLapFraction(c: Career): ((team: number) => number) | undefined {
  return c.stage === 'f1' ? (team) => lapFractionFor(c.teams[team]?.carPace ?? REFERENCE_CAR_PACE) : undefined;
}

/** The practice goal: the slowest rival's pace in the player's own car, in seconds. */
export function practiceTarget(c: Career, trackId: string): number {
  const slowest = skillFor({ ...PLAYER_DRIVER, rating: 0 }, c.difficulty, c.seed).pace;
  return aiLapEstimate(trackId, slowest) * (1 + (careerLapFraction(c)?.(c.player.team) ?? 0));
}

/** The spec of the player's own car this round (the standard car outside F1). */
export function careerPlayerSpec(c: Career): CarSpec {
  return c.stage === 'f1' ? specForCarPace(c.teams[c.player.team].carPace) : NEUTRAL_SPEC;
}

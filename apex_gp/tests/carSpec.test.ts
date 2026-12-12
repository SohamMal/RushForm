import { describe, expect, it } from 'vitest';
import { AiDriver } from '../src/sim/ai/aiDriver';
import { aiLineFor } from '../src/sim/ai/aiLine';
import { createCommand } from '../src/sim/commands';
import { createDefaultSimulation, type TrackId } from '../src/sim/factory';
import { AI_ASSISTS, Race } from '../src/sim/race/race';
import { AI_DRIVERS, TEAMS } from '../src/sim/race/roster';
import { qualifying } from '../src/sim/race/weekend';
import {
  NEUTRAL_SPEC, REFERENCE_CAR_PACE, SPEC_SLOPE, lapFractionFor, specCornerFactor, specForCarPace, type CarSpec,
} from '../src/sim/vehicle/carSpec';

/** Second solo lap of the AI at a fixed pace with the given car; one variable (the car) between calls. */
function lap(spec: CarSpec, track: TrackId = 'monza', pace = 0.9): { time: number; offs: number } {
  const sim = createDefaultSimulation({ ...AI_ASSISTS }, { telemetrySeconds: 1 }, undefined, track);
  sim.vehicle.carSpec = spec;
  const ai = new AiDriver(sim, aiLineFor(sim.track, sim.vehicle.p), { pace, braking: pace * 0.95, consistency: 1, aggression: 0.5, reaction: 0.2 }, 1);
  ai.lightsOut();
  const cmd = createCommand();
  while (sim.timing.completedLaps.length < 2 && sim.time < 300) { ai.drive(cmd, [], false); sim.step(cmd); }
  const l = sim.timing.completedLaps;
  return { time: l[1]?.time ?? Number.NaN, offs: l.filter((x) => !x.valid).length };
}

describe('car spec mapping', () => {
  it('the reference car pace is the neutral spec, and the spec is monotone in carPace', () => {
    expect(specForCarPace(REFERENCE_CAR_PACE)).toBe(NEUTRAL_SPEC);
    const cps = [0.3, 0.485, 0.6, 0.72, 0.82, 0.905, 1];
    for (const k of ['power', 'downforce', 'drag', 'grip'] as const) {
      const v = cps.map((c) => specForCarPace(c)[k]);
      for (let i = 1; i < v.length; i++) expect(v[i], k).toBeGreaterThan(v[i - 1]);
    }
  });
  it('stays inside plausible bounds over the whole carPace range', () => {
    for (const c of [0, 0.3, 1, 5]) {
      const s = specForCarPace(c);
      expect(s.power).toBeGreaterThan(0.9); expect(s.power).toBeLessThan(1.1);
      expect(s.downforce).toBeGreaterThan(0.8); expect(s.downforce).toBeLessThan(1.15);
      expect(s.grip).toBeGreaterThan(0.93); expect(s.grip).toBeLessThan(1.05);
    }
    expect(SPEC_SLOPE.power).toBeGreaterThan(0);
  });
  it('the corner factor is exactly 1 for the neutral spec and follows grip', () => {
    expect(specCornerFactor(NEUTRAL_SPEC)).toBe(1);
    expect(specCornerFactor(specForCarPace(0.9))).toBeGreaterThan(1);
    expect(specCornerFactor(specForCarPace(0.5))).toBeLessThan(1);
  });
  it('lapFractionFor is positive for slow cars, negative for fast ones and zero at the reference', () => {
    expect(lapFractionFor(REFERENCE_CAR_PACE)).toBe(0);
    expect(lapFractionFor(0.5)).toBeGreaterThan(0);
    expect(lapFractionFor(0.9)).toBeLessThan(0);
  });
});

describe('neutral spec changes nothing', () => {
  it('a car with an explicit all-ones spec follows the default car bit for bit', () => {
    const run = (spec?: CarSpec) => {
      const sim = createDefaultSimulation({ ...AI_ASSISTS }, { telemetrySeconds: 1 });
      if (spec) sim.vehicle.carSpec = spec;
      const ai = new AiDriver(sim, aiLineFor(sim.track, sim.vehicle.p), { pace: 0.9, braking: 0.85, consistency: 1, aggression: 0.5, reaction: 0.2 }, 1);
      ai.lightsOut();
      const cmd = createCommand();
      for (let i = 0; i < 20000; i++) { ai.drive(cmd, [], false); sim.step(cmd); }
      return [sim.vehicle.x, sim.vehicle.y, sim.vehicle.vx, sim.vehicle.yaw, sim.vehicle.engineOmega];
    };
    expect(run({ power: 1, downforce: 1, drag: 1, grip: 1 })).toEqual(run());
  });
});

describe('team cars change lap time in the right direction and by a calibrated amount (matched, one variable)', () => {
  // Bottom and top of the starting field: carPace 0.485 (TEMPEST) and 0.905 (VORTEX).
  it.each(['monza', 'silverstone'] as const)('on %s: slower car slower, faster car faster, spread 1.5 to 4.5 %%, no offs', (track) => {
    const ref = lap(NEUTRAL_SPEC, track);
    const slow = lap(specForCarPace(0.485), track);
    const fast = lap(specForCarPace(0.905), track);
    expect(ref.offs + slow.offs + fast.offs).toBe(0);
    expect(slow.time).toBeGreaterThan(ref.time);
    expect(fast.time).toBeLessThan(ref.time);
    const spread = (slow.time - fast.time) / ref.time;
    expect(spread).toBeGreaterThan(0.015);
    expect(spread).toBeLessThan(0.045);
    // the table used for AI qualifying times agrees with the simulated laps within a third
    const predicted = lapFractionFor(0.485) - lapFractionFor(0.905);
    expect(Math.abs(predicted - spread) / spread).toBeLessThan(0.34);
  }, 120_000);
});

describe('teams in a race', () => {
  it('each car gets its team spec, the player included, and a race without specs resets the car', () => {
    const player = createDefaultSimulation({ ...AI_ASSISTS }, { telemetrySeconds: 1 });
    const specs = TEAMS.map((_, i) => specForCarPace(0.5 + i * 0.04));
    const config = { laps: 1, drivers: AI_DRIVERS.slice(0, 4), difficulty: 'medium' as const, gridOrder: [0, 1, 2, 3, 4], seed: 1 };
    const race = new Race({ ...config, teamSpecs: specs }, player);
    for (const c of race.cars) expect(c.sim.vehicle.carSpec).toBe(specs[c.driver.team]);
    expect(player.vehicle.carSpec).toBe(specs[0]);
    const plain = new Race(config, player);
    for (const c of plain.cars) expect(c.sim.vehicle.carSpec).toBe(NEUTRAL_SPEC);
    expect(player.vehicle.carSpec).toBe(NEUTRAL_SPEC);
  });
  it('AI qualifying times shift by the team lap fraction and nothing else', () => {
    const drivers = AI_DRIVERS.slice(0, 6);
    const base = qualifying(drivers, 'medium', 5, 90, 'monza');
    const shifted = qualifying(drivers, 'medium', 5, 90, 'monza', (team) => (team === 0 ? 0.02 : 0));
    const byCode = (q: typeof base) => new Map(q.map((r) => [r.driver.code, r.time]));
    const a = byCode(base), b = byCode(shifted);
    for (const d of drivers) {
      if (d.team === 0) expect(b.get(d.code)! / a.get(d.code)!).toBeCloseTo(1.02, 2);
      else expect(b.get(d.code)).toBe(a.get(d.code));
    }
    expect(b.get('YOU')).toBe(a.get('YOU'));
  });
});

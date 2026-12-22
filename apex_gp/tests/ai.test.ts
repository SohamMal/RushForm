import { describe, expect, it } from 'vitest';
import { AiDriver } from '../src/sim/ai/aiDriver';
import { aiLineFor } from '../src/sim/ai/aiLine';
import { createCommand } from '../src/sim/commands';
import { createDefaultSimulation, defaultCarParams } from '../src/sim/factory';
import { contactStats, resolveCarContacts } from '../src/sim/race/contacts';
import { AI_ASSISTS, GRID_SPACING, Race } from '../src/sim/race/race';
import { AI_DRIVERS, PLAYER_DRIVER, skillFor } from '../src/sim/race/roster';
import { AI_LAP_TABLE, aiLapEstimate, entrants, gridOrder, qualifying } from '../src/sim/race/weekend';

const solo = (pace: number) => {
  const sim = createDefaultSimulation({ ...AI_ASSISTS }, { telemetrySeconds: 1 });
  const ai = new AiDriver(sim, aiLineFor(sim.track, sim.vehicle.p), { pace, braking: pace * 0.95, consistency: 1, aggression: 0.5, reaction: 0.2 }, 1);
  ai.lightsOut();
  const cmd = createCommand();
  while (sim.timing.completedLaps.length < 2 && sim.time < 260) { ai.drive(cmd, [], false); sim.step(cmd); }
  return sim;
};

describe('AI driver (same physics as the player)', () => {
  it('drives the same car model through an ordinary Simulation', () => {
    const p = defaultCarParams();
    const player = createDefaultSimulation({ ...AI_ASSISTS }, { telemetrySeconds: 1 }, p);
    const race = new Race({ laps: 1, drivers: AI_DRIVERS.slice(0, 2), difficulty: 'medium', gridOrder: [0, 1, 2], seed: 1 }, player);
    for (const c of race.cars) expect(c.sim.vehicle.p).toBe(p);
  });

  it.each([0.85, 1.0])('laps Brianza Park cleanly at pace %s and matches the qualifying table', (pace) => {
    const sim = solo(pace);
    const laps = sim.timing.completedLaps;
    expect(laps.length).toBe(2);
    expect(laps.every((l) => l.valid)).toBe(true);
    expect(sim.wallHits).toBe(0);
    // AI qualifying times come from this table; it must stay what the AI actually does.
    expect(Math.abs(laps[1].time - aiLapEstimate('monza', pace))).toBeLessThan(0.15);
  }, 60_000);

  it('faster pace settings give faster laps (table is monotonic)', () => {
    const { lap } = AI_LAP_TABLE.monza;
    for (let i = 1; i < lap.length; i++) expect(lap[i]).toBeLessThan(lap[i - 1]);
  });
});

describe('race', () => {
  const makeRace = (n: number, laps: number, seed = 1) => {
    const player = createDefaultSimulation({ ...AI_ASSISTS }, { telemetrySeconds: 1 });
    const drivers = entrants(n);
    return new Race({ laps, drivers, difficulty: 'medium', gridOrder: gridOrder('back', drivers, 'medium', seed), seed, playerAi: skillFor({ ...PLAYER_DRIVER, rating: 0.5 }, 'medium', seed) }, player);
  };

  it('holds every car on the grid until the lights go out (no creep, no reverse)', () => {
    const race = makeRace(5, 1);
    const start = race.cars.map((c) => ({ x: c.sim.vehicle.x, y: c.sim.vehicle.y }));
    const cmd = createCommand();
    cmd.throttle = 1; // the player floors it: ignored until lights out
    let lit = 0;
    while (race.phase !== 'racing') { race.step(cmd); lit = Math.max(lit, race.lightsLit); }
    expect(lit).toBe(5);
    race.cars.forEach((c, i) => {
      expect(Math.hypot(c.sim.vehicle.x - start[i].x, c.sim.vehicle.y - start[i].y)).toBeLessThan(0.05);
      expect(c.sim.vehicle.gear).toBeGreaterThanOrEqual(0);
    });
    // Grid slots: 8 m apart, staggered.
    const bySlot = race.cars.slice().sort((a, b) => a.gridSlot - b.gridSlot);
    expect(bySlot[0].dist - bySlot[1].dist).toBeCloseTo(GRID_SPACING, 1);
    expect(Math.sign(bySlot[0].sim.lateral)).toBe(-Math.sign(bySlot[1].sim.lateral));
  });

  it('runs a 6-car, 2-lap race to a full classification', () => {
    const race = makeRace(5, 2);
    const cmd = createCommand();
    const impulses0 = contactStats.impulses;
    let hard = 0;
    contactStats.onContact = (_i, _j, sp) => { if (sp > 6) hard++; };
    while (race.phase !== 'complete' && race.time < 300) race.step(cmd);
    contactStats.onContact = null;
    expect(race.phase).toBe('complete');
    const res = race.classification();
    expect(res.map((r) => r.position)).toEqual([1, 2, 3, 4, 5, 6]);
    expect(res.every((r) => r.finished)).toBe(true);
    for (let i = 1; i < res.length; i++) expect(res[i].time).toBeGreaterThanOrEqual(res[i - 1].time);
    expect(res[0].points).toBe(25);
    expect(res[0].time).toBeGreaterThan(2 * 85);
    expect(res[0].time).toBeLessThan(2 * 100);
    for (const c of race.cars) expect(c.sim.wallHits).toBe(0);
    expect(hard).toBe(0);
    // Positions changed during the race (cars started in reverse pace order).
    expect(res.map((r) => r.car.gridSlot)).not.toEqual([0, 1, 2, 3, 4, 5]);
    expect(contactStats.impulses - impulses0).toBeGreaterThanOrEqual(0);
  }, 120_000);

  it('is deterministic for a seed', () => {
    const run = () => {
      const race = makeRace(3, 1, 7);
      const cmd = createCommand();
      for (let i = 0; i < 500 * 40; i++) race.step(cmd);
      return race.cars.map((c) => [c.sim.vehicle.x, c.sim.vehicle.y]);
    };
    expect(run()).toEqual(run());
  }, 60_000);
});

describe('car-to-car contact', () => {
  it('separates overlapping cars and conserves linear momentum', () => {
    const mk = () => createDefaultSimulation({ ...AI_ASSISTS }, { telemetrySeconds: 1 });
    const a = mk(), b = mk();
    a.vehicle.reset(0, 0, 0); b.vehicle.reset(4.5, 0, 0);
    a.vehicle.vx = 30; b.vehicle.vx = 20;
    const before = a.vehicle.vx + b.vehicle.vx;
    resolveCarContacts([{ sim: a }, { sim: b }]);
    expect(a.vehicle.vx + b.vehicle.vx).toBeCloseTo(before, 6);
    expect(a.vehicle.vx).toBeLessThan(30);
    expect(b.vehicle.vx).toBeGreaterThan(20);
    expect(b.vehicle.x - a.vehicle.x).toBeGreaterThan(4.5);
  });
});

describe('weekend rules', () => {
  it('puts a player without a qualifying time at the back', () => {
    const d = entrants(5);
    const q = qualifying(d, 'medium', 3, Number.NaN);
    expect(q[q.length - 1].entry).toBe(0);
    expect(gridOrder('qualifying', d, 'medium', 3, q)[5]).toBe(0);
  });
  it('grid modes place the player as asked', () => {
    const d = entrants(9);
    expect(gridOrder('pole', d, 'hard', 1)[0]).toBe(0);
    expect(gridOrder('back', d, 'hard', 1)[9]).toBe(0);
    expect(new Set(gridOrder('random', d, 'hard', 1)).size).toBe(10);
  });
  it('enters a teammate first and one car per team before doubling up', () => {
    const d = entrants(9);
    expect(d[0].team).toBe(0);
    expect(new Set(d.map((x) => x.team)).size).toBe(9);
  });
});

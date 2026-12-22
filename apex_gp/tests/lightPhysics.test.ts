import { describe, expect, it } from 'vitest';
import { createCommand } from '../src/sim/commands';
import { createDefaultSimulation } from '../src/sim/factory';
import { AI_ASSISTS, Race } from '../src/sim/race/race';
import { entrants, gridOrder } from '../src/sim/race/weekend';
import { TestDriver } from '../src/sim/testDriver';
import { createProjection } from '../src/sim/track/trackModel';

describe('track lookup', () => {
  for (const id of ['monza', 'silverstone', 'spa'] as const) it(`${id}: gives the same answer as a search that remembers nothing`, () => {
    const { track } = createDefaultSimulation(undefined, undefined, undefined, id);
    const quick = track.fork(), plain = track.fork();
    const forget = plain as unknown as { seen: Float64Array };
    const a = createProjection(), b = createProjection();
    let wrong = 0;
    for (let i = 0; i < 120_000; i++) {
      // A lap and more: 0.16 m a step, wandering to both barriers, with a jump now and then.
      const s = i * 0.16 + Math.floor(i / 9000) * 137, lat = Math.sin(i / 700) * (track.def.barrierOffset + 1) + Math.sin(i / 37) * 0.6;
      const p = track.poseAt(s, lat);
      forget.seen.fill(-Infinity);
      quick.project(p.x, p.y, a, 3); plain.project(p.x, p.y, b, 3);
      if (a.segment !== b.segment || a.s !== b.s || a.lateral !== b.lateral) wrong++;
    }
    expect(wrong).toBe(0);
  }, 60_000);
});

describe('light physics for opponents', () => {
  const run = (lightPhysics: boolean) => {
    const player = createDefaultSimulation({ ...AI_ASSISTS }, { telemetrySeconds: 1 }, undefined, 'monza');
    const drivers = entrants(4);
    const race = new Race({ laps: 3, drivers, difficulty: 'medium', gridOrder: gridOrder('back', drivers, 'medium', 4), seed: 4, trackId: 'monza',
      startingSlick: 'soft', penalties: 'standard', incidents: 'off', playerAi: undefined, lightPhysics }, player);
    for (const c of race.cars) if (c.stint && !c.isPlayer) c.stint.boxLap = c.index === 3 ? 1 : Infinity;
    const cmd = createCommand(), pilot = new TestDriver(player, 0.78);
    let walls = 0, spins = 0;
    for (let i = 0; i < 500 * 170; i++) {
      pilot.drive(cmd);
      // Last and slow, so that no incident or caution decides the comparison.
      if (!race.started || player.vehicle.speed > 35) cmd.throttle = 0;
      race.step(cmd);
      for (const c of race.cars) if (!c.isPlayer && c.sim.vehicle.vx > 10 && Math.abs(Math.atan2(c.sim.vehicle.vy, c.sim.vehicle.vx)) > 0.6) spins++;
    }
    for (const c of race.cars) if (!c.isPlayer) walls += c.sim.wallHits;
    return { dist: race.cars.slice(1).map((c) => c.dist), clocks: race.cars.map((c) => c.sim.stepCount), stops: race.cars[3].stint!.stops, walls, spins };
  };
  it('drives the same race: pace, pit stop and no spins', () => {
    const full = run(false), light = run(true);
    light.dist.forEach((d, i) => expect(Math.abs(d / full.dist[i] - 1)).toBeLessThan(0.02));
    expect(light.stops).toBe(1);
    expect(light.spins).toBe(full.spins);
    expect(Math.max(...light.clocks) - Math.min(...light.clocks)).toBeLessThanOrEqual(1);
  }, 240_000);
});

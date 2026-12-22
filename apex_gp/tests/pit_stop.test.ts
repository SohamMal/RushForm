import { describe, expect, it } from 'vitest';
import { createDefaultSimulation } from '../src/sim/factory';
import { createCommand } from '../src/sim/commands';
import { AI_ASSISTS, Race } from '../src/sim/race/race';
import { PLAYER_DRIVER, skillFor } from '../src/sim/race/roster';
import { entrants, gridOrder } from '../src/sim/race/weekend';
import { contactStats } from '../src/sim/race/contacts';

/** A short race where every car has to stop at once, so the lane fills up and cars queue for shared team boxes. */
function pitRace(cars: number, laps: number, seed: number) {
  const player = createDefaultSimulation({ ...AI_ASSISTS }, { telemetrySeconds: 1 }, undefined, 'monza');
  const drivers = entrants(cars - 1);
  return new Race({ stopRequired: true,
    laps, drivers, difficulty: 'medium', gridOrder: gridOrder('back', drivers, 'medium', seed), seed, trackId: 'monza',
    startingSlick: 'hard', playerAi: skillFor({ ...PLAYER_DRIVER, rating: 0.5 }, 'medium', seed),
  }, player);
}

/** Runs the race and returns what happened in the pit lane. */
function runPitRace(cars: number, laps: number, seed: number) {
  const race = pitRace(cars, laps, seed);
  const pit = race.player.sim.track.pit!;
  const cmd = createCommand();
  const wallHits = new Map<number, number>();
  const wall0 = race.cars.map((c) => c.sim.wallHits);
  let contact = 0, maxLaneSpeed = 0, maxQueue = 0;
  const prev = contactStats.onContact;
  contactStats.onContact = (i, j, speed) => { if (race.cars[i].inPit || race.cars[j].inPit) contact = Math.max(contact, speed); };
  const offsets: number[] = [];
  const seen = new Set<number>();
  try {
    for (let step = 0; step < 500 * 600 && race.phase !== 'complete'; step++) {
      race.step(cmd);
      let queued = 0;
      for (const c of race.cars) {
        const st = c.stint!;
        if (c.inPit && pit.area(pit.rel(c.sim.s), -c.sim.lateral) === 'lane') maxLaneSpeed = Math.max(maxLaneSpeed, c.sim.vehicle.speed);
        if (st.phase === 'Changing tyres' && !seen.has(c.index)) { seen.add(c.index); offsets.push(Math.abs(pit.rel(c.sim.s) - pit.boxS(st.box))); }
        if (c.inPit && c.sim.vehicle.speed < 1 && st.phase === 'Pit entry') queued++;
        if (c.inPit) wallHits.set(c.index, (wallHits.get(c.index) ?? 0) + (c.sim.wallHits - wall0[c.index]));
        wall0[c.index] = c.sim.wallHits;
      }
      maxQueue = Math.max(maxQueue, queued);
    }
  } finally { contactStats.onContact = prev; }
  return { race, contact, maxLaneSpeed, maxQueue, offsets, wallHits: [...wallHits.values()].reduce((a, b) => a + b, 0) };
}

describe('pit stops (AI, Brianza Park)', () => {
  it('8 cars, all stopping at once: each stops in its own box, at the limit, with no contact', () => {
    const r = runPitRace(8, 2, 5);
    expect(r.race.phase).toBe('complete');
    for (const c of r.race.cars) expect(c.stint!.stops, c.driver.code).toBe(1);
    expect(r.maxLaneSpeed * 3.6).toBeLessThan(81);
    expect(Math.max(...r.offsets)).toBeLessThan(0.7); // the crew accepts 2.2 m
    expect(r.wallHits).toBe(0);
    expect(r.contact).toBeLessThan(1);
    expect(r.maxQueue).toBeGreaterThanOrEqual(1); // teammates share a box, so one waits behind the other
  }, 180_000);

  it('a full 20-car grid stopping at once gets through the lane without a crash', () => {
    const r = runPitRace(20, 2, 11);
    expect(r.race.phase).toBe('complete');
    // The lane lets a limited number of cars in at once, so in a 2-lap race some stops slip to a lap that never comes.
    for (const c of r.race.cars) expect(c.stint!.stops, c.driver.code).toBeLessThanOrEqual(1);
    expect(r.race.cars.filter((c) => c.stint!.stops === 1).length).toBeGreaterThanOrEqual(10);
    expect(r.maxLaneSpeed * 3.6).toBeLessThan(81);
    expect(r.wallHits).toBe(0);
    expect(r.contact).toBeLessThan(3); // low-speed kisses at most, in the worst case of the whole grid stopping at once
  }, 400_000);
});

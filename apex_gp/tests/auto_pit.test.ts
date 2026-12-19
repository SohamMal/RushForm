import { describe, expect, it } from 'vitest';
import { createDefaultSimulation } from '../src/sim/factory';
import { createCommand } from '../src/sim/commands';
import { AI_ASSISTS, Race } from '../src/sim/race/race';
import { entrants, gridOrder } from '../src/sim/race/weekend';

function makeRace(autoPit: boolean | undefined, cars = 4, laps = 3) {
  const player = createDefaultSimulation({ ...AI_ASSISTS }, { telemetrySeconds: 1 }, undefined, 'monza');
  const drivers = entrants(cars - 1);
  const race = new Race({
    laps, drivers, difficulty: 'medium', gridOrder: gridOrder('pole', drivers, 'medium', 4), seed: 4, trackId: 'monza',
    startingSlick: 'soft', penalties: 'standard', incidents: 'off', autoPit,
  }, player); // no playerAi: the player is a human whose input is idle
  // Nobody else stops, so the lane is empty.
  for (const c of race.cars) if (c.stint && !c.isPlayer) c.stint.boxLap = Infinity;
  return race;
}
const idle = createCommand();

/** Put the player on the pit entry road, at rest, the way a driver who has just turned in would be. */
function turnIn(race: Race) {
  const p = race.player, pit = p.sim.track.pit!;
  const d = pit.def.entryS + 40;
  p.sim.placeAt(((d % p.sim.track.length) + p.sim.track.length) % p.sim.track.length, -pit.pathRight(d), false);
}

describe('auto pit', () => {
  it('drives the player to the box, services the car and gives the controls back at the exit, with no input', () => {
    const race = makeRace(undefined);
    for (let i = 0; i < 500 * 20; i++) race.step(idle); // lights out and clear of the grid
    turnIn(race);
    const phases: string[] = [];
    let controlBack = -1, maxSpeedLane = 0, wallHits = race.player.sim.wallHits;
    const t0 = race.time;
    for (let i = 0; i < 500 * 120; i++) {
      race.step(idle);
      const s = race.player.stint!;
      if (phases[phases.length - 1] !== s.phase) phases.push(s.phase);
      if (s.active) maxSpeedLane = Math.max(maxSpeedLane, race.player.sim.vehicle.speed);
      if (!s.active && s.stops === 1 && controlBack < 0) { controlBack = race.time - t0; break; }
    }
    wallHits = race.player.sim.wallHits - wallHits;
    expect(phases.slice(0, 4)).toEqual(['Pit entry', 'Changing tyres', 'Pit exit', 'On track']);
    expect(race.player.stint!.stops).toBe(1);
    expect(race.player.stint!.compound).toBe('hard');
    expect(controlBack).toBeGreaterThan(0);
    expect(controlBack).toBeLessThan(90);
    expect(wallHits).toBe(0);
    expect(maxSpeedLane * 3.6, 'the pit limiter holds in the lane').toBeLessThan(100);
  }, 120_000);

  it('serves a drive-through without stopping', () => {
    const race = makeRace(undefined);
    for (let i = 0; i < 500 * 20; i++) race.step(idle);
    const p = race.player;
    race.stewards.issue(p, 'Test penalty', 'drivethrough');
    turnIn(race);
    const phases: string[] = [];
    for (let i = 0; i < 500 * 90; i++) {
      race.step(idle);
      const s = p.stint!;
      if (phases[phases.length - 1] !== s.phase) phases.push(s.phase);
      if (!s.active && phases.includes('Pit entry')) break;
    }
    expect(phases).not.toContain('Changing tyres');
    expect(race.stewards.penalties[0].served).toBe(true);
    expect(p.stint!.stops).toBe(0);
  }, 120_000);

  it('with auto pit off the player is on their own: an idle car does not park itself', () => {
    const race = makeRace(false);
    for (let i = 0; i < 500 * 20; i++) race.step(idle);
    turnIn(race);
    for (let i = 0; i < 500 * 30; i++) race.step(idle);
    expect(race.player.stint!.stops).toBe(0);
    expect(race.player.stint!.phase).not.toBe('Changing tyres');
  }, 120_000);
});

// The player, leaving the box behind, stops short of a car still in the box ahead; that car must not wait for the player.
describe('leaving the box behind another car', () => {
  for (const ahead of [0, 1, 2]) it(`never stands waiting, with the other car ${ahead} boxes ahead`, () => {
    for (const after of [0, 1, 2, 3]) {
      const race = makeRace(undefined);
      const p = race.player, pit = p.sim.track.pit!, L = p.sim.track.length;
      for (let i = 0; i < 500 * 20; i++) race.step(idle);
      turnIn(race);
      const other = race.cars.find((c) => !c.isPlayer)!;
      let placeAt = -1, placed = false, still = 0, worst = 0;
      for (let i = 0; i < 500 * 150 && !(p.stint!.stops === 1 && !p.stint!.active); i++) {
        race.step(idle);
        const s = p.stint!;
        if (placeAt < 0 && s.phase === 'Changing tyres') placeAt = race.time + after;
        // Same box (a teammate): it can only be there once the player has left.
        if (!placed && placeAt >= 0 && race.time >= placeAt && ahead > 0) {
          const o = other.stint!;
          o.box = s.box + ahead;
          other.sim.placeAt((pit.boxS(o.box) + L) % L, -pit.workRight, false);
          o.active = true; o.phase = 'Changing tyres'; placed = true;
        }
        still = s.stops === 1 && s.active && p.sim.vehicle.speed < 0.5 ? still + 1 / 500 : 0;
        worst = Math.max(worst, still);
      }
      expect(p.stint!.stops === 1 && !p.stint!.active, `out of the lane (${after} s apart)`).toBe(true);
      expect(worst, `standstill, ${after} s apart`).toBeLessThan(8);
    }
  }, 240_000);
});

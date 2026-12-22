import { describe, expect, it } from 'vitest';
import { createDefaultSimulation, loadTrack, RACE_TRACKS, type TrackId } from '../src/sim/factory';
import { createCommand } from '../src/sim/commands';
import { AI_ASSISTS, Race } from '../src/sim/race/race';
import { PLAYER_DRIVER, skillFor } from '../src/sim/race/roster';
import { entrants, gridOrder } from '../src/sim/race/weekend';

/** Six cars with a planned stop: each must get in, be serviced, get out and finish. All circuits take ~11 minutes,
 * so by default only the tightest fits run; PIT_ALL=1 runs every one (do that after regenerating pit lanes). */
const TRACKS = process.env.PIT_TRACK ? [process.env.PIT_TRACK as TrackId] : process.env.PIT_ALL ? RACE_TRACKS : (['zandvoort', 'sochi', 'spa', 'silverstone'] as const);

describe('every circuit has a pit lane', () => {
  it.each(RACE_TRACKS)('%s', (id) => expect(loadTrack(id).def.pit).toBeDefined());
});
describe('pit stops on fitted circuits', () => {
  it.each(TRACKS)('%s', (id) => {
    const player = createDefaultSimulation({ ...AI_ASSISTS }, { telemetrySeconds: 1 }, undefined, id);
    const drivers = entrants(5);
    const race = new Race({ stopRequired: true,
      laps: 3, drivers, difficulty: 'medium', gridOrder: gridOrder('back', drivers, 'medium', 5), seed: 5, trackId: id,
      startingSlick: 'hard', playerAi: skillFor({ ...PLAYER_DRIVER, rating: 0.5 }, 'medium', 5),
    }, player);
    const pit = race.player.sim.track.pit!;
    const cmd = createCommand();
    let maxLane = 0, pitHits = 0;
    const before = race.cars.map((c) => c.sim.wallHits);
    for (let step = 0; step < 500 * 900 && race.phase !== 'complete'; step++) {
      race.step(cmd);
      race.cars.forEach((c, i) => {
        if (c.inPit) {
          if (pit.area(pit.rel(c.sim.s), -c.sim.lateral) === 'lane') maxLane = Math.max(maxLane, c.sim.vehicle.speed);
          pitHits += c.sim.wallHits - before[i];
        }
        before[i] = c.sim.wallHits;
      });
    }
    const state = race.cars.map((c) => `${c.driver.code} stops ${c.stint!.stops} laps ${c.lapsDone} ${c.stint!.phase}${c.retired ? ' retired' : ''}`).join('; ');
    expect(race.phase, state).toBe('complete');
    for (const c of race.cars) if (!c.retired) expect(c.stint!.stops, state).toBeGreaterThanOrEqual(1);
    expect(maxLane * 3.6).toBeLessThan(81);
    expect(pitHits).toBe(0);
  }, 300_000);
});

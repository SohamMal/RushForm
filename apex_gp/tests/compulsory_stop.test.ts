import { describe, expect, it } from 'vitest';
import { createDefaultSimulation } from '../src/sim/factory';
import { createCommand } from '../src/sim/commands';
import { AI_ASSISTS, Race } from '../src/sim/race/race';
import { PLAYER_DRIVER, skillFor } from '../src/sim/race/roster';
import { entrants, gridOrder } from '../src/sim/race/weekend';
import { NO_STOP_PENALTY, NO_STOP_REASON, stopRequired } from '../src/sim/race/stint';

function run(id: 'silverstone' | 'monza', cars: number, laps: number, playerStops: boolean) {
  const player = createDefaultSimulation({ ...AI_ASSISTS }, { telemetrySeconds: 1 }, undefined, id);
  const drivers = entrants(cars - 1);
  const race = new Race({
    laps, drivers, difficulty: 'medium', gridOrder: gridOrder('back', drivers, 'medium', 3), seed: 3, trackId: id,
    startingSlick: 'hard', playerAi: skillFor({ ...PLAYER_DRIVER, rating: 0.5 }, 'medium', 3), incidents: 'off',
  }, player);
  if (!playerStops) race.player.stint!.boxLap = Infinity;
  const cmd = createCommand();
  for (let step = 0; step < 500 * 1400 && race.phase !== 'complete'; step++) {
    race.step(cmd);
    if (!playerStops) race.player.stint!.boxLap = Infinity;
  }
  return race;
}

describe('compulsory pit stop', () => {
  it('is not asked for in races of 10 laps or fewer', () => {
    expect(stopRequired(10)).toBe(false);
    expect(stopRequired(11)).toBe(true);
    const race = run('monza', 3, 3, false);
    expect(race.phase).toBe('complete');
    expect(race.player.timePenalty).toBe(0);
  }, 180_000);

  it('adds the penalty to a car that finishes without stopping, and only to that car', () => {
    const race = run('monza', 3, 11, false);
    expect(race.phase).toBe('complete');
    expect(race.player.timePenalty).toBe(NO_STOP_PENALTY);
    expect(race.player.penalties).toContain(NO_STOP_REASON);
    for (const c of race.cars.slice(1)) expect(c.penalties, c.driver.code).not.toContain(NO_STOP_REASON);
  }, 600_000);

  // A full field queues for the lane, and Silverstone's boxes are beyond the line: the hardest place to get the stop in.
  it('every AI car in a full race gets its stop in', () => {
    const race = run('silverstone', 20, 11, true);
    expect(race.phase).toBe('complete');
    const missed = race.cars.filter((c) => c.penalties.includes(NO_STOP_REASON)).map((c) => c.driver.code);
    expect(missed).toEqual([]);
  }, 900_000);
});

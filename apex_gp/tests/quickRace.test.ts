import { describe, expect, it } from 'vitest';
import { createDefaultSimulation, RACE_TRACKS } from '../src/sim/factory';
import { Race } from '../src/sim/race/race';
import { tyreLife } from '../src/sim/race/stint';
import { entrants, gridOrder } from '../src/sim/race/weekend';

describe('quick race tyres (3 laps on hards)', () => {
  it('a hard lasts the race and a medium does not', () => {
    expect(tyreLife('hard', 3)).toBeGreaterThan(3);
    expect(tyreLife('medium', 3)).toBeLessThan(3);
  });

  it('no circuit asks the player to stop', () => {
    for (const trackId of RACE_TRACKS) {
      const sim = createDefaultSimulation(undefined, undefined, undefined, trackId);
      const drivers = entrants(1);
      const race = new Race({ startingSlick: 'hard', laps: 3, drivers, difficulty: 'medium', gridOrder: gridOrder('pole', drivers, 'medium', 1), seed: 1, trackId }, sim);
      expect(race.stopRequired, trackId).toBe(false);
      expect(race.player.stint?.boxLap, trackId).toBe(Infinity);
    }
  }, 60_000);
});

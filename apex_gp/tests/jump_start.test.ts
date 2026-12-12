import { describe, expect, it } from 'vitest';
import { createDefaultSimulation } from '../src/sim/factory';
import { createCommand } from '../src/sim/commands';
import { AI_ASSISTS, Race } from '../src/sim/race/race';
import { countsInQualifying, entrants, gridOrder } from '../src/sim/race/weekend';
import type { PenaltyMode } from '../src/sim/race/stewards';

function start(penalties: PenaltyMode, input: (lit: number) => number) {
  const player = createDefaultSimulation({ ...AI_ASSISTS }, { telemetrySeconds: 1 }, undefined, 'monza');
  const drivers = entrants(3);
  const race = new Race({ laps: 3, drivers, difficulty: 'medium', gridOrder: gridOrder('back', drivers, 'medium', 4), seed: 4, trackId: 'monza', penalties, incidents: 'off' }, player);
  const x = player.vehicle.x, y = player.vehicle.y;
  const cmd = createCommand();
  let movedBeforeLights = 0;
  while (!race.started) {
    cmd.throttle = input(race.lightsLit);
    race.step(cmd);
    movedBeforeLights = Math.max(movedBeforeLights, Math.hypot(player.vehicle.x - x, player.vehicle.y - y));
  }
  const jumps = race.stewards.forCar(race.player).filter((p) => p.reason === 'Jump start');
  return { jumps, movedBeforeLights, race };
}

describe('jump start', () => {
  it('opening the throttle under the red lights moves the car and costs 5 seconds, once', () => {
    for (const mode of ['standard', 'strict'] as const) {
      const { jumps, movedBeforeLights, race } = start(mode, (lit) => (lit >= 3 ? 1 : 0));
      expect(movedBeforeLights).toBeGreaterThan(0.3);
      expect(jumps.map((p) => [p.kind, p.seconds])).toEqual([['time', 5]]);
      expect(race.player.timePenalty).toBe(5);
    }
  });

  it('waiting for lights out is never penalised', () => {
    const { jumps, movedBeforeLights } = start('strict', () => 0);
    expect(jumps).toEqual([]);
    expect(movedBeforeLights).toBeLessThan(0.05);
  });

  it('with penalties off the car just stays held', () => {
    const { jumps, movedBeforeLights } = start('off', () => 1);
    expect(jumps).toEqual([]);
    expect(movedBeforeLights).toBeLessThan(0.05);
  });

  it('throttle held before the first red light does not count', () => {
    const { jumps } = start('standard', (lit) => (lit === 0 ? 1 : 0));
    expect(jumps).toEqual([]);
  });
});

describe('qualifying track limits', () => {
  it('only Strict throws away a lap that left the track; a reset or reversed lap never counts', () => {
    const wide = { valid: false, broken: false }, reset = { valid: false, broken: true }, clean = { valid: true, broken: false };
    expect((['off', 'standard', 'strict'] as const).map((m) => countsInQualifying(wide, m))).toEqual([true, true, false]);
    expect((['off', 'standard', 'strict'] as const).map((m) => countsInQualifying(reset, m))).toEqual([false, false, false]);
    expect(countsInQualifying(clean, 'strict')).toBe(true);
  });
});

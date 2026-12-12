import { describe, expect, it } from 'vitest';
import { createDefaultSimulation } from '../src/sim/factory';
import { createCommand } from '../src/sim/commands';
import { AI_ASSISTS, Race } from '../src/sim/race/race';
import { entrants, gridOrder } from '../src/sim/race/weekend';
import { COOLDOWN_SECONDS, FinishShow, PODIUM_SECONDS } from '../src/ui/finishShow';

const hooks = () => { const log: string[] = []; return { log, podium: () => log.push('podium'), results: () => log.push('results') }; };

describe('after the flag', () => {
  it('runs cool-down, then podium, then results, each on its own time', () => {
    const show = new FinishShow(), h = hooks();
    show.start(2, h);
    expect(show.stage).toBe('cooldown');
    show.update(COOLDOWN_SECONDS - 0.1); expect(h.log).toEqual([]);
    show.update(0.2); expect([show.stage, h.log]).toEqual(['podium', ['podium']]);
    show.update(PODIUM_SECONDS + 0.1); expect([show.stage, h.log]).toEqual(['off', ['podium', 'results']]);
    show.update(100); expect(h.log).toHaveLength(2);
  });

  it('can be skipped stage by stage, and a cancelled show never reaches the results', () => {
    const show = new FinishShow(), h = hooks();
    show.start(1, h); show.next(); show.next(); show.next();
    expect(h.log).toEqual(['podium', 'results']);
    const other = hooks();
    show.start(1, other); show.cancel(); show.next(); show.update(99);
    expect(other.log).toEqual([]);
  });

  it('the cool-down drives the finished player gently, ignoring the pedals; it does nothing before the finish', () => {
    const player = createDefaultSimulation({ ...AI_ASSISTS }, { telemetrySeconds: 1 }, undefined, 'monza');
    const drivers = entrants(3);
    const race = new Race({ laps: 1, drivers, difficulty: 'medium', gridOrder: gridOrder('pole', drivers, 'medium', 4), seed: 4, trackId: 'monza', incidents: 'off' }, player);
    race.coolDown(); // not finished yet
    const floor = createCommand(); floor.throttle = 1;
    while (!race.started) race.step(createCommand());
    for (let i = 0; i < 500 * 3; i++) race.step(floor);
    expect(player.vehicle.speed).toBeGreaterThan(35); // the player still had the controls
    race.player.finished = true;
    race.coolDown();
    for (let i = 0; i < 500 * 12; i++) race.step(floor);
    expect(player.vehicle.speed).toBeLessThan(33);
    expect(player.vehicle.speed).toBeGreaterThan(10);
  });
});

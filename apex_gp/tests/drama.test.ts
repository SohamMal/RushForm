import { describe, expect, it } from 'vitest';
import { createDefaultSimulation } from '../src/sim/factory';
import { createCommand } from '../src/sim/commands';
import { AI_ASSISTS, Race } from '../src/sim/race/race';
import { PLAYER_DRIVER, skillFor } from '../src/sim/race/roster';
import { entrants, gridOrder } from '../src/sim/race/weekend';
import type { Flag } from '../src/sim/race/raceControl';
import type { DramaKind } from '../src/sim/race/incidents';

function dramaRace(cars: number, laps: number, seed: number, drama?: readonly DramaKind[], frequency: 'normal' | 'high' = 'high') {
  const player = createDefaultSimulation({ ...AI_ASSISTS }, { telemetrySeconds: 1 }, undefined, 'monza');
  const drivers = entrants(cars - 1);
  return new Race({ stopRequired: true,
    laps, drivers, difficulty: 'medium', gridOrder: gridOrder('back', drivers, 'medium', seed), seed, trackId: 'monza',
    startingSlick: 'hard', incidents: frequency, drama, playerAi: skillFor({ ...PLAYER_DRIVER, rating: 0.5 }, 'medium', seed),
  }, player);
}

function run(race: Race) {
  const flags: Flag[] = [];
  race.onEvent = (e) => { if (e.type === 'flag') flags.push(e.flag); };
  const cmd = createCommand();
  for (let step = 0; step < 500 * 900 && race.phase !== 'complete'; step++) race.step(cmd);
  return flags;
}

describe('race drama', () => {
  it('every race has its own: the seed decides how many events, which kinds, and when', () => {
    const plans = new Map<number, string>();
    for (let seed = 1; seed <= 40; seed++) plans.set(seed, dramaRace(2, 10, seed, undefined, 'high').incidents.schedule.map((e) => `${e.kind}@${e.at.toFixed(2)}`).join(','));
    const counts = new Set([...plans.values()].map((p) => (p ? p.split(',').length : 0)));
    const kinds = new Set([...plans.values()].join(',').split(',').filter(Boolean).map((e) => e.split('@')[0]));
    expect(counts.has(1) && counts.has(2), 'some have one, some two').toBe(true);
    expect(kinds.size, 'different kinds of trouble').toBeGreaterThanOrEqual(4);
    expect(new Set(plans.values()).size, 'plans differ from race to race').toBeGreaterThan(25);
    // Same seed, same race.
    expect(dramaRace(2, 10, 7, undefined, 'normal').incidents.schedule).toEqual(dramaRace(2, 10, 7, undefined, 'normal').incidents.schedule);
    // Never in the opening lap, and events are spread out rather than bunched.
    for (let seed = 1; seed <= 40; seed++) {
      const sch = dramaRace(2, 10, seed, undefined, 'high').incidents.schedule.filter((e) => e.kind !== 'startcrash');
      for (const e of sch) expect(e.at).toBeGreaterThan(0.1);
      for (let i = 1; i < sch.length; i++) expect(sch[i].at - sch[i - 1].at).toBeGreaterThan(0.01);
    }
  });

  it('on the normal setting most races are clean: a caution is an occasion', () => {
    let eventful = 0;
    const N = 150;
    for (let seed = 1; seed <= N; seed++) if (dramaRace(2, 10, seed, undefined, 'normal').incidents.schedule.length) eventful++;
    expect(eventful / N).toBeGreaterThan(0.25);
    expect(eventful / N).toBeLessThan(0.5);
  });

  it('a caution comes when strategies can split: some have stopped, others are about to', () => {
    let seed = 1;
    while (!dramaRace(2, 8, seed, undefined, 'high').incidents.schedule.some((e) => e.kind !== 'startcrash')) seed++;
    const race = dramaRace(12, 8, seed, undefined, 'high');
    let at: { stopped: number; waiting: number; n: number } | null = null;
    const cmd = createCommand();
    for (let step = 0; step < 500 * 1500 && race.phase !== 'complete' && !at; step++) {
      race.step(cmd);
      if (race.incidents.incidents.length && !at) {
        const live = race.cars.filter((c) => c.stint && !c.finished && !c.retired);
        at = {
          n: live.length, stopped: live.filter((c) => c.stint!.stops > 0).length,
          waiting: live.filter((c) => c.stint!.stops === 0 && Number.isFinite(c.stint!.boxLap) && race.lapOf(c) >= c.stint!.boxLap - 2).length,
        };
      }
    }
    expect(at, 'the event fired').not.toBeNull();
    expect(at!.stopped / at!.n, 'some had already stopped').toBeGreaterThanOrEqual(0.15);
    expect(at!.waiting / at!.n, 'and others were about to').toBeGreaterThanOrEqual(0.25);
  }, 400_000);

  it('an engine failure stops the car, retires it, brings a caution and clears', () => {
    const race = dramaRace(10, 4, 3, ['engine']);
    const flags = run(race);
    const inc = race.incidents.incidents.find((i) => i.cause === 'engine');
    expect(inc, 'an engine incident').toBeDefined();
    expect(inc!.retire).toBe(true);
    expect(race.cars[inc!.car].retired).toBe(true);
    expect(flags).toContain('yellow');
    expect(race.incidents.incidents.every((i) => i.cleared)).toBe(true);
    expect(race.phase).toBe('complete');
    expect(race.control.notices.some((n) => /engine failure/.test(n.text))).toBe(true);
  }, 240_000);

  it('a puncture leaves debris and a limping car that pits for new tyres; nobody is held or retired', () => {
    const race = dramaRace(10, 4, 3, ['puncture']);
    const flags = run(race);
    const inc = race.incidents.incidents.find((i) => i.cause === 'puncture');
    expect(inc, 'a puncture incident').toBeDefined();
    expect(inc!.holds).toBe(false);
    expect(inc!.debris).toBe(true);
    expect(['vsc', 'yellow']).toContain(flags.find((f) => f !== 'green'));
    const car = race.cars[inc!.car];
    expect(car.retired).toBe(false);
    expect(car.stint!.stops, 'the limping car pitted').toBeGreaterThanOrEqual(1);
    expect(car.ai!.limp, 'and is back to full pace on new tyres').toBe(1);
    expect(race.phase).toBe('complete');
  }, 240_000);

  it('debris on the track brings a caution without any car stopping', () => {
    const race = dramaRace(10, 4, 3, ['debris']);
    const flags = run(race);
    const inc = race.incidents.incidents.find((i) => i.cause === 'debris');
    expect(inc).toBeDefined();
    expect(inc!.holds).toBe(false);
    expect(race.cars[inc!.car].retired).toBe(false);
    expect(flags.some((f) => f !== 'green')).toBe(true);
    expect(inc!.cleared).toBe(true);
    expect(race.phase).toBe('complete');
  }, 240_000);

  it('a lap-one brake failure into the first corner is a start-line crash', () => {
    const race = dramaRace(14, 3, 3, ['startcrash']);
    const flags = run(race);
    const first = race.incidents.incidents[0];
    expect(first, 'an incident').toBeDefined();
    expect(first.startedAt).toBeLessThan(60);
    expect(flags).toContain('yellow');
    expect(race.phase).toBe('complete');
  }, 240_000);
});

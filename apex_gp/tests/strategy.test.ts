import { describe, expect, it } from 'vitest';
import { createDefaultSimulation } from '../src/sim/factory';
import { createCommand } from '../src/sim/commands';
import { AI_ASSISTS, Race } from '../src/sim/race/race';
import { PLAYER_DRIVER, skillFor } from '../src/sim/race/roster';
import { entrants, gridOrder } from '../src/sim/race/weekend';
import { Rng } from '../src/sim/math/rng';
import { bestStop, decide, pitLoss, planCar, type Situation } from '../src/sim/race/strategy';
import { StrategyCalls } from '../src/ui/engineerStrategy';
import { seconds, strategyLines, say3, plain } from '../src/ui/engineerLines';

describe('planned stops', () => {
  it('a soft start stops earlier than a hard start, and the stop is always inside the race', () => {
    for (const laps of [3, 5, 10, 20]) {
      const soft = bestStop('soft', laps, 89, 26), hard = bestStop('hard', laps, 89, 26);
      expect(soft.boxLap).toBeLessThanOrEqual(hard.boxLap);
      for (const p of [soft, hard]) { expect(p.boxLap).toBeGreaterThanOrEqual(1); expect(p.boxLap).toBeLessThanOrEqual(laps - 1); expect(p.next).not.toBe(p.start); }
    }
    expect(bestStop('soft', 10, 89, 26).boxLap).toBe(4);
    expect(bestStop('hard', 10, 89, 26).boxLap).toBe(6);
  });

  it('a more expensive stop moves the stop later or keeps it, never earlier', () => {
    expect(bestStop('soft', 20, 89, 45).boxLap).toBeGreaterThanOrEqual(bestStop('soft', 20, 89, 10).boxLap);
  });

  it('the lane costs more the longer and slower it is', () => {
    expect(pitLoss(660, 80, 5783, 89)).toBeGreaterThan(pitLoss(400, 80, 5783, 89));
    expect(pitLoss(660, 60, 5783, 89)).toBeGreaterThan(pitLoss(660, 80, 5783, 89));
    expect(pitLoss(660, 80, 5783, 89)).toBeGreaterThan(20);
    expect(pitLoss(660, 80, 5783, 89)).toBeLessThan(32);
  });

  it('a field splits between softs and hards, with different stop laps, and is the same every time', () => {
    const field = (seed: number) => Array.from({ length: 19 }, (_, i) => planCar(new Rng(seed * 131 + (i + 1) * 17 + 5), 10, 89, 26, true));
    const a = field(7), b = field(7);
    expect(a).toEqual(b);
    expect(new Set(a.map((p) => p.start)).size).toBe(2);
    expect(new Set(a.map((p) => p.boxLap)).size).toBeGreaterThanOrEqual(3);
    for (const p of a) { expect(p.boxLap).toBeGreaterThanOrEqual(1); expect(p.boxLap).toBeLessThanOrEqual(9); }
  });
});

const base: Situation = {
  lap: 4, laps: 10, boxLap: 5, wear: 0.5, stops: 0, caution: false,
  gapAhead: Infinity, aheadStops: 0, aheadInPit: false, gapBehind: Infinity, behindJustPitted: false, extended: 0,
};

describe('live decisions', () => {
  it('does nothing when there is nothing to react to', () => {
    expect(decide({ ...base, wear: 0.3, lap: 2 })).toBeNull();
  });
  it('takes a cheap stop under a VSC or safety car once the tyres have wear', () => {
    expect(decide({ ...base, caution: true, wear: 0.3 })).toEqual({ action: 'pit', reason: 'cheap stop' });
    expect(decide({ ...base, caution: true, wear: 0.1 })).toBeNull();
    expect(decide({ ...base, caution: true, wear: 0.6, lap: 9 })).toBeNull(); // too late to gain anything
  });
  it('undercuts a car it is close behind, when its tyres are worn and the window is near', () => {
    expect(decide({ ...base, gapAhead: 1.5 })).toEqual({ action: 'pit', reason: 'undercut' });
    expect(decide({ ...base, gapAhead: 1.5, wear: 0.2 })).toBeNull();
    expect(decide({ ...base, gapAhead: 1.5, aheadStops: 1 })).toBeNull();
    expect(decide({ ...base, gapAhead: 1.5, aheadInPit: true })).toBeNull();
    expect(decide({ ...base, gapAhead: 3.5 })).toBeNull();
    expect(decide({ ...base, gapAhead: 1.5, lap: 1, boxLap: 8 })).toBeNull(); // window is far away
  });
  it('covers a car behind that has just stopped', () => {
    expect(decide({ ...base, behindJustPitted: true, gapBehind: 1.4, wear: 0.4 })).toEqual({ action: 'pit', reason: 'cover' });
    expect(decide({ ...base, behindJustPitted: true, gapBehind: 6, wear: 0.4 })).toBeNull();
  });
  it('overcuts: stays out a lap in clean air on tyres with life left, at most twice', () => {
    const due = { ...base, lap: 5, boxLap: 5, wear: 0.4, gapAhead: 6, gapBehind: 6 };
    expect(decide(due)).toEqual({ action: 'stay', reason: 'overcut' });
    expect(decide({ ...due, extended: 2 })).toBeNull();
    expect(decide({ ...due, gapBehind: 1 })).toBeNull(); // someone is on its gearbox
    expect(decide({ ...due, wear: 0.7 })).toBeNull();
  });
  it('decides nothing for a car that has already stopped', () => {
    expect(decide({ ...base, stops: 1, caution: true, gapAhead: 1 })).toBeNull();
  });
});

function makeRace(seed: number, cars: number, laps: number, extra: Partial<ConstructorParameters<typeof Race>[0]> = {}) {
  const player = createDefaultSimulation({ ...AI_ASSISTS }, { telemetrySeconds: 1 }, undefined, 'monza');
  const drivers = entrants(cars - 1);
  return new Race({ stopRequired: true,
    laps, drivers, difficulty: 'medium', gridOrder: gridOrder('pole', drivers, 'medium', seed), seed, trackId: 'monza',
    startingSlick: 'hard', penalties: 'off', incidents: 'off', playerAi: skillFor({ ...PLAYER_DRIVER, rating: 0.5 }, 'medium', seed), ...extra,
  }, player);
}
const cmd = createCommand();
const run = (race: Race, seconds: number, each?: () => void) => {
  for (let i = 0, n = Math.round(seconds * 500); i < n && race.phase !== 'complete'; i++) { race.step(cmd); each?.(); }
};

describe('strategy in a race', () => {
  it('the AI starts on a mix of tyres with different planned stop laps', () => {
    const race = makeRace(5, 12, 10);
    const ai = race.cars.filter((c) => !c.isPlayer);
    expect(new Set(ai.map((c) => c.stint!.compound)).size).toBe(2);
    expect(new Set(ai.map((c) => c.stint!.boxLap)).size).toBeGreaterThanOrEqual(2);
    for (const c of ai) expect(c.stint!.next).not.toBe(c.stint!.compound);
  });

  it("the player's suggested box lap comes from the tyre model", () => {
    expect(makeRace(5, 4, 10, { startingSlick: 'soft' }).player.stint!.boxLap).toBe(4);
    expect(makeRace(5, 4, 10, { startingSlick: 'hard' }).player.stint!.boxLap).toBe(6);
  });

  it('under a VSC, worn cars come in for a cheap stop', () => {
    const race = makeRace(9, 10, 6, { controlDrill: true });
    run(race, 15);
    for (const c of race.cars) if (c.ai && c.stint) c.stint.wear = 0.45;
    let saw = false;
    run(race, 60, () => { if (race.control.flag === 'vsc' || race.control.flag === 'safety') saw = true; });
    expect(saw).toBe(true);
    expect([...race.strategy.reasons.values()]).toContain('cheap stop');
  }, 120_000);

  it('the pit approach stays on the circuit: no barrier hits, no caution, whatever the traffic', () => {
    // Regression: the approach starts inside the last corner. It used to be anchored only within a metre of the
    // approach start and ran at full throttle, so cars ran off the outside of the corner into the barrier.
    for (const [seed, cars, laps] of [[21, 6, 3], [13, 12, 5]] as const) {
      const race = makeRace(seed, cars, laps, { penalties: 'standard' });
      let worst = 0;
      run(race, 700, () => { for (const c of race.cars) if (c.stint?.guiding && !c.stint.active) worst = Math.max(worst, Math.abs(c.sim.lateral)); });
      expect(race.phase, 'seed ' + seed).toBe('complete');
      expect(worst, 'seed ' + seed).toBeLessThan(8.5); // worn tyres run a shade wider; the barrier is at 24 m
      expect(race.cars.map((c) => c.sim.wallHits), 'seed ' + seed).toEqual(race.cars.map(() => 0));
      expect(race.control.notices.filter((n) => /safety|VSC/i.test(n.text)), 'seed ' + seed).toEqual([]);
      expect(race.cars.every((c) => c.stint!.stops === 1)).toBe(true);
    }
  }, 300_000);

  it('is deterministic: the same seed gives the same decisions', () => {
    const go = () => { const r = makeRace(13, 8, 5); run(r, 120); return [...r.strategy.reasons.entries()].join(';') + '|' + r.cars.map((c) => c.stint!.stops + ':' + c.stint!.boxLap).join(','); };
    expect(go()).toBe(go());
  }, 120_000);
});

describe('engineer strategy calls', () => {
  const said: string[] = [];
  const spy = (t: string) => { said.push(t); };

  it('speaks gaps and tyre life in words', () => {
    expect(seconds(1.2)).toBe('one point two');
    expect(seconds(0.8)).toBe('zero point eight');
    expect(seconds(2)).toBe('two');
    expect(say3('VAN')).toBe('V A N');
    expect(plain(strategyLines.gaps(1.2, Infinity))).toBe('Gap ahead one point two.');
    expect(plain(strategyLines.gaps(Infinity, 0.8))).toBe('Gap behind zero point eight.');
    expect(plain(strategyLines.gaps(1.2, 0.8))).toMatch(/ahead.*behind/);
  });

  it('calls tyre life once per stint, and a cheap stop once per caution', () => {
    said.length = 0;
    const race = makeRace(3, 6, 8, { controlDrill: true });
    const calls = new StrategyCalls();
    run(race, 14, () => calls.update(race, spy));
    race.player.stint!.wear = 0.55;
    calls.update(race, spy); calls.update(race, spy);
    expect(said.filter((t) => /half used/.test(t)).length).toBe(1);
    race.player.stint!.wear = 0.9;
    calls.update(race, spy); calls.update(race, spy);
    expect(said.filter((t) => /nearly gone/.test(t)).length).toBe(1);
    run(race, 60, () => calls.update(race, spy));
    expect(said.filter((t) => /stop now costs us less/.test(t)).length).toBeLessThanOrEqual(2);
  }, 120_000);

  it('says nothing before the lights go out', () => {
    said.length = 0;
    const race = makeRace(3, 6, 8);
    race.player.stint!.wear = 0.9;
    new StrategyCalls().update(race, spy);
    expect(said).toEqual([]);
  });
});

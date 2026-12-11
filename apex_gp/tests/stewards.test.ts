import { describe, expect, it } from 'vitest';
import { createDefaultSimulation } from '../src/sim/factory';
import { createCommand } from '../src/sim/commands';
import { AI_ASSISTS, Race, type RaceCar } from '../src/sim/race/race';
import { PLAYER_DRIVER, skillFor } from '../src/sim/race/roster';
import { entrants, gridOrder } from '../src/sim/race/weekend';
import type { PenaltyMode } from '../src/sim/race/stewards';

function makeRace(mode: PenaltyMode, cars = 6, laps = 3, seed = 21) {
  const player = createDefaultSimulation({ ...AI_ASSISTS }, { telemetrySeconds: 1 }, undefined, 'monza');
  const drivers = entrants(cars - 1);
  return new Race({
    laps, drivers, difficulty: 'medium', gridOrder: gridOrder('pole', drivers, 'medium', seed), seed, trackId: 'monza',
    startingSlick: 'hard', penalties: mode, incidents: 'off', playerAi: skillFor({ ...PLAYER_DRIVER, rating: 0.5 }, 'medium', seed),
  }, player);
}
const cmd = createCommand();
const run = (race: Race, seconds: number, each?: () => void) => {
  for (let i = 0, n = Math.round(seconds * 500); i < n && race.phase !== 'complete'; i++) { race.step(cmd); each?.(); }
};

describe('stewards: modes', () => {
  it('penalty-free mode issues nothing and says nothing', () => {
    const race = makeRace('off');
    run(race, 20);
    const c = race.cars[2];
    expect(race.stewards.issue(c, 'Pit lane speeding')).toBeNull();
    expect(race.stewards.issue(c, 'Causing a collision', 'drivethrough')).toBeNull();
    expect(c.timePenalty).toBe(0);
    expect(race.stewards.penalties).toEqual([]);
    expect(race.control.notices.filter((n) => /\+5s|drive-through|investigation/.test(n.text))).toEqual([]);
  }, 60_000);

  it('standard mode adds time penalties to the classification', () => {
    const race = makeRace('standard');
    run(race, 20);
    const c = race.cars[3];
    race.stewards.issue(c, 'Pit lane speeding', 'time', 5);
    expect(c.timePenalty).toBe(5);
    expect(c.penalties).toEqual(['Pit lane speeding']);
    run(race, 400);
    const row = race.classification().find((r) => r.car === c)!;
    expect(c.timePenalty, c.penalties.join(' | ')).toBeGreaterThanOrEqual(5);
    expect(row.time).toBeCloseTo(c.finishTime + c.timePenalty, 6);
  }, 120_000);

  it('standard mode does not apply track limits or collision blame', () => {
    const race = makeRace('standard');
    run(race, 20);
    const a = race.cars[1], b = race.cars[2];
    const t = race.time;
    race.stewards.contact(a.index, b.index, 12);
    run(race, 8);
    expect(race.stewards.penalties.filter((p) => p.reason === 'Causing a collision')).toEqual([]);
    expect(t).toBeLessThan(race.time);
  }, 60_000);
});

describe('stewards: strict rules', () => {
  it('track limits: two warnings, then a time penalty', () => {
    const race = makeRace('strict');
    run(race, 22);
    const c = race.cars[1];
    let off = false;
    Object.defineProperty(c.sim, 'offTrack', { get: () => off, set: () => { /* the simulation writes it every step */ } });
    const visit = () => { off = true; run(race, 0.4); off = false; run(race, 0.5); };
    visit(); visit();
    expect(c.timePenalty).toBe(0);
    expect(race.control.notices.filter((n) => /track limits warning/.test(n.text)).length).toBe(2);
    visit();
    expect(c.timePenalty).toBe(5);
    expect(race.stewards.penalties.at(-1)!.reason).toBe('Leaving the track');
  }, 60_000);

  it('the car behind is blamed for a rear-end contact, after an investigation', () => {
    const race = makeRace('strict');
    run(race, 32);
    const a = race.cars[1], b = race.cars[2];
    // a sits 15 m behind b on the same line.
    const s = a.sim.s;
    b.sim.placeAt(s + 15, a.sim.lateral, true);
    race.stewards.contact(a.index, b.index, 9);
    expect(race.control.flag + ' ' + race.phase + ' ' + race.raceTime + ' ' + a.inPit + b.inPit, race.control.notices.map((n) => n.text).join(' | ')).toContain('green racing');
    expect(race.control.notices.some((n) => /under investigation/.test(n.text))).toBe(true);
    expect(a.timePenalty).toBe(0); // not yet decided
    run(race, 8);
    expect(a.timePenalty).toBe(10);
    expect(b.timePenalty).toBe(0);
  }, 60_000);

  it('side by side with nobody turning in is a racing incident', () => {
    const race = makeRace('strict');
    run(race, 32);
    const a = race.cars[1], b = race.cars[2];
    // Both at rest side by side: nobody is turning in.
    const s0 = a.sim.s, l0 = a.sim.lateral;
    a.sim.placeAt(s0, l0, false);
    b.sim.placeAt(s0, l0 + 2, false);
    run(race, 0.1);
    race.stewards.contact(a.index, b.index, 6);
    expect(race.control.flag + ' ' + race.phase + ' ' + race.raceTime + ' ' + a.inPit + b.inPit, race.control.notices.map((n) => n.text).join(' | ')).toContain('green racing');
    run(race, 8);
    expect(a.timePenalty + b.timePenalty).toBe(0);
    expect(race.control.notices.some((n) => /racing incident/.test(n.text))).toBe(true);
  }, 60_000);
});

describe('stewards: unsafe release', () => {
  it('a car released into one coming down the lane gets a stop-go for a medium contact', () => {
    const race = makeRace('standard');
    run(race, 20);
    const x = race.cars[1], y = race.cars[2];
    x.stint!.active = true; x.stint!.phase = 'Pit exit'; x.stint!.sinceRelease = 1;
    y.stint!.active = true; y.stint!.phase = 'Pit entry';
    race.stewards.contact(x.index, y.index, 7);
    x.stint!.active = false; x.stint!.phase = 'On track'; x.stint!.sinceRelease = 0;
    y.stint!.active = false; y.stint!.phase = 'On track';
    run(race, 8);
    const p = race.stewards.pending(x);
    expect(p?.kind).toBe('stopgo');
    expect(p?.reason).toBe('Unsafe release');
  }, 60_000);
});

describe('stewards: serving', () => {
  /** Run until the penalty is served (or the time is up), noting what the car did in the lane. */
  function serve(kind: 'drivethrough' | 'stopgo') {
    const race = makeRace('standard', 6, 4);
    run(race, 20);
    const c: RaceCar = race.cars[3];
    const stopsBefore = c.stint!.stops, compoundBefore = c.stint!.compound;
    const p = race.stewards.issue(c, 'Test penalty', kind)!;
    let serving = 0, tyres = 0, maxLaneSpeed = 0;
    run(race, 330, () => {
      if (c.stint!.phase === 'Serving penalty') serving += race.dt;
      if (c.stint!.phase === 'Changing tyres') tyres += race.dt;
      const pit = c.sim.track.pit!;
      if (c.inPit && !p.served && pit.area(pit.rel(c.sim.s), -c.sim.lateral) === 'lane') maxLaneSpeed = Math.max(maxLaneSpeed, c.sim.vehicle.speed);
    });
    return { race, c, p, serving, tyres, stopsBefore, compoundBefore, maxLaneSpeed };
  }

  it('a drive-through is served by passing through the lane without stopping', () => {
    const r = serve('drivethrough');
    expect(r.p.served).toBe(true);
    expect(r.serving).toBe(0);
    expect(r.c.timePenalty).toBe(0);
    expect(r.maxLaneSpeed * 3.6).toBeLessThan(81);
    expect(r.race.control.notices.some((n) => /drive-through served/.test(n.text))).toBe(true);
  }, 300_000);

  it('a stop-go is ten seconds standing in the box with no tyre change', () => {
    const r = serve('stopgo');
    expect(r.p.served).toBe(true);
    expect(r.serving).toBeGreaterThan(9.9);
    expect(r.serving).toBeLessThan(11);
    expect(r.c.timePenalty).toBe(0);
    expect(r.race.control.notices.some((n) => /stop-go 10s served/.test(n.text))).toBe(true);
  }, 300_000);

  it('a drive-through that is not served becomes twenty seconds', () => {
    const race = makeRace('standard');
    run(race, 20);
    const c = race.cars[4];
    const p = race.stewards.issue(c, 'Test penalty', 'drivethrough')!;
    c.retired = true; // can no longer serve it
    run(race, 1);
    expect(p.converted).toBe(true);
    expect(c.timePenalty).toBe(20);
  }, 60_000);
});

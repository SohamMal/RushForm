import { describe, expect, it } from 'vitest';
import { writeFileSync } from 'node:fs';
import { createDefaultSimulation } from '../src/sim/factory';
import { createCommand } from '../src/sim/commands';
import { AI_ASSISTS, Race, type RaceEvent } from '../src/sim/race/race';
import { PLAYER_DRIVER, skillFor } from '../src/sim/race/roster';
import { entrants, gridOrder } from '../src/sim/race/weekend';
import type { Flag } from '../src/sim/race/raceControl';
import type { DramaKind } from '../src/sim/race/incidents';

function incidentRace(cars: number, laps: number, seed: number, incidents: 'off' | 'high', hook?: (race: Race) => void, drama?: readonly DramaKind[]) {
  const player = createDefaultSimulation({ ...AI_ASSISTS }, { telemetrySeconds: 1 }, undefined, 'monza');
  const drivers = entrants(cars - 1);
  const race = new Race({ stopRequired: true,
    laps, drivers, difficulty: 'medium', gridOrder: gridOrder('back', drivers, 'medium', seed), seed, trackId: 'monza',
    startingSlick: 'hard', incidents, drama, playerAi: skillFor({ ...PLAYER_DRIVER, rating: 0.5 }, 'medium', seed),
  }, player);
  const flags: Flag[] = [];
  const events: RaceEvent[] = [];
  race.onEvent = (e) => { events.push(e); if (e.type === 'flag') flags.push(e.flag); };
  const cmd = createCommand();
  for (let step = 0; step < 500 * 900 && race.phase !== 'complete'; step++) { race.step(cmd); hook?.(race); }
  return { race, flags, events };
}

describe('race incidents (Brianza Park)', () => {
  it('a race with incidents off stays green', () => {
    const r = incidentRace(10, 3, 11, 'off');
    expect(r.race.incidents.incidents.length).toBe(0);
  }, 240_000);

  it('a staged crash comes out of the physics, is flagged, cleared, and the race completes', () => {
    let lappedCar = -1;
    // Seed 3: one staged crash and one safety car with a lapped car in the queue. The scenario depends on the seed.
    const r = incidentRace(10, 4, 3, 'high', (race) => {
      for (const c of race.cars) if (c.stint) { c.stint.wear = 0; c.stint.boxLap = Infinity; } // about race control: no wear or stops to spread the field
      // Put one car a lap down (as if the leader had lapped it) once the race is under way.
      if (lappedCar < 0 && race.raceTime > 15) {
        const last = race.order[race.order.length - 1];
        lappedCar = last.index; last.dist -= race.length;
      }
    }, ['brakes']);
    const inc = r.race.incidents.incidents;
    writeFileSync(`${process.env.TEMP ?? '.'}/apex-incidents.txt`, JSON.stringify([ inc.map((i) => ({ car: r.race.cars[i.car].driver.code, s: Math.round(i.s), sector: i.sector, sev: i.severity, impact: Math.round(i.impact), blocks: i.blocksTrack, debris: i.debris, retire: i.retire, t: Math.round(i.startedAt), cleared: i.cleared })), r.flags.join(' > '), r.race.phase, r.race.cars.map((c) => c.driver.code + ':' + (c.retired ? 'RET' : c.lapsDone + '/' + c.rejoins))
, r.race.time, r.race.control.notices.map((n) => Math.round(n.time) + ' ' + n.text), r.race.cars.filter((c) => !c.finished && !c.retired).map((c) => ({ car: c.driver.code, s: Math.round(c.sim.s), lat: Math.round(c.sim.lateral), v: Math.round(c.sim.vehicle.speed), pit: c.inPit, phase: c.stint?.phase, hold: c.stint?.holdTime, stops: c.stint?.stops, stuck: c.stuckTime, rej: c.rejoins, dist: Math.round(c.dist) }))]));
    expect(inc.length).toBeGreaterThanOrEqual(1);
    expect(r.flags).toContain('yellow');
    expect(inc.every((i) => i.cleared)).toBe(true);
    expect(r.flags[r.flags.length - 1]).toBe('green');
    expect(r.race.phase).toBe('complete');
    const notes = r.race.control.notices.map((n) => n.text);
    // Safety car: the pit lane closes, then opens once the field has formed up, then lapped cars are waved past.
    expect(r.flags).toContain('safety');
    expect(notes).toContain('Pit lane closed');
    expect(notes).toContain('Pit lane open');
    expect(notes.indexOf('Pit lane closed')).toBeLessThan(notes.indexOf('Pit lane open'));
    expect(notes).toContain('Lapped cars may overtake');
    const lapped = r.race.cars[lappedCar];
    expect(lapped.penalties.filter((p) => /Passing/.test(p))).toEqual([]);
    expect(r.race.cars.flatMap((c) => c.penalties)).not.toContain('Entered the closed pit lane');
    for (const i of inc) if (i.retire) expect(r.race.cars[i.car].retired).toBe(true);
  }, 240_000);

  it('a crash by the player brings marshals and a truck but never takes the car away', () => {
    const player = createDefaultSimulation({ ...AI_ASSISTS }, { telemetrySeconds: 1 }, undefined, 'monza');
    const drivers = entrants(5);
    const race = new Race({ stopRequired: true, laps: 3, drivers, difficulty: 'medium', gridOrder: gridOrder('pole', drivers, 'medium', 3), seed: 3, trackId: 'monza', startingSlick: 'hard', incidents: 'normal' }, player);
    const cmd = createCommand();
    for (let i = 0; i < 500 * 14; i++) race.step(cmd);
    race.player.sim.placeAt(1500, 1.5, false);
    race.player.impact = 30;
    for (let i = 0; i < 500 * 6; i++) race.step(cmd);
    const inc = race.incidents.incidents.find((i) => i.player);
    expect(inc).toBeDefined();
    expect(inc!.retire).toBe(false);
    expect(race.player.retired).toBe(false);
    expect(race.control.flag).not.toBe('green');
    expect(race.control.yellow.some(Boolean)).toBe(true);
    // The crew finishes in the end and the incident is cleared, still without moving the player.
    for (let i = 0; i < 500 * 60 && !inc!.cleared; i++) race.step(cmd);
    expect(inc!.cleared).toBe(true);
    expect(race.player.retired).toBe(false);
  }, 120_000);
});

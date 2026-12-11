import { describe, expect, it } from 'vitest';
import { writeFileSync } from 'node:fs';
import { createDefaultSimulation } from '../src/sim/factory';
import { createCommand } from '../src/sim/commands';
import { AI_ASSISTS, Race, type RaceEvent } from '../src/sim/race/race';
import { PLAYER_DRIVER, skillFor } from '../src/sim/race/roster';
import { entrants, gridOrder } from '../src/sim/race/weekend';
import type { Flag } from '../src/sim/race/raceControl';

function incidentRace(cars: number, laps: number, seed: number, incidents: 'off' | 'high') {
  const player = createDefaultSimulation({ ...AI_ASSISTS }, { telemetrySeconds: 1 }, undefined, 'monza');
  const drivers = entrants(cars - 1);
  const race = new Race({
    laps, drivers, difficulty: 'medium', gridOrder: gridOrder('back', drivers, 'medium', seed), seed, trackId: 'monza',
    startingSlick: 'hard', incidents, playerAi: skillFor({ ...PLAYER_DRIVER, rating: 0.5 }, 'medium', seed),
  }, player);
  const flags: Flag[] = [];
  const events: RaceEvent[] = [];
  race.onEvent = (e) => { events.push(e); if (e.type === 'flag') flags.push(e.flag); };
  const cmd = createCommand();
  for (let step = 0; step < 500 * 900 && race.phase !== 'complete'; step++) race.step(cmd);
  return { race, flags, events };
}

describe('race incidents (Parco Reale)', () => {
  it('a race with incidents off stays green', () => {
    const r = incidentRace(10, 3, 11, 'off');
    expect(r.race.incidents.incidents.length).toBe(0);
  }, 240_000);

  it('a staged crash comes out of the physics, is flagged, cleared, and the race completes', () => {
    const r = incidentRace(10, 4, 11, 'high');
    const inc = r.race.incidents.incidents;
    writeFileSync(`${process.env.TEMP ?? '.'}/apex-incidents.txt`, JSON.stringify([ inc.map((i) => ({ car: r.race.cars[i.car].driver.code, s: Math.round(i.s), sector: i.sector, sev: i.severity, impact: Math.round(i.impact), blocks: i.blocksTrack, debris: i.debris, retire: i.retire, t: Math.round(i.startedAt), cleared: i.cleared })), r.flags.join(' > '), r.race.phase, r.race.cars.map((c) => c.driver.code + ':' + (c.retired ? 'RET' : c.lapsDone + '/' + c.rejoins))
, r.race.time, r.race.cars.filter((c) => !c.finished && !c.retired).map((c) => ({ car: c.driver.code, s: Math.round(c.sim.s), lat: Math.round(c.sim.lateral), v: Math.round(c.sim.vehicle.speed), pit: c.inPit, phase: c.stint?.phase, hold: c.stint?.holdTime, stops: c.stint?.stops, stuck: c.stuckTime, rej: c.rejoins, dist: Math.round(c.dist) }))]));
    expect(inc.length).toBeGreaterThanOrEqual(1);
    expect(r.flags).toContain('yellow');
    expect(inc.every((i) => i.cleared)).toBe(true);
    expect(r.flags[r.flags.length - 1]).toBe('green');
    expect(r.race.phase).toBe('complete');
    for (const i of inc) if (i.retire) expect(r.race.cars[i.car].retired).toBe(true);
  }, 240_000);
});

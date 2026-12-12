import { describe, expect, it } from 'vitest';
import { createDefaultSimulation } from '../src/sim/factory';
import { createCommand } from '../src/sim/commands';
import { AI_ASSISTS, GRID_SPACING, Race } from '../src/sim/race/race';
import { entrants, gridOrder, sanitizeWeekend } from '../src/sim/race/weekend';

function make(grid: 'pole' | 'back', formationLap = true, cars = 6) {
  const player = createDefaultSimulation({ ...AI_ASSISTS }, { telemetrySeconds: 1 }, undefined, 'monza');
  const drivers = entrants(cars - 1);
  const race = new Race({ laps: 3, drivers, difficulty: 'medium', gridOrder: gridOrder(grid, drivers, 'medium', 4), seed: 4, trackId: 'monza', penalties: 'strict', incidents: 'off', startingSlick: 'soft', formationLap }, player);
  const stages: string[] = [];
  race.onEvent = (e) => { if (e.type === 'formation') stages.push(e.stage); };
  return { race, player, stages };
}

describe('formation lap', () => {
  it('is off unless asked for, and on by default in the race menu', () => {
    expect(make('pole', false).race.phase).toBe('grid');
    expect(sanitizeWeekend({}).formation).toBe(true);
    expect(sanitizeWeekend({ formation: false }).formation).toBe(false);
  });

  it('brings the field round in grid order, parks the player, and leads into a normal start', () => {
    const { race, player, stages } = make('pole');
    // A player who pulls away gently and then holds a modest speed, steering like the computer drivers would.
    const cmd = createCommand();
    const track = player.track;
    const order = () => race.cars.slice().sort((a, b) => a.gridSlot - b.gridSlot).map((c) => c.index);
    let overtaken = false;
    let steps = 0;
    while (race.phase === 'formation' && steps < 500 * 400) {
      const v = player.vehicle;
      const ahead = track.poseAt(player.s + 8 + 0.3 * v.speed, 0);
      const dx = ahead.x - v.x, dy = ahead.y - v.y;
      const alpha = Math.atan2(-Math.sin(v.yaw) * dx + Math.cos(v.yaw) * dy, Math.cos(v.yaw) * dx + Math.sin(v.yaw) * dy);
      cmd.steer = Math.max(-1, Math.min(1, alpha * 2.5));
      cmd.throttle = v.speed < 22 ? 0.4 : 0;
      cmd.brake = v.speed > 26 ? 0.3 : 0;
      race.step(cmd);
      steps++;
      if (steps % 500 === 0 && race.phase === 'formation') {
        const behind = race.cars.filter((c) => !c.isPlayer).sort((a, b) => a.gridSlot - b.gridSlot);
        for (let i = 1; i < behind.length; i++) if (behind[i].dist > behind[i - 1].dist) overtaken = true;
      }
    }
    expect(stages).toEqual(['start', 'parking', 'done']);
    expect(overtaken).toBe(false);
    expect(steps / 500).toBeLessThan(360); // nobody was left behind waiting for the time limit
    expect(race.phase).toBe('grid');
    expect(race.raceTime).toBe(0);
    const bySlot = order().map((i) => race.cars[i]);
    expect(bySlot[0].dist - bySlot[1].dist).toBeCloseTo(GRID_SPACING, 1);
    for (const c of race.cars) { expect(c.sim.vehicle.speed).toBeLessThan(0.1); expect(c.stint!.wear).toBeLessThan(0.001); expect(c.penalties).toEqual([]); }
    while (race.phase !== 'racing') race.step(createCommand());
    for (let i = 0; i < 500 * 5; i++) race.step(createCommand());
    expect(Math.max(...race.cars.filter((c) => !c.isPlayer).map((c) => c.sim.vehicle.speed))).toBeGreaterThan(30); // no speed limit left on them
  }, 180_000);

  it('can be skipped at any moment, putting everyone straight back on the grid', () => {
    const { race, stages } = make('back');
    const start = race.cars.map((c) => c.dist);
    const cmd = createCommand();
    for (let i = 0; i < 500 * 20; i++) race.step(cmd);
    expect(race.cars.some((c) => !c.isPlayer && c.dist > start[c.index] + 100)).toBe(true);
    race.skipFormation();
    expect(race.phase).toBe('grid');
    expect(stages).toEqual(['start', 'waiting', 'done']); // idle player: nudged once
    race.cars.forEach((c) => expect(c.dist).toBeCloseTo(start[c.index], 1));
  });

  it('nudges a player who does not set off', () => {
    const { race, stages } = make('back');
    const cmd = createCommand();
    for (let i = 0; i < 500 * 12; i++) race.step(cmd);
    expect(stages).toContain('waiting');
  });
});

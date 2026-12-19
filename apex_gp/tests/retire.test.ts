import { describe, expect, it } from 'vitest';
import { createDefaultSimulation } from '../src/sim/factory';
import { createCommand } from '../src/sim/commands';
import { AI_ASSISTS, Race } from '../src/sim/race/race';
import { entrants, gridOrder } from '../src/sim/race/weekend';

function makeRace() {
  const player = createDefaultSimulation({ ...AI_ASSISTS }, { telemetrySeconds: 1 }, undefined, 'monza');
  const drivers = entrants(5);
  return new Race({ laps: 3, drivers, difficulty: 'medium', gridOrder: gridOrder('pole', drivers, 'medium', 3), seed: 3, trackId: 'monza', incidents: 'off' }, player);
}

describe('retire from session', () => {
  it('classifies the player last with no points and settles the rest at once', () => {
    const race = makeRace(), cmd = createCommand();
    const events: string[] = [];
    race.onEvent = (e) => events.push(e.type);
    for (let i = 0; i < 20 * 500; i++) race.step(cmd);
    race.retirePlayer();
    race.estimateResult();
    expect(race.phase).toBe('complete');
    expect(events.filter((t) => t === 'complete')).toHaveLength(1);
    const rows = race.classification(), last = rows[rows.length - 1];
    expect(last.car).toBe(race.player);
    expect(last.finished).toBe(false);
    expect(last.points).toBe(0);
    for (const r of rows.slice(0, -1)) {
      expect(r.finished).toBe(true);
      expect(r.laps).toBe(3);
      expect(r.time).toBeGreaterThan(200);
      expect(r.time).toBeLessThan(400);
    }
  }, 60_000);

  it('can retire before the start, and does nothing without a retirement', () => {
    const race = makeRace();
    race.estimateResult();
    expect(race.phase).not.toBe('complete');
    race.retirePlayer();
    race.estimateResult();
    expect(race.classification().at(-1)!.car).toBe(race.player);
    expect(race.phase).toBe('complete');
  });

  it('can settle the rest of the field once the player has taken the flag', () => {
    const race = makeRace();
    race.player.finished = true;
    race.estimateResult();
    expect(race.phase).toBe('complete');
    expect(race.classification().every((r) => r.finished)).toBe(true);
  });
});

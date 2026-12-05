import { describe, expect, it } from 'vitest';
import { createCommand, defaultAssists } from '../src/sim/commands';
import { createDefaultSimulation, loadTrack } from '../src/sim/factory';
import { TestDriver } from '../src/sim/testDriver';

/** The shipped track: real Monza layout (TUMFTM data). Geometry sanity plus a drivable lap. */
describe('Monza (default track)', () => {
  const t = loadTrack('monza');

  it('matches the real circuit length (5.793 km) within 1%', () => {
    expect(Math.abs(t.length - 5793) / 5793).toBeLessThan(0.01);
  });

  it('the scripted test driver completes clean, valid laps', () => {
    const sim = createDefaultSimulation(defaultAssists(), {}, undefined, 'monza');
    const driver = new TestDriver(sim);
    const cmd = createCommand();
    for (let i = 0; i < sim.hz * 400 && sim.timing.lapNumber < 2; i++) sim.step(driver.drive(cmd));
    expect(sim.timing.lapNumber).toBe(2);
    const [, flying] = sim.timing.completedLaps;
    expect(flying.valid).toBe(true);
    expect(sim.wallHits).toBe(0);
    // A conservative scripted driver: slower than a real pole (~1:19) but in the right world.
    console.info(`Monza test-driver flying lap: ${flying.time.toFixed(2)} s`);
    expect(flying.time).toBeGreaterThan(75);
    expect(flying.time).toBeLessThan(150);
  }, 120000);
});

import { describe, expect, it } from 'vitest';
import { createCommand, defaultAssists } from '../src/sim/commands';
import { createTestSimulation } from '../src/sim/factory';
import { TestDriver } from '../src/sim/testDriver';

/**
 * Full-stack scenario: the scripted test driver laps the test circuit. Proves the vehicle,
 * track queries, barriers and timing work together and that laps are repeatable.
 */
function lapRun(laps: number, assists = defaultAssists()) {
  const sim = createTestSimulation(assists);
  const driver = new TestDriver(sim);
  const cmd = createCommand();
  const maxSteps = sim.hz * 120 * laps;
  for (let i = 0; i < maxSteps && sim.timing.lapNumber < laps; i++) sim.step(driver.drive(cmd));
  return sim;
}

describe('scenario: test-driver laps', () => {
  it('completes three valid laps, flying laps consistent, without touching the barriers', () => {
    const sim = lapRun(3);
    expect(sim.timing.lapNumber).toBe(3);
    const [first, a, b] = sim.timing.completedLaps;
    expect(first.valid).toBe(true);
    expect(first.time).toBeGreaterThan(a.time); // standing start
    expect(a.valid).toBe(true);
    expect(b.valid).toBe(true);
    expect(sim.wallHits).toBe(0);
    // Flying lap repeatability.
    expect(Math.abs(a.time - b.time)).toBeLessThan(0.05);
    // Plausible lap time band for a 2.85 km circuit with a conservative driver
    // (F1-level grip since 2026-12-04: about 51 s; was 55+ s on the softer car).
    expect(b.time).toBeGreaterThan(45);
    expect(b.time).toBeLessThan(110);
  }, 60000);

  it('is deterministic across runs', () => {
    const a = lapRun(1), b = lapRun(1);
    expect(a.timing.lastLap).toBe(b.timing.lastLap);
    expect(a.vehicle.x).toBe(b.vehicle.x);
  }, 60000);

  it('laps without any assists when the driver applies throttle progressively', () => {
    const sim = lapRun(2, { autoShift: true, braking: 'off', abs: 'off', tractionControl: 'off', steering: 'off' });
    expect(sim.timing.lapNumber).toBe(2);
    expect(sim.wallHits).toBe(0);
    expect(sim.timing.completedLaps[1].valid).toBe(true);
  }, 60000);
});

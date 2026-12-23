import { describe, expect, it } from 'vitest';
import { createCommand } from '../src/sim/commands';
import { createDefaultSimulation } from '../src/sim/factory';
import { FixedStepLoop } from '../src/sim/loop';
import { Rng } from '../src/sim/math/rng';
import { AI_ASSISTS, Race } from '../src/sim/race/race';
import { PLAYER_DRIVER, skillFor } from '../src/sim/race/roster';
import { entrants, gridOrder } from '../src/sim/race/weekend';
import { TestDriver } from '../src/sim/testDriver';
import { Rain } from '../src/render/rain';

/**
 * Determinism: the same inputs must give the same simulation, whatever the frame rate that drives the fixed-step loop, and
 * whatever happens in the renderer. Everything is compared with toBe / toEqual (exact), never with a tolerance.
 */

/** Frame-time sequences (s): constant rates and a jittery one, as a browser delivers them. */
function frameTimes(kind: string, seed = 1): () => number {
  if (kind === 'jitter') { const r = new Rng(seed); return () => 0.004 + 0.036 * r.next(); }
  const dt = 1 / Number(kind);
  return () => dt;
}

/** Drive `stepOnce` through a FixedStepLoop until exactly `n` steps were taken. */
function runThroughLoop(n: number, kind: string, stepOnce: () => void): { frames: number } {
  const loop = new FixedStepLoop(500), next = frameTimes(kind);
  let taken = 0, frames = 0;
  while (taken < n) {
    frames++;
    loop.advance(next(), () => { if (taken < n) { stepOnce(); taken++; } });
  }
  return { frames };
}

function simFingerprint(sim: ReturnType<typeof createDefaultSimulation>): string {
  const v = sim.vehicle;
  return JSON.stringify([v.x, v.y, v.yaw, v.vx, v.vy, v.gear, v.engineOmega, sim.s, sim.timing.currentLapTime, ...v.wheels.map((w) => w.omega)]);
}

describe('fixed-step loop and the vehicle simulation', () => {
  const N = 1500; // 3 s
  const make = () => {
    const sim = createDefaultSimulation({ ...AI_ASSISTS }, { telemetrySeconds: 1 }, undefined, 'monza');
    const pilot = new TestDriver(sim, 0.9), cmd = createCommand();
    return { sim, step: () => { pilot.drive(cmd); sim.step(cmd); } };
  };

  it('the same inputs twice give exactly the same state', () => {
    const a = make(), b = make();
    for (let i = 0; i < N; i++) { a.step(); b.step(); }
    expect(simFingerprint(a.sim)).toBe(simFingerprint(b.sim));
  });

  it('the state after N steps does not depend on the frame rate that delivered them', () => {
    const ref = make();
    for (let i = 0; i < N; i++) ref.step();
    const want = simFingerprint(ref.sim);
    for (const kind of ['30', '60', '75', '144', '240', 'jitter']) {
      const m = make();
      const { frames } = runThroughLoop(N, kind, m.step);
      expect(frames, kind).toBeGreaterThan(0);
      expect(simFingerprint(m.sim), `frame rate ${kind}`).toBe(want);
    }
  });

  it('a frame longer than the cap drops time but never changes what a step does', () => {
    const loop = new FixedStepLoop(500, 0.1);
    const dts: number[] = [];
    loop.advance(1.0, (dt) => dts.push(dt)); // tab was in the background: 1 s becomes 0.1 s = 50 steps
    expect(dts.length).toBe(50);
    expect(new Set(dts).size).toBe(1);
    expect(dts[0]).toBe(1 / 500);
    expect(loop.droppedTime).toBeCloseTo(0.9, 9);
  });
});

describe('a race from a seed', () => {
  const makeRace = (seed: number) => {
    const player = createDefaultSimulation({ ...AI_ASSISTS }, { telemetrySeconds: 1 }, undefined, 'monza');
    const drivers = entrants(5);
    const race = new Race({
      laps: 2, drivers, difficulty: 'medium', gridOrder: gridOrder('back', drivers, 'medium', seed), seed, trackId: 'monza',
      startingSlick: 'hard', incidents: 'high', penalties: 'strict', playerAi: skillFor({ ...PLAYER_DRIVER, rating: 0.5 }, 'medium', seed),
    }, player);
    return race;
  };
  const fingerprint = (r: Race) => JSON.stringify([r.phase, r.time, r.raceTime, r.control.flag, r.order.map((c) => c.index),
    r.cars.map((c) => [c.index, c.sim.vehicle.x, c.sim.vehicle.y, c.sim.vehicle.yaw, c.sim.vehicle.vx, c.dist, c.lapsDone, c.timePenalty, c.retired])]);
  const STEPS = 500 * 14; // 14 s: grid, lights, start and the first corner of Monza
  const cmd = createCommand();

  it('the same seed twice gives exactly the same race', () => {
    const a = makeRace(7), b = makeRace(7);
    for (let i = 0; i < STEPS; i++) { a.step(cmd); b.step(cmd); }
    expect(a.raceTime).toBeGreaterThan(0);
    expect(fingerprint(a)).toBe(fingerprint(b));
  }, 120_000);

  it('a different seed gives a different race (so the comparison above can fail)', () => {
    const a = makeRace(7), b = makeRace(8);
    for (let i = 0; i < STEPS; i++) { a.step(cmd); b.step(cmd); }
    expect(fingerprint(a)).not.toBe(fingerprint(b));
  }, 120_000);

  it('the race does not depend on the frame rate that drives it', () => {
    const ref = makeRace(7);
    for (let i = 0; i < STEPS; i++) ref.step(cmd);
    const want = fingerprint(ref);
    for (const kind of ['30', '144', 'jitter']) {
      const r = makeRace(7);
      runThroughLoop(STEPS, kind, () => r.step(cmd));
      expect(fingerprint(r), `frame rate ${kind}`).toBe(want);
    }
  }, 240_000);
});

describe('presentation code that used Math.random', () => {
  it('the rain streaks are laid out the same way every time', () => {
    const a = new Rain().mesh.geometry.getAttribute('position').array, b = new Rain().mesh.geometry.getAttribute('position').array;
    expect(Array.from(a)).toEqual(Array.from(b));
  });
});

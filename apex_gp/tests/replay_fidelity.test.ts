import { describe, expect, it } from 'vitest';
import { KeyboardShaper, type DigitalKeys } from '../src/input/keyboardShaper';
import { createCommand } from '../src/sim/commands';
import { createDefaultSimulation } from '../src/sim/factory';
import { estimateGrip } from '../src/sim/gripEstimate';
import { TestDriver } from '../src/sim/testDriver';
import { fidelityRun } from '../tools/replayFidelity';
import { restoreFromRow, type TelemetryRow } from '../tools/telemetryState';

/**
 * Replay fidelity. Player incidents are analysed by restoring the car from a 100 Hz telemetry
 * row and replaying the recorded inputs, so these tests check what that restore loses before any
 * conclusion is built on it. The boundary is taken inside an ABS intervention at Monza.
 */
describe('replay fidelity', () => {
  const r = fidelityRun('monza', 'high', 2, 1.0, 0, true);
  const byName = (n: string) => r.results.find((x) => x.name === n)!;

  it('a complete snapshot plus exact per-tick commands reproduces the run exactly', () => {
    expect(r.absCycling).toBe(true);
    const e = byName('full snapshot');
    expect(e.pos2).toBe(0);
    expect(e.beta).toBe(0);
  }, 60000);

  it('a CSV-row restore stays within 2 cm and 0.05 deg over 2 s', () => {
    const e = byName('restoreFromRow (CSV row)');
    expect(e.pos2).toBeLessThan(0.02);
    expect(e.beta).toBeLessThan(0.05);
    // ...and the state it leaves out accounts for all of the difference.
    expect(byName('row + all groups').pos2).toBe(0);
  }, 60000);

  it('replaying raw keyboard events needs the input shaper state at the boundary', () => {
    // Reference: a keyboard driver presses keys on 10 ms frames (as the browser delivers them).
    const assists = { autoShift: true, braking: 'off', abs: 'medium', tractionControl: 'medium', steering: 'off' } as const;
    const make = () => createDefaultSimulation({ ...assists });
    const ref = make(), pilot = new TestDriver(ref, 0.9);
    const p = ref.vehicle.p, grip = estimateGrip(p);
    const sh = new KeyboardShaper(p.steering.maxRoadWheelAngle, p.wheelbase, grip);
    sh.steering = 'off';
    const want = createCommand(), cmd = createCommand();
    const keys: DigitalKeys = { left: false, right: false, throttle: false, brake: false };
    // Boundary: a 10 ms frame after 15 s with the steering mid-ramp, so the shaper state matters.
    const SUB = ref.hz / 100, H = 2 * ref.hz;
    let boundary = -1;
    const trace: { x: number; y: number }[] = [];
    let rowK: TelemetryRow | null = null, rowPrev: TelemetryRow | null = null;
    const tel = ref.telemetry;
    const row = (i: number): TelemetryRow => Object.fromEntries(tel.channels.map((ch, c) => [ch, Math.round(tel.get(i, c) * 10000) / 10000]));
    for (let i = 0; boundary < 0 || i < boundary + H; i++) {
      if (i > 120 * ref.hz) throw new Error('no boundary found');
      if (i % SUB === 0) {
        pilot.drive(want);
        const err = want.steer - sh.steer;
        keys.left = err > 0.03 || (keys.left && err > 0);
        keys.right = err < -0.03 || (keys.right && err < 0);
        keys.throttle = want.throttle > 0.5; keys.brake = want.brake > 0.1;
      }
      sh.update(ref.dt, ref.vehicle.vx, keys);
      cmd.steer = sh.steer; cmd.throttle = sh.throttle; cmd.brake = sh.brake;
      ref.driverInput.device = 0;
      ref.driverInput.keys = (keys.left ? 1 : 0) | (keys.right ? 2 : 0) | (keys.throttle ? 4 : 0) | (keys.brake ? 8 : 0);
      ref.step(cmd);
      if (boundary < 0 && ref.time > 15 && ref.stepCount % SUB === 0 && Math.abs(sh.steer) > 0.15 && (keys.left || keys.right)) boundary = ref.stepCount;
      if (ref.stepCount === boundary) { rowK = row(tel.size - 1); rowPrev = row(tel.size - 2); }
      if (boundary >= 0 && ref.stepCount > boundary) trace.push({ x: ref.vehicle.x, y: ref.vehicle.y });
    }
    // The key channel at 100 Hz: the row written after tick k holds the keys used for ticks k-4..k.
    const n = tel.size, firstRow = n - H / SUB;
    const keyRows = Array.from({ length: H / SUB }, (_, j) => tel.get(firstRow + j, tel.channelIndex('input_keys')));
    expect(tel.get(firstRow, tel.channelIndex('input_device'))).toBe(0);

    const replay = (restoreShaper: boolean) => {
      const s = make();
      restoreFromRow(s, rowK!, rowPrev!);
      const k = new KeyboardShaper(p.steering.maxRoadWheelAngle, p.wheelbase, grip);
      k.steering = 'off';
      if (restoreShaper) { k.steer = rowK!.steer; k.throttle = rowK!.throttle; k.brake = rowK!.brake; }
      const c = createCommand();
      let worst = 0;
      for (let i = 0; i < H; i++) {
        const m = keyRows[Math.floor(i / SUB)];
        k.update(s.dt, s.vehicle.vx, { left: (m & 1) > 0, right: (m & 2) > 0, throttle: (m & 4) > 0, brake: (m & 8) > 0 });
        c.steer = k.steer; c.throttle = k.throttle; c.brake = k.brake;
        s.step(c);
        worst = Math.max(worst, Math.hypot(s.vehicle.x - trace[i].x, s.vehicle.y - trace[i].y));
      }
      return worst;
    };
    const withState = replay(true), without = replay(false);
    expect(withState).toBeLessThan(0.05);
    expect(without).toBeGreaterThan(10 * withState);
  }, 60000);
});

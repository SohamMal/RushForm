import { describe, expect, it } from 'vitest';
import { KeyboardShaper, type DigitalKeys } from '../src/input/keyboardShaper';
import { createCommand, type AssistLevel } from '../src/sim/commands';
import { createTestSimulation } from '../src/sim/factory';
import { TestDriver } from '../src/sim/testDriver';
import { estimateGrip } from '../src/sim/gripEstimate';

/**
 * Drivability with DIGITAL inputs: a bang-bang "keyboard driver" may only press/release keys
 * (with human-like hysteresis), going through the real KeyboardShaper. If the car can lap like
 * this without spinning or hitting a barrier, it is controllable from a keyboard.
 */
function keyboardLap(steering: AssistLevel) {
  const sim = createTestSimulation();
  const pilot = new TestDriver(sim, 0.78);
  const shaper = new KeyboardShaper(sim.vehicle.p.steering.maxRoadWheelAngle, sim.vehicle.p.wheelbase, estimateGrip(sim.vehicle.p));
  shaper.steering = steering;
  const want = createCommand(), cmd = createCommand();
  const keys: DigitalKeys = { left: false, right: false, throttle: false, brake: false };
  let maxBeta = 0;
  for (let i = 0; i < sim.hz * 200 && sim.timing.lapNumber < 2; i++) {
    pilot.drive(want);
    const err = want.steer - shaper.steer;
    // Press towards the wanted steer; hold while still short of it; release near it.
    keys.left = err > 0.03 || (keys.left && err > 0);
    keys.right = err < -0.03 || (keys.right && err < 0);
    // Pedals: tap to track the wanted value (how a skilled keyboard driver modulates).
    keys.throttle = want.throttle > shaper.throttle + 0.05 || (keys.throttle && want.throttle > shaper.throttle);
    keys.brake = want.brake > shaper.brake + 0.05 || (keys.brake && want.brake > shaper.brake);
    shaper.update(sim.dt, sim.vehicle.vx, keys);
    cmd.steer = shaper.steer; cmd.throttle = shaper.throttle; cmd.brake = shaper.brake;
    sim.step(cmd);
    if (sim.vehicle.speed > 10) maxBeta = Math.max(maxBeta, Math.abs(sim.vehicle.sideslip));
  }
  return { sim, maxBetaDeg: (maxBeta * 180) / Math.PI };
}

describe('keyboard drivability', () => {
  it('a digital-input driver laps cleanly with the steering assist', () => {
    const { sim, maxBetaDeg } = keyboardLap('high');
    expect(sim.timing.lapNumber).toBe(2);
    expect(sim.wallHits).toBe(0);
    expect(maxBetaDeg).toBeLessThan(5);
    const flying = sim.timing.completedLaps[1];
    expect(flying.valid).toBe(true);
    expect(flying.time).toBeLessThan(70);
  }, 60000);

  it('steering assist limit narrows with speed and is disabled when off', () => {
    const s = new KeyboardShaper(0.35, 3.1);
    expect(s.steerLimit(3)).toBe(1);
    expect(s.steerLimit(60)).toBeLessThan(s.steerLimit(20));
    s.steering = 'off';
    expect(s.steerLimit(60)).toBe(1);
  });

  it('passes full brake pedal through (braking while turning is handled by the ABS level)', () => {
    const s = new KeyboardShaper(0.35, 3.1);
    for (let i = 0; i < 100; i++) s.update(0.01, 40, { left: true, right: false, throttle: false, brake: true });
    expect(s.brake).toBe(1);
  });

  it('steering assist levels: high is tighter than low, off is unlimited', () => {
    const s = new KeyboardShaper(0.35, 3.1);
    s.steering = 'high'; const hi = s.steerLimit(50);
    s.steering = 'low'; const lo = s.steerLimit(50);
    s.steering = 'off'; expect(s.steerLimit(50)).toBe(1);
    expect(hi).toBeLessThan(lo);
  });

  it('a naive on/off-pedal keyboard driver laps cleanly at a moderate pace', () => {
    // Slamming full brake mid-corner at the limit (>=75% grip pace) spins the car: that is the
    // combined-slip physics working. At a moderate pace the assists keep a naive driver safe.
    const sim = createTestSimulation();
    const pilot = new TestDriver(sim, 0.7);
    const shaper = new KeyboardShaper(sim.vehicle.p.steering.maxRoadWheelAngle, sim.vehicle.p.wheelbase, estimateGrip(sim.vehicle.p));
    const want = createCommand(), cmd = createCommand();
    const keys: DigitalKeys = { left: false, right: false, throttle: false, brake: false };
    let maxBeta = 0;
    for (let i = 0; i < sim.hz * 200 && sim.timing.lapNumber < 1; i++) {
      pilot.drive(want);
      const err = want.steer - shaper.steer;
      keys.left = err > 0.03 || (keys.left && err > 0);
      keys.right = err < -0.03 || (keys.right && err < 0);
      keys.throttle = want.throttle > 0.45;
      keys.brake = want.brake > 0.12;
      shaper.update(sim.dt, sim.vehicle.vx, keys);
      cmd.steer = shaper.steer; cmd.throttle = shaper.throttle; cmd.brake = shaper.brake;
      sim.step(cmd);
      if (sim.vehicle.speed > 10) maxBeta = Math.max(maxBeta, Math.abs(sim.vehicle.sideslip));
    }
    expect(sim.timing.lapNumber).toBe(1);
    expect(sim.wallHits).toBe(0);
    expect((maxBeta * 180) / Math.PI).toBeLessThan(5);
  }, 60000);

  it('with the assist off, a short tap at 270 km/h stays small; holding reaches the grip angle', () => {
    // 2026-12-03 drive: a 0.10 s press gave ~2.7 deg and a 0.19 s press 4.4 deg at 265 km/h, beyond what the fronts
    // could use (1.7 deg kinematic + ~2 deg slip), so long fast corners became over-corrections.
    const sim = createTestSimulation();
    const p = sim.vehicle.p;
    const s = new KeyboardShaper(p.steering.maxRoadWheelAngle, p.wheelbase, estimateGrip(p));
    s.steering = 'off';
    const v = 75, dt = 0.002;
    const keys = { left: true, right: false, throttle: true, brake: false };
    for (let t = 0; t < 0.1; t += dt) s.update(dt, v, keys);
    const tapDeg = (s.steer * p.steering.maxRoadWheelAngle * 180) / Math.PI;
    expect(tapDeg).toBeLessThan(1.5);
    for (let t = 0.1; t < 0.6; t += dt) s.update(dt, v, keys);
    const heldDeg = (s.steer * p.steering.maxRoadWheelAngle * 180) / Math.PI;
    expect(heldDeg).toBeGreaterThan(3.5);
    // Low speed keeps the quick, pre-change rate.
    expect(s.turnInRate(15)).toBeGreaterThan(1.5);
  });

  it('keys ramp rather than step', () => {
    const s = new KeyboardShaper(0.35, 3.1);
    s.update(0.02, 0, { left: false, right: false, throttle: true, brake: false });
    expect(s.throttle).toBeGreaterThan(0);
    expect(s.throttle).toBeLessThan(0.2);
  });
});

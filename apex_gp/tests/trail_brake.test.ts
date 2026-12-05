import { describe, expect, it } from 'vitest';
import { createCommand, type AssistLevel } from '../src/sim/commands';
import { ASSISTS, DT, flat, makeVehicle, setRolling } from './helpers';

/**
 * Braking while turning (trail braking). Regression for the player report on 2026-12-03:
 * "I cannot brake and turn at the same time." ABS High/Medium used to release the brakes to 10 %
 * whenever cornering alone used the combined-grip target, so the car barely slowed in corners.
 */
function trailBrake(abs: AssistLevel, kmh: number, steer: number): { decel: number; ay: number } {
  const v = makeVehicle({ ...ASSISTS, abs, steering: 'off' });
  const g = flat();
  const c = createCommand();
  const speed = kmh / 3.6;
  setRolling(v, speed);
  let integ = 0;
  for (let t = 0; t < 1.5; t += DT) {
    const err = speed - v.vx; integ += err * DT;
    c.steer = steer * Math.min(1, t / 0.5); c.brake = 0;
    c.throttle = Math.max(0, Math.min(1, 0.2 + err * 0.4 + integ * 0.3));
    v.step(DT, c, g);
  }
  const v0 = v.vx;
  let ay = 0, n = 0;
  for (let t = 0; t < 0.6; t += DT) {
    c.throttle = 0; c.brake = 1; c.steer = steer;
    v.step(DT, c, g);
    ay += Math.abs(v.ay); n++;
  }
  return { decel: (v0 - v.vx) / 0.6 / 9.81, ay: ay / n / 9.81 };
}

describe('braking while cornering', () => {
  it('ABS High keeps strong braking and cornering together at 200 km/h', () => {
    const r = trailBrake('high', 200, 0.3);
    expect(r.decel).toBeGreaterThan(1.6); // was 1.29 g before the fix
    expect(r.ay).toBeGreaterThan(1.8);
  });

  it('ABS Medium keeps strong braking and cornering together at 200 km/h', () => {
    const r = trailBrake('medium', 200, 0.3);
    expect(r.decel).toBeGreaterThan(1.7); // was 1.50 g before the fix
    expect(r.ay).toBeGreaterThan(1.8);
  });

  it('ABS keeps the car turning where locked wheels (ABS off) would not', () => {
    const on = trailBrake('high', 120, 0.3), off = trailBrake('off', 120, 0.3);
    expect(on.ay).toBeGreaterThan(off.ay * 3);
  });
});

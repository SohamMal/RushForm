import { describe, expect, it } from 'vitest';
import { SurfaceId } from '../src/sim/track/surface';
import { ASSISTS, flat, makeVehicle, run, setRolling } from './helpers';

// 2026-12-04 drive: after stopping in the second-chicane gravel the player needed ~10 s at full
// throttle to crawl out (TC High held 5-12 % torque; loose-surface drag 0.3 g at any speed).
// Before the fix these cases gave 57 km/h, 26 km/h and 5.3 s.
const gravel = flat(SurfaceId.Gravel);

describe('gravel trap', () => {
  it('a stopped car can drive out (TC High, straight)', () => {
    const v = makeVehicle(ASSISTS);
    run(v, 6, (_t, c) => { c.throttle = 1; }, gravel);
    expect(v.vx * 3.6).toBeGreaterThan(65);
  });

  it('a car can turn out of it under power (TC High, full lock from 20 km/h)', () => {
    const v = makeVehicle({ ...ASSISTS, steering: 'off' });
    setRolling(v, 20 / 3.6);
    run(v, 4, (_t, c) => { c.throttle = 1; c.steer = 1; }, gravel);
    expect(v.speed * 3.6).toBeGreaterThan(35);
  });

  it('still slows a fast car hard', () => {
    const v = makeVehicle(ASSISTS);
    setRolling(v, 150 / 3.6);
    run(v, 6, () => {}, gravel);
    expect(v.vx * 3.6).toBeLessThan(55);
    const tarmac = makeVehicle(ASSISTS);
    setRolling(tarmac, 150 / 3.6);
    run(tarmac, 6, () => {}, flat());
    expect(tarmac.vx * 3.6).toBeGreaterThan(90); // the trap, not aero drag, does the slowing
  });
});

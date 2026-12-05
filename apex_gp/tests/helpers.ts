import { createCommand, type Assists, type DriverCommand } from '../src/sim/commands';
import { defaultCarParams } from '../src/sim/factory';
import { FlatGround, SurfaceId, type GroundQuery } from '../src/sim/track/surface';
import type { VehicleParams } from '../src/sim/vehicle/params';
import { Vehicle } from '../src/sim/vehicle/vehicle';

export const DT = 1 / 500;
export const NO_ASSISTS: Assists = { autoShift: true, braking: 'off', abs: 'off', tractionControl: 'off', steering: 'off' };
export const ASSISTS: Assists = { autoShift: true, braking: 'off', abs: 'high', tractionControl: 'high', steering: 'high' };

export function makeVehicle(assists: Assists = ASSISTS, params: VehicleParams = defaultCarParams()): Vehicle {
  return new Vehicle(params, { ...assists });
}

/** Put the car at speed, rolling, in a sensible gear with the clutch locked. */
export function setRolling(v: Vehicle, speed: number): void {
  v.vx = speed;
  for (const w of v.wheels) w.omega = speed / w.tyre.radius;
  let gear = 1;
  const rpmAt = (g: number) => ((speed / v.p.tyreRear.radius) * v.gearRatio(g) * 60) / (2 * Math.PI);
  while (gear < v.p.gearbox.ratios.length && rpmAt(gear) > 10500) gear++;
  v.gear = gear; v.pendingGear = gear;
  if (rpmAt(gear) > v.p.clutch.stallRpm * 1.2) {
    v.clutchLocked = true;
    v.engineOmega = (speed / v.p.tyreRear.radius) * v.gearRatio(gear);
  }
}

export function flat(surface: SurfaceId = SurfaceId.Asphalt): GroundQuery {
  return new FlatGround(surface);
}

export function run(v: Vehicle, seconds: number, control: (t: number, c: DriverCommand, v: Vehicle) => void, ground: GroundQuery = flat(), each?: (t: number, v: Vehicle) => void): void {
  const c = createCommand();
  const n = Math.round(seconds / DT);
  for (let i = 0; i < n; i++) {
    const t = i * DT;
    control(t, c, v);
    v.step(DT, c, ground);
    each?.(t + DT, v);
  }
}

/** Ramp-steer at held speed; returns the maximum lateral acceleration (m/s^2) reached without spinning. */
export function rampSteerMaxAy(v: Vehicle, speed: number, ground: GroundQuery = flat(), steerMax = 0.6): { maxAy: number; spun: boolean } {
  setRolling(v, speed);
  let integ = 0, maxAy = 0, spun = false;
  run(v, 10, (t, c) => {
    c.steer = Math.min(1, t / 8) * steerMax;
    const err = speed - v.vx;
    integ += err * DT;
    c.throttle = Math.max(0, Math.min(1, 0.15 + err * 0.3 + integ * 0.2));
    c.brake = 0;
  }, ground, () => {
    if (Math.abs(v.sideslip) > 0.35) spun = true;
    if (!spun) maxAy = Math.max(maxAy, Math.abs(v.ay));
  });
  return { maxAy, spun };
}

/** Straight-line braking distance from a speed with full pedal. */
export function brakingDistance(v: Vehicle, speed: number, pedal = 1, ground: GroundQuery = flat()): number {
  setRolling(v, speed);
  const x0 = v.x;
  let t = 0;
  const c = createCommand();
  c.brake = pedal;
  while (v.vx > 0.1 && t < 30) { v.step(DT, c, ground); t += DT; }
  return v.x - x0;
}

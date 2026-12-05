/**
 * Probe: braking while cornering ("trail braking"). Holds a steady corner at speed, then applies
 * full brake while keeping the steering, and reports how fast the car slows and how hard it turns.
 * Run: npx vite-node tools/probe-trail-brake.ts
 */
import { createCommand, type AssistLevel, type Assists } from '../src/sim/commands';
import { defaultCarParams } from '../src/sim/factory';
import { FlatGround, SurfaceId } from '../src/sim/track/surface';
import { Vehicle } from '../src/sim/vehicle/vehicle';

const DT = 1 / 500;

function setRolling(v: Vehicle, speed: number): void {
  v.vx = speed;
  for (const w of v.wheels) w.omega = speed / w.tyre.radius;
  let gear = 1;
  const rpmAt = (g: number) => ((speed / v.p.tyreRear.radius) * v.gearRatio(g) * 60) / (2 * Math.PI);
  while (gear < v.p.gearbox.ratios.length && rpmAt(gear) > 10500) gear++;
  v.gear = gear; v.pendingGear = gear;
  v.clutchLocked = true;
  v.engineOmega = (speed / v.p.tyreRear.radius) * v.gearRatio(gear);
}

export function probe(abs: AssistLevel, kmh: number, steer: number, brake: number): { decel: number; ay: number; absMin: number } {
  const assists: Assists = { autoShift: true, braking: 'off', abs, tractionControl: 'high', steering: 'off' };
  const v = new Vehicle(defaultCarParams(), assists);
  const g = new FlatGround(SurfaceId.Asphalt);
  const c = createCommand();
  const speed = kmh / 3.6;
  setRolling(v, speed);
  // 1.5 s settling into a steady corner at constant speed.
  let integ = 0;
  for (let t = 0; t < 1.5; t += DT) {
    const err = speed - v.vx; integ += err * DT;
    c.steer = steer * Math.min(1, t / 0.5); c.brake = 0;
    c.throttle = Math.max(0, Math.min(1, 0.2 + err * 0.4 + integ * 0.3));
    v.step(DT, c, g);
  }
  // 0.6 s of brake + held steering.
  const v0 = v.vx;
  let ay = 0, n = 0, absMin = 1;
  for (let t = 0; t < 0.6; t += DT) {
    c.throttle = 0; c.brake = brake; c.steer = steer;
    v.step(DT, c, g);
    ay += Math.abs(v.ay); n++;
    for (const w of v.wheels) absMin = Math.min(absMin, w.absFactor);
  }
  return { decel: (v0 - v.vx) / 0.6 / 9.81, ay: ay / n / 9.81, absMin };
}

const fmt = (x: number) => x.toFixed(2).padStart(5);
for (const kmh of [120, 200]) {
  for (const steer of [0, 0.15, 0.3]) {
    const row: string[] = [];
    for (const abs of ['off', 'low', 'medium', 'high'] as AssistLevel[]) {
      const r = probe(abs, kmh, steer, 1);
      row.push(`${abs.padEnd(6)} decel ${fmt(r.decel)} g, ay ${fmt(r.ay)} g, abs min ${fmt(r.absMin)}`);
    }
    console.log(`${kmh} km/h steer ${steer}:\n  ${row.join('\n  ')}`);
  }
}

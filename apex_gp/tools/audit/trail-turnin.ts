/** Measurement only: braking-then-turn-in (trail braking) at several brake biases. Writes docs/audit/data/trail_turnin.csv */
import { writeFileSync } from 'node:fs';
import { Vehicle } from '../../src/sim/vehicle/vehicle';
import { FlatGround } from '../../src/sim/track/surface';
import { defaultCarParams } from '../../src/sim/factory';
import { createCommand, type Assists, type AssistLevel } from '../../src/sim/commands';
const HZ = 500, DT = 1 / HZ, D = Math.PI / 180, ground = new FlatGround();
const rows: string[] = ['kmh,abs,bias,steer_deg,max_beta_deg,spun,min_rear_sr,min_front_sr,peak_rear_usage'];
for (const kmh of [150, 230]) for (const abs of ['off', 'medium'] as AssistLevel[]) for (const steerDeg of [3, 5, 7]) for (const bias of [0.54, 0.57, 0.60, 0.63]) {
  const p = JSON.parse(JSON.stringify(defaultCarParams())); p.brakes.bias = bias;
  const v = new Vehicle(p, { autoShift: true, braking: 'off', abs, tractionControl: 'off', steering: 'off' } as Assists);
  const vx = kmh / 3.6; let gear = 8;
  while (gear > 1 && (vx / 0.36) * v.gearRatio(gear - 1) * 9.549 < 11500) gear--;
  v.vx = vx; v.gear = gear; v.pendingGear = gear; v.clutchLocked = true; v.engineOmega = (vx / 0.36) * v.gearRatio(gear);
  for (const w of v.wheels) w.omega = vx / 0.36;
  const c = createCommand();
  let maxB = 0, spun = 0, srR = 0, srF = 0, useR = 0;
  // 0.25 s full braking straight, then over 0.3 s steer in to steerDeg while the pedal falls 1 -> 0.3 over 0.6 s.
  for (let i = 0; i < HZ * 1.6 && v.vx > 5; i++) {
    const t = i * DT;
    c.brake = t < 0.25 ? 1 : Math.max(0.3, 1 - (t - 0.25) / 0.6 * 0.7);
    c.steer = t < 0.25 ? 0 : Math.min(1, (t - 0.25) / 0.3) * steerDeg * D / p.steering.maxRoadWheelAngle;
    v.step(DT, c, ground);
    const b = Math.abs(v.sideslip) / D; maxB = Math.max(maxB, b); if (b > 15) spun = 1;
    srR = Math.min(srR, v.wheels[2].slipRatio, v.wheels[3].slipRatio); srF = Math.min(srF, v.wheels[0].slipRatio, v.wheels[1].slipRatio);
    if (t > 0.25) useR = Math.max(useR, v.wheels[2].forces.phi, v.wheels[3].forces.phi);
  }
  rows.push([kmh, abs, bias, steerDeg, maxB.toFixed(2), spun, srR.toFixed(3), srF.toFixed(3), useR.toFixed(2)].join(','));
  console.log(`TURNIN ${kmh} km/h ABS ${abs} steer ${steerDeg} deg bias ${bias}: max beta ${maxB.toFixed(1)}${spun ? ' SPIN' : ''}  min SR R ${srR.toFixed(2)} F ${srF.toFixed(2)}  rear phi max ${useR.toFixed(2)}`);
}
writeFileSync('docs/audit/data/trail_turnin.csv', rows.join('\n'));

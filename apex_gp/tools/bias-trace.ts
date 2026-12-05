/**
 * Brake-bias traces: replays one recorded braking window (recorded inputs, open loop) at several
 * front bias values and writes per-tick traces (every 10 ms) to CSV for plotting:
 * per wheel normal load, slip ratio, combined slip phi (1 = friction peak), braking phiX, brake
 * torque and ABS factor; plus gear, rear drivetrain torque, yaw rate, kinematic yaw rate, sideslip.
 * Prints, per bias, the first time each wheel passes its friction peak (phi > 1) and when yaw
 * diverges (|r| > 1.3 x kinematic yaw rate and sideslip > 2 deg, growing).
 * Usage: vite-node tools/bias-trace.ts -- <csv> <t0> <t1> <outPrefix> [abs=low]
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { createCommand, type AssistLevel } from '../src/sim/commands';
import { createDefaultSimulation, defaultCarParams } from '../src/sim/factory';
import { restoreFromRow, type TelemetryRow } from './telemetryState';

const [file, t0s, t1s, out, absS] = process.argv.slice(2).filter((a) => a !== '--');
const t0 = Number(t0s), t1 = Number(t1s), abs = (absS ?? 'low') as AssistLevel;
const lines = readFileSync(file, 'utf8').trim().split(/\r?\n/);
const cols = lines[0].split(',');
const rows = lines.slice(1).map((l): TelemetryRow => { const p = l.split(','); return Object.fromEntries(cols.map((c, i) => [c, p[i] === '' ? NaN : Number(p[i])])); })
  .filter((r) => r.t >= t0 - 0.015 && r.t <= t1 + 1e-6);
const W = ['fl', 'fr', 'rl', 'rr'];
const header = ['t', 'steer', 'brake', 'throttle', 'speed_kmh', 'gear', 'rear_drive_nm', 'yaw_rate', 'yaw_kin', 'beta_deg',
  ...W.flatMap((w) => [`${w}_fz`, `${w}_sr`, `${w}_phi`, `${w}_phix`, `${w}_brake_nm`, `${w}_abs`])];

for (const bias of [0.54, 0.57, 0.6]) {
  const p = defaultCarParams(); p.brakes.bias = bias;
  const sim = createDefaultSimulation({ autoShift: true, braking: 'off', abs, tractionControl: 'medium', steering: 'off' }, {}, p);
  restoreFromRow(sim, rows[1], rows[0]);
  const c = createCommand(), csv: string[] = [header.join(',')];
  const firstPeak: (number | null)[] = [null, null, null, null];
  let diverge: number | null = null, maxBeta = 0;
  for (let i = 1; i < rows.length - 1; i++) {
    const n = rows[i + 1];
    c.steer = n.steer; c.throttle = n.throttle; c.brake = n.brake;
    for (let j = 0; j < sim.hz / 100; j++) sim.step(c);
    const v = sim.vehicle, t = n.t;
    const delta = (v.wheels[0].steerAngle + v.wheels[1].steerAngle) / 2;
    const yawKin = (v.vx * Math.tan(delta)) / p.wheelbase;
    const beta = v.sideslip * 57.2958;
    maxBeta = Math.max(maxBeta, Math.abs(beta));
    v.wheels.forEach((w, k) => { if (firstPeak[k] === null && w.forces.phi > 1) firstPeak[k] = t; });
    if (diverge === null && Math.abs(beta) > 2 && Math.abs(v.r) > 1.3 * Math.abs(yawKin) && Math.sign(v.r) === -Math.sign(beta)) diverge = t; // oversteer: body slip opposes the yaw (sign convention of this sim)
    csv.push([t, c.steer, c.brake, c.throttle, v.speed * 3.6, v.gear, v.wheels[2].driveTorque + v.wheels[3].driveTorque, v.r, yawKin, beta,
      ...v.wheels.flatMap((w) => [w.fz, w.slipRatio, w.forces.phi, w.forces.phiX, w.brakeTorque, w.absFactor])]
      .map((x) => (typeof x === 'number' ? +x.toFixed(4) : x)).join(','));
  }
  writeFileSync(`${out}-bias${Math.round(bias * 100)}.csv`, csv.join('\n'));
  console.log(`bias ${bias.toFixed(2)} (ABS ${abs}): peak beta ${maxBeta.toFixed(1)}°, first phi>1: ${W.map((w, k) => `${w} ${firstPeak[k]?.toFixed(2) ?? '-'}`).join('  ')}, yaw diverges ${diverge?.toFixed(2) ?? 'never'}`);
}

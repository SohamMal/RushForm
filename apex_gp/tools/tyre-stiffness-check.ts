/**
 * Effect of tyre cornering stiffness (both axles scaled together; everything else unchanged).
 *  1. Step steer on flat ground at held speed: a quick (50 ms) step to the lock that needs ~70 %
 *     of the car's lateral capability. Yaw-rate rise times, steady lateral g, sideslip, overshoot.
 *  2. Ramp steer: peak lateral g reached without spinning (grip should not change).
 *  3. Autopilot lap of Monza (test driver, pace 0.9, assists off): lap time and peak sideslip.
 * Usage: npx vite-node tools/tyre-stiffness-check.ts
 */
import { createCommand, type Assists } from '../src/sim/commands';
import { createDefaultSimulation, defaultCarParams } from '../src/sim/factory';
import { estimateGrip, lateralCapability } from '../src/sim/gripEstimate';
import { TestDriver } from '../src/sim/testDriver';
import { NO_ASSISTS, makeVehicle, rampSteerMaxAy, run, setRolling } from '../tests/helpers';

const SCALES = [1, 1.3, 1.7];
const params = (k: number) => { const p = defaultCarParams(); p.tyreFront.cAlpha *= k; p.tyreRear.cAlpha *= k; return p; };

for (const kmh of [100, 200, 280]) {
  const v0 = kmh / 3.6, p0 = defaultCarParams();
  const delta = Math.atan((p0.wheelbase * 0.7 * lateralCapability(estimateGrip(p0), v0)) / (v0 * v0)); // kinematic
  const parts: string[] = [];
  for (const k of SCALES) {
    const v = makeVehicle(NO_ASSISTS, params(k));
    setRolling(v, v0);
    let integ = 0;
    const r: number[] = [], b: number[] = [], ay: number[] = [];
    run(v, 2.5, (t, c) => {
      c.steer = (Math.min(1, t / 0.05) * delta * 1.25) / v.p.steering.maxRoadWheelAngle; // + slip allowance
      const err = v0 - v.vx; integ += err / 500;
      c.throttle = Math.max(0, Math.min(1, 0.3 + err * 0.5 + integ * 0.3)); c.brake = 0;
    }, undefined, (_t, vv) => { r.push(Math.abs(vv.r)); b.push(Math.abs(vv.sideslip) * 57.2958); ay.push(Math.abs(vv.ay) / 9.81); });
    const rf = r[r.length - 1], tAt = (f: number) => (r.findIndex((x) => x >= f * rf) + 1) / 500;
    const over = (Math.max(...r) / rf - 1) * 100;
    parts.push(`x${k}: t63 ${(tAt(0.63) * 1000).toFixed(0)} ms, t90 ${(tAt(0.9) * 1000).toFixed(0)} ms, overshoot ${over.toFixed(0)}%, ay ${ay[ay.length - 1].toFixed(2)} g, beta ${b[b.length - 1].toFixed(1)}° (peak ${Math.max(...b).toFixed(1)}°)`);
  }
  console.log(`step steer ${kmh} km/h (${(delta * 1.25 * 57.3).toFixed(1)}° road wheel):\n  ` + parts.join('\n  '));
}

for (const kmh of [100, 200, 280]) {
  console.log(`ramp steer ${kmh} km/h peak ay: ` + SCALES.map((k) => {
    const r = rampSteerMaxAy(makeVehicle(NO_ASSISTS, params(k)), kmh / 3.6);
    return `x${k} ${(r.maxAy / 9.81).toFixed(2)} g${r.spun ? ' (spun)' : ''}`;
  }).join(', '));
}

const A: Assists = { autoShift: true, braking: 'off', abs: 'medium', tractionControl: 'medium', steering: 'off' };
for (const k of SCALES) {
  const sim = createDefaultSimulation({ ...A }, {}, params(k));
  const pilot = new TestDriver(sim, 0.9);
  const c = createCommand();
  let maxBeta = 0;
  for (let i = 0; i < sim.hz * 330 && sim.timing.lapNumber < 3; i++) {
    pilot.drive(c); sim.step(c);
    maxBeta = Math.max(maxBeta, Math.abs(sim.vehicle.sideslip) * 57.2958);
  }
  console.log(`autopilot lap x${k}: ${sim.timing.lastLap.toFixed(2)} s (lap ${sim.timing.lapNumber}), peak sideslip ${maxBeta.toFixed(1)}°`);
}

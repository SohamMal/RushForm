/**
 * Matched turn-in comparison on the real corner entries of a recorded drive.
 *
 * Each event is a steering key pressed from centre above 70 km/h on asphalt and held >= 0.5 s.
 * The state just before the press is restored from telemetry, then the player's recorded keys
 * (steering, throttle, brake) are replayed for 0.8 s through the keyboard shaper, with the
 * assists recorded on that row and the current brake bias. One variable is changed per variant.
 *
 * Measured from the press: heading change after 0.3 and 0.6 s (how quickly the car rotates),
 * lateral g after 0.3 s, mean yaw rate / neutral-steer yaw rate over 0.2-0.6 s (1 = the car turns
 * as much as the front wheels point; lower = pushing), peak front-axle phi (1 = tyre at its peak),
 * peak road-wheel angle.
 * Usage: npx vite-node tools/turnin-match.ts -- <csv>
 */
import { readFileSync } from 'node:fs';
import { KeyboardShaper, type DigitalKeys } from '../src/input/keyboardShaper';
import { ASSIST_LEVELS, createCommand, type Assists } from '../src/sim/commands';
import { createDefaultSimulation, defaultCarParams } from '../src/sim/factory';
import { estimateGrip } from '../src/sim/gripEstimate';
import type { VehicleParams } from '../src/sim/vehicle/params';
import { restoreFromRow, type TelemetryRow } from './telemetryState';

const file = process.argv.slice(2).filter((a) => a !== '--')[0];
const lines = readFileSync(file, 'utf8').trim().split(/\r?\n/);
const cols = lines[0].split(',');
const rows = lines.slice(1).map((l): TelemetryRow => { const p = l.split(','); return Object.fromEntries(cols.map((c, i) => [c, p[i] === '' ? NaN : Number(p[i])])); });
const HZ = 500, SUB = 5, WIN = 80; // 0.8 s of 10 ms rows

const asphalt = (r: TelemetryRow) => ['fl', 'fr', 'rl', 'rr'].every((w) => r[`${w}_surface`] === 0);
const events: number[] = [];
for (let i = 2; i < rows.length - WIN - 1; i++) {
  const k = rows[i].input_keys, k0 = rows[i - 1].input_keys;
  for (const bit of [1, 2]) {
    if ((k & bit) && !(k0 & bit) && Math.abs(rows[i - 1].steer) < 0.05 && rows[i].speed_kmh > 70 && asphalt(rows[i])) {
      let j = i; while (j < rows.length && (rows[j].input_keys & bit)) j++;
      if ((j - i) / 100 >= 0.5) events.push(i);
    }
  }
}

interface Variant { name: string; params?: (p: VehicleParams) => void; shaper?: (s: KeyboardShaper) => void; assists?: (a: Assists) => void }
const VARIANTS: Variant[] = [
  { name: 'base' },
  { name: 'tyre Calpha x1.7', params: (p) => { p.tyreFront.cAlpha *= 1.7; p.tyreRear.cAlpha *= 1.7; } },
  { name: 'input 2x turn-in', shaper: (s) => { const f = s.turnInRate.bind(s); s.turnInRate = (v: number) => 2 * f(v); } },
  { name: 'assist high', assists: (a) => { a.steering = 'high'; } },
  { name: 'input 1.5x turn-in', shaper: (s) => { const f = s.turnInRate.bind(s); s.turnInRate = (v: number) => 1.5 * f(v); } },
  { name: 'input 2x + assist hi', shaper: (s) => { const f = s.turnInRate.bind(s); s.turnInRate = (v: number) => 2 * f(v); }, assists: (a) => { a.steering = 'high'; } },
  { name: 'input 2x + tyre 1.3', shaper: (s) => { const f = s.turnInRate.bind(s); s.turnInRate = (v: number) => 2 * f(v); }, params: (p) => { p.tyreFront.cAlpha *= 1.3; p.tyreRear.cAlpha *= 1.3; } },
  { name: 'tyre Calpha x1.3', params: (p) => { p.tyreFront.cAlpha *= 1.3; p.tyreRear.cAlpha *= 1.3; } },
  { name: 'front Calpha 33->40', params: (p) => { p.tyreFront.cAlpha = 40; } },
  { name: 'front mu 1.88->1.95', params: (p) => { p.tyreFront.mu = 1.95; } },
  { name: 'aero bal .435->.46', params: (p) => { p.aero.balanceFront = 0.46; } },
  { name: 'front ARB 80k->50k', params: (p) => { p.suspensionFront.antiRollRate = 50000; } },
];

interface M { h03: number; h06: number; ay03: number; ratio: number; phiF: number; rw: number; yawErr: number; beta: number }
function run(i0: number, v: Variant): M {
  const r0 = rows[i0 - 1];
  const p = defaultCarParams(); v.params?.(p);
  const assists: Assists = {
    autoShift: r0.auto_shift === 1, abs: ASSIST_LEVELS[r0.assist_abs], tractionControl: ASSIST_LEVELS[r0.assist_tc],
    braking: ASSIST_LEVELS[r0.assist_braking], steering: ASSIST_LEVELS[r0.assist_steering],
  };
  v.assists?.(assists);
  const sim = createDefaultSimulation(assists, {}, p);
  restoreFromRow(sim, r0, rows[i0 - 2]);
  const sh = new KeyboardShaper(p.steering.maxRoadWheelAngle, p.wheelbase, estimateGrip(p));
  sh.steering = assists.steering; sh.steer = r0.steer; sh.throttle = r0.throttle; sh.brake = r0.brake;
  v.shaper?.(sh);
  const c = createCommand();
  const yaw0 = sim.vehicle.yaw;
  let beta = 0, h03 = 0, h06 = 0, ay03 = 0, rs = 0, rn = 0, phiF = 0, rw = 0, yawErr = 0;
  for (let k = 0; k < WIN; k++) {
    const m = rows[i0 - 1 + k].input_keys; // keys held during this 10 ms row
    const keys: DigitalKeys = { left: (m & 1) !== 0, right: (m & 2) !== 0, throttle: (m & 4) !== 0, brake: (m & 8) !== 0 };
    for (let j = 0; j < SUB; j++) {
      sh.update(1 / HZ, sim.vehicle.vx, keys);
      c.steer = sh.steer; c.throttle = sh.throttle; c.brake = sh.brake;
      sim.step(c);
    }
    const veh = sim.vehicle, t = (k + 1) / 100;
    const d = (veh.wheels[0].steerAngle + veh.wheels[1].steerAngle) / 2;
    rw = Math.max(rw, Math.abs(d) * 57.2958);
    beta = Math.max(beta, Math.abs(veh.sideslip) * 57.2958);
    phiF = Math.max(phiF, veh.wheels[0].forces.phi, veh.wheels[1].forces.phi);
    if (t > 0.195 && t < 0.605 && Math.abs(d) > 0.005) { rs += Math.abs(veh.r); rn += Math.abs(veh.vx * Math.tan(d) / p.wheelbase); }
    if (Math.abs(t - 0.3) < 1e-6) { h03 = Math.abs(veh.yaw - yaw0) * 57.2958; ay03 = Math.abs(veh.ay) / 9.81; }
    if (Math.abs(t - 0.6) < 1e-6) h06 = Math.abs(veh.yaw - yaw0) * 57.2958;
    if (!v.params && !v.shaper && !v.assists) yawErr = Math.max(yawErr, Math.abs(veh.r - rows[i0 + k].yaw_rate));
  }
  return { beta, h03, h06, ay03, ratio: rs / Math.max(rn, 1e-9), phiF, rw, yawErr };
}

console.log(`${events.length} corner-entry presses (from centre, >70 km/h, asphalt, held >= 0.5 s)`);
const med = (a: number[]) => { const s = [...a].sort((x, y) => x - y); return s[Math.floor(s.length / 2)]; };
const res: Record<string, M[]> = {};
for (const v of VARIANTS) res[v.name] = events.map((i) => run(i, v));
console.log(`replay fidelity (base vs recorded yaw rate, 0.8 s): median max error ${med(res.base.map((m) => m.yawErr)).toFixed(3)} rad/s, worst ${Math.max(...res.base.map((m) => m.yawErr)).toFixed(3)}`);
console.log('medians over all events:');
console.log('  variant              heading 0.3s  heading 0.6s  ay 0.3s  yaw/neutral  peak front phi  peak lock  peak beta  beta>6deg');
for (const v of VARIANTS) {
  const m = res[v.name], q = (k: keyof M) => med(m.map((x) => x[k]));
  console.log(`  ${v.name.padEnd(20)} ${q('h03').toFixed(2).padStart(8)}°  ${q('h06').toFixed(2).padStart(10)}°  ${q('ay03').toFixed(2).padStart(6)} g  ${q('ratio').toFixed(2).padStart(9)}  ${q('phiF').toFixed(2).padStart(12)}  ${q('rw').toFixed(1).padStart(8)}°  ${q('beta').toFixed(1).padStart(7)}°  ${m.filter((x) => x.beta > 6).length}/${m.length}`);
}
if (process.env.EVENTS === '1') {
  for (let e = 0; e < events.length; e++) {
    const r = rows[events[e]];
    console.log(` t ${r.t.toFixed(1)} s ${r.s.toFixed(0)} ${r.speed_kmh.toFixed(0)} km/h brake ${r.brake.toFixed(2)}: ` + VARIANTS.map((v) => { const m = res[v.name][e]; return `${v.name.split(' ')[0]} h0.6 ${m.h06.toFixed(1)}° r ${m.ratio.toFixed(2)} phi ${m.phiF.toFixed(2)}`; }).join(' | '));
  }
}

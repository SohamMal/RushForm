/**
 * Steering-assist margin: fixed angles (pre-2026-12-05, the grip estimate without peakSlip) vs
 * margins sized by the front tyre's peak slip. Same restored state, same recorded keys and
 * assists, same car; only the assist's lock limit differs.
 * Usage: npx vite-node tools/assist-margin-check.ts -- <csv> <t0> <seconds> [<t0> <seconds> ...]
 */
import { readFileSync } from 'node:fs';
import { KeyboardShaper, type DigitalKeys } from '../src/input/keyboardShaper';
import { ASSIST_LEVELS, createCommand, type Assists } from '../src/sim/commands';
import { createDefaultSimulation, defaultCarParams } from '../src/sim/factory';
import { estimateGrip } from '../src/sim/gripEstimate';
import { restoreFromRow, type TelemetryRow } from './telemetryState';

const args = process.argv.slice(2).filter((a) => a !== '--');
const lines = readFileSync(args[0], 'utf8').trim().split(/\r?\n/);
const cols = lines[0].split(',');
const rows = lines.slice(1).map((l): TelemetryRow => { const p = l.split(','); return Object.fromEntries(cols.map((c, i) => [c, p[i] === '' ? NaN : Number(p[i])])); });
const idxAt = (t: number) => rows.findIndex((r) => r.t >= t - 1e-6);

function replay(i0: number, n: number, tyreSized: boolean) {
  const r0 = rows[i0 - 1];
  const p = defaultCarParams();
  const assists: Assists = {
    autoShift: r0.auto_shift === 1, abs: ASSIST_LEVELS[r0.assist_abs], tractionControl: ASSIST_LEVELS[r0.assist_tc],
    braking: ASSIST_LEVELS[r0.assist_braking], steering: ASSIST_LEVELS[r0.assist_steering],
  };
  const sim = createDefaultSimulation(assists, {}, p);
  restoreFromRow(sim, r0, rows[i0 - 2]);
  const g = estimateGrip(p);
  const sh = new KeyboardShaper(p.steering.maxRoadWheelAngle, p.wheelbase, tyreSized ? g : { mu: g.mu, k: g.k });
  sh.steering = assists.steering; sh.steer = r0.steer; sh.throttle = r0.throttle; sh.brake = r0.brake;
  const c = createCommand();
  let maxLat = 0, offAt = NaN, beta = 0, lock = 0, fSlip = 0;
  for (let k = 0; k < n; k++) {
    const m = rows[i0 - 1 + k].input_keys;
    const keys: DigitalKeys = { left: (m & 1) !== 0, right: (m & 2) !== 0, throttle: (m & 4) !== 0, brake: (m & 8) !== 0 };
    for (let j = 0; j < 5; j++) { sh.update(1 / 500, sim.vehicle.vx, keys); c.steer = sh.steer; c.throttle = sh.throttle; c.brake = sh.brake; sim.step(c); }
    const v = sim.vehicle;
    maxLat = Math.max(maxLat, Math.abs(sim.lateral));
    if (Number.isNaN(offAt) && v.wheels.some((w) => w.surface.surface === 2 || w.surface.surface === 3)) offAt = (k + 1) / 100;
    beta = Math.max(beta, Math.abs(v.sideslip) * 57.2958);
    lock = Math.max(lock, Math.abs(v.wheels[0].steerAngle + v.wheels[1].steerAngle) / 2 * 57.2958);
    fSlip = Math.max(fSlip, ...[0, 1].map((w) => Math.abs(Math.atan(v.wheels[w].defY / v.wheels[w].tyre.relaxLat)) * 57.2958));
  }
  return `max |lateral| ${maxLat.toFixed(1)} m, ${Number.isNaN(offAt) ? 'stays on asphalt/kerb' : `off track after ${offAt.toFixed(2)} s`}, peak beta ${beta.toFixed(1)}°, peak lock ${lock.toFixed(1)}°, peak front slip ${fSlip.toFixed(1)}°, end ${(sim.vehicle.speed * 3.6).toFixed(0)} km/h`;
}

for (let a = 1; a + 1 < args.length; a += 2) {
  const t0 = Number(args[a]), n = Math.round(Number(args[a + 1]) * 100), i0 = idxAt(t0);
  const r = rows[i0];
  console.log(`t ${t0} s ${r.s.toFixed(0)} ${r.speed_kmh.toFixed(0)} km/h, ${n / 100} s, recorded: max |lateral| ${Math.max(...rows.slice(i0, i0 + n).map((q) => Math.abs(q.lateral))).toFixed(1)} m`);
  console.log(`  fixed margins : ${replay(i0, n, false)}`);
  console.log(`  tyre-sized    : ${replay(i0, n, true)}`);
}

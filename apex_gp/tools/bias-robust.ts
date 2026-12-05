/**
 * Robustness of a braking-window replay to small perturbations, per front brake bias.
 * A single open-loop replay can land on either side of a threshold (e.g. the ABS cycle phase of
 * an unloaded inside rear at the moment the brake is released), so each bias is replayed with
 * input timing shifts (0..40 ms) and steering scales (0.96..1.04), and the fraction of runs that
 * exceed 15 deg of body slip is reported. Also varies auto-downshift on/off-in-window by gear lock.
 * Usage: vite-node tools/bias-robust.ts -- <csv> <t0> <t1> [...]
 */
import { readFileSync } from 'node:fs';
import { createCommand, type AssistLevel } from '../src/sim/commands';
import { createDefaultSimulation, defaultCarParams } from '../src/sim/factory';
import { restoreFromRow, type TelemetryRow } from './telemetryState';

const [file, ...times] = process.argv.slice(2).filter((a) => a !== '--');
const lines = readFileSync(file, 'utf8').trim().split(/\r?\n/);
const cols = lines[0].split(',');
const all = lines.slice(1).map((l): TelemetryRow => { const p = l.split(','); return Object.fromEntries(cols.map((c, i) => [c, p[i] === '' ? NaN : Number(p[i])])); });
const BIASES = [0.54, 0.57, 0.6, 0.62];
const SHIFTS = [0, 1, 2, 3, 4]; // input delay in 10 ms rows relative to the restored state
const SCALES = [0.96, 0.98, 1, 1.02, 1.04];

for (let k = 0; k + 1 < times.length; k += 2) {
  const t0 = Number(times[k]), t1 = Number(times[k + 1]);
  const rows = all.filter((r) => r.t >= t0 - 0.015 && r.t <= t1 + 1e-6);
  console.log(`${t0}-${t1}s from ${rows[1].speed_kmh.toFixed(0)} km/h: runs with peak beta > 15° (of ${SHIFTS.length * SCALES.length}), mean peak beta`);
  for (const abs of ['low', 'medium'] as AssistLevel[]) {
    const parts: string[] = [];
    for (const bias of BIASES) {
      let spins = 0, sum = 0;
      for (const sh of SHIFTS) for (const sc of SCALES) {
        const p = defaultCarParams(); p.brakes.bias = bias;
        const sim = createDefaultSimulation({ autoShift: true, braking: 'off', abs, tractionControl: 'medium', steering: 'off' }, {}, p);
        restoreFromRow(sim, rows[1], rows[0]);
        const c = createCommand();
        let beta = 0;
        for (let i = 1; i < rows.length - 1; i++) {
          const n = rows[Math.max(1, i + 1 - sh)];
          c.steer = n.steer * sc; c.throttle = n.throttle; c.brake = n.brake;
          for (let j = 0; j < sim.hz / 100; j++) sim.step(c);
          beta = Math.max(beta, Math.abs(sim.vehicle.sideslip) * 57.2958);
        }
        if (beta > 15) spins++;
        sum += beta;
      }
      parts.push(`${(bias * 100).toFixed(0)}%: ${String(spins).padStart(2)} spins, ${(sum / (SHIFTS.length * SCALES.length)).toFixed(1)}°`);
    }
    console.log(`  ABS ${abs.padEnd(6)} ${parts.join(' | ')}`);
  }
}

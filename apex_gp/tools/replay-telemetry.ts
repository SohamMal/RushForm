/**
 * Open-loop replay of a window of exported player telemetry: restore the recorded state, then feed
 * back the recorded steer/throttle/brake. Used to reproduce handling complaints.
 * Usage: vite-node tools/replay-telemetry.ts -- <csv> <start> <end> [<start> <end> ...]
 *
 * Limits: vertical body rates are finite differences, and inputs are 100 Hz held samples. Inputs do
 * not react to the replayed car, so results are only meaningful up to shortly after the cars diverge.
 */
import { readFileSync } from 'node:fs';
import { createCommand, type Assists } from '../src/sim/commands';
import { createDefaultSimulation } from '../src/sim/factory';
import { restoreFromRow, type TelemetryRow } from './telemetryState';

const args = process.argv.slice(2).filter((a) => a !== '--');
const [file, ...times] = args;
const lines = readFileSync(file, 'utf8').trim().split(/\r?\n/);
const cols = lines[0].split(',');
const tIdx = cols.indexOf('t');
const parse = (l: string): TelemetryRow => {
  const p = l.split(',');
  return Object.fromEntries(cols.map((c, i) => [c, p[i] === '' ? NaN : Number(p[i])]));
};

for (let k = 0; k + 1 < times.length; k += 2) {
  const t0 = Number(times[k]), t1 = Number(times[k + 1]);
  const rows = lines.slice(1).filter((l) => { const t = Number(l.split(',')[tIdx]); return t >= t0 - 0.015 && t <= t1; }).map(parse);
  for (const [label, assists] of [
    ['TC low   ', { autoShift: true, braking: 'off', abs: 'low', tractionControl: 'low', steering: 'off' }],
    ['TC off   ', { autoShift: true, braking: 'off', abs: 'low', tractionControl: 'off', steering: 'off' }],
    ['TC medium', { autoShift: true, braking: 'off', abs: 'low', tractionControl: 'medium', steering: 'off' }],
    ['TC high  ', { autoShift: true, braking: 'off', abs: 'low', tractionControl: 'high', steering: 'off' }],
  ] as [string, Assists][]) {
    const sim = createDefaultSimulation(assists);
    restoreFromRow(sim, rows[1], rows[0]);
    const cmd = createCommand();
    let maxBetaSim = 0, maxBetaRec = 0, yawErr = 0;
    const trace: string[] = [];
    for (let i = 1; i < rows.length - 1; i++) {
      const next = rows[i + 1];
      cmd.steer = next.steer; cmd.throttle = next.throttle; cmd.brake = next.brake;
      for (let j = 0; j < sim.hz / 100; j++) sim.step(cmd);
      const b = (sim.vehicle.sideslip * 180) / Math.PI;
      maxBetaSim = Math.max(maxBetaSim, Math.abs(b));
      maxBetaRec = Math.max(maxBetaRec, Math.abs(next.sideslip_deg));
      yawErr = Math.max(yawErr, Math.abs(sim.vehicle.r - next.yaw_rate));
      if (i % 25 === 0) trace.push(`    t=${next.t.toFixed(2)} thr ${cmd.throttle.toFixed(2)} steer ${cmd.steer.toFixed(2)} | v ${next.speed_kmh.toFixed(0)}/${(sim.vehicle.speed * 3.6).toFixed(0)} beta ${next.sideslip_deg.toFixed(1)}/${b.toFixed(1)} yaw ${next.yaw_rate.toFixed(2)}/${sim.vehicle.r.toFixed(2)} tc ${next.tc_factor.toFixed(2)}/${sim.vehicle.tcFactor.toFixed(2)}`);
    }
    console.log(`${t0}-${t1}s ${label}: max |beta| recorded ${maxBetaRec.toFixed(1)} / replay ${maxBetaSim.toFixed(1)} deg; max yaw-rate error ${yawErr.toFixed(3)} rad/s`);
    if (label === 'TC high  ') console.log('    (recorded/replay)\n' + trace.join('\n'));
  }
}

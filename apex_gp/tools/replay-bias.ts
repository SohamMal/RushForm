/**
 * Brake-bias check: replays recorded inputs (open loop) through braking windows with several
 * front bias values and reports the peak body slip and rear/front braking slip.
 * Usage: vite-node tools/replay-bias.ts -- <csv> <start> <end> [...]
 */
import { readFileSync } from 'node:fs';
import { createCommand, type AssistLevel } from '../src/sim/commands';
import { createDefaultSimulation, defaultCarParams } from '../src/sim/factory';
import { restoreFromRow, type TelemetryRow } from './telemetryState';

const [file, ...times] = process.argv.slice(2).filter((a) => a !== '--');
const lines = readFileSync(file, 'utf8').trim().split(/\r?\n/);
const cols = lines[0].split(',');
const all = lines.slice(1).map((l): TelemetryRow => { const p = l.split(','); return Object.fromEntries(cols.map((c, i) => [c, p[i] === '' ? NaN : Number(p[i])])); });
for (let k = 0; k + 1 < times.length; k += 2) {
  const t0 = Number(times[k]), t1 = Number(times[k + 1]);
  const rows = all.filter((r) => r.t >= t0 - 0.015 && r.t <= t1);
  const recBeta = Math.max(...rows.map((r) => Math.abs(r.sideslip_deg)));
  console.log(`${t0}-${t1}s v ${rows[0].speed_kmh.toFixed(0)} km/h, recorded peak beta ${recBeta.toFixed(1)}°`);
  for (const abs of ['low', 'medium'] as AssistLevel[]) for (const bias of [0.57, 0.6, 0.62]) {
    const params = defaultCarParams();
    params.brakes.bias = bias;
    const sim = createDefaultSimulation({ autoShift: true, braking: 'off', abs, tractionControl: 'medium', steering: 'off' }, {}, params);
    restoreFromRow(sim, rows[1], rows[0]);
    const c = createCommand();
    let beta = 0, srF = 0, srR = 0, n = 0;
    for (let i = 1; i < rows.length - 1; i++) {
      const nx = rows[i + 1];
      c.steer = nx.steer; c.throttle = nx.throttle; c.brake = nx.brake;
      for (let j = 0; j < sim.hz / 100; j++) sim.step(c);
      const v = sim.vehicle, w = v.wheels;
      beta = Math.max(beta, Math.abs(v.sideslip) * 57.3);
      if (nx.brake > 0.5) { srF += Math.min(w[0].slipRatio, w[1].slipRatio); srR += Math.min(w[2].slipRatio, w[3].slipRatio); n++; }
    }
    console.log(`   abs ${abs.padEnd(6)} bias ${bias.toFixed(2)}: peak beta ${beta.toFixed(1)}°  braking SR front ${(srF / Math.max(1, n)).toFixed(3)} rear ${(srR / Math.max(1, n)).toFixed(3)}  v end ${(sim.vehicle.speed * 3.6).toFixed(0)}`);
  }
}

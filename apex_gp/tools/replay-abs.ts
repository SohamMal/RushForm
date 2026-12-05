/**
 * Which ABS level was the player on? Replays recorded braking windows with each ABS level and
 * compares the front slip ratio with the recording.
 * Usage: vite-node tools/replay-abs.ts -- <csv> <start> <end> [...]
 */
import { readFileSync } from 'node:fs';
import { createCommand, type AssistLevel } from '../src/sim/commands';
import { createDefaultSimulation } from '../src/sim/factory';
import { restoreFromRow, type TelemetryRow } from './telemetryState';

const args = process.argv.slice(2).filter((a) => a !== '--');
const [file, ...times] = args;
const lines = readFileSync(file, 'utf8').trim().split(/\r?\n/);
const cols = lines[0].split(',');
const parse = (l: string): TelemetryRow => { const p = l.split(','); return Object.fromEntries(cols.map((c, i) => [c, p[i] === '' ? NaN : Number(p[i])])); };
const all = lines.slice(1).map(parse);
for (let k = 0; k + 1 < times.length; k += 2) {
  const t0 = Number(times[k]), t1 = Number(times[k + 1]);
  const rows = all.filter((r) => r.t >= t0 - 0.015 && r.t <= t1);
  let recSR = 0, recAx = 0;
  for (const r of rows) { recSR += Math.min(r.fl_slip_ratio, r.fr_slip_ratio); recAx += r.ax_g; }
  const out = [`${t0}-${t1}s recorded: front SR ${(recSR / rows.length).toFixed(2)} ax ${(recAx / rows.length).toFixed(2)} g v ${rows[0].speed_kmh.toFixed(0)}->${rows[rows.length - 1].speed_kmh.toFixed(0)}`];
  for (const abs of ['off', 'low', 'medium', 'high'] as AssistLevel[]) {
    for (const braking of ['off', 'high'] as AssistLevel[]) {
      const sim = createDefaultSimulation({ autoShift: true, braking, abs, tractionControl: 'high', steering: 'off' });
      restoreFromRow(sim, rows[1], rows[0]);
      const c = createCommand();
      let sr = 0, ax = 0, n = 0;
      for (let i = 1; i < rows.length - 1; i++) {
        const nx = rows[i + 1];
        c.steer = nx.steer; c.throttle = nx.throttle; c.brake = nx.brake;
        for (let j = 0; j < sim.hz / 100; j++) sim.step(c);
        sr += Math.min(sim.vehicle.wheels[0].slipRatio, sim.vehicle.wheels[1].slipRatio); ax += sim.vehicle.ax / 9.81; n++;
      }
      out.push(`   abs ${abs.padEnd(6)} brkAssist ${braking.padEnd(4)}: front SR ${(sr / n).toFixed(2)} ax ${(ax / n).toFixed(2)} g v end ${(sim.vehicle.speed * 3.6).toFixed(0)}`);
    }
  }
  console.log(out.join('\n'));
}

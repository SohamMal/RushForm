/**
 * Matched comparison of the keyboard shapers on one recorded corner entry.
 *
 * 1. Key reconstruction: rebuilds the player's steering key presses from the recorded steer
 *    channel and checks that the pre-2026-12-04 shaper turns those keys back into the recorded
 *    steer (validates the reconstruction before anything is compared).
 * 2. Open loop: the SAME reconstructed keys through the old and the new shaper, from the same
 *    restored state, with the same brake bias and assists. Recorded pedals are used as-is.
 * 3. Closed loop: a keyboard driver model (follows the test driver's wanted steer with a reaction
 *    delay, minimum tap and deadband) drives both shapers from the same state.
 *
 * Logs input, mean front-wheel angle, lateral g, yaw rate and the first grass contact.
 * Usage: vite-node tools/shaper-match.ts -- <csv> <t0> <t1> [bias=0.57]
 */
import { readFileSync } from 'node:fs';
import { KeyboardShaper, type DigitalKeys } from '../src/input/keyboardShaper';
import { createCommand, type Assists } from '../src/sim/commands';
import { createDefaultSimulation, defaultCarParams } from '../src/sim/factory';
import { estimateGrip } from '../src/sim/gripEstimate';
import { TestDriver } from '../src/sim/testDriver';
import { restoreFromRow, type TelemetryRow } from './telemetryState';
import type { AssistLevel } from '../src/sim/commands';

/** Verbatim copy of the steering logic before 2026-12-04 (pedals identical to the current one). */
class OldShaper extends KeyboardShaper {
  override update(dt: number, speed: number, k: DigitalKeys): void {
    const v = Math.abs(speed);
    const goal = ((k.left ? 1 : 0) - (k.right ? 1 : 0)) * this.steerLimit(v);
    const returning = Math.sign(goal) !== Math.sign(this.steer) || Math.abs(goal) < Math.abs(this.steer);
    const rate = returning ? 5 / (1 + v / 25) : 3.0 / (1 + v / 50);
    const ds = goal - this.steer;
    this.steer += Math.sign(ds) * Math.min(Math.abs(ds), rate * dt);
  }
}

const [file, t0s, t1s, biasS] = process.argv.slice(2).filter((a) => a !== '--');
const t0 = Number(t0s), t1 = Number(t1s), bias = Number(biasS ?? 0.57);
const lines = readFileSync(file, 'utf8').trim().split(/\r?\n/);
const cols = lines[0].split(',');
const all = lines.slice(1).map((l): TelemetryRow => { const p = l.split(','); return Object.fromEntries(cols.map((c, i) => [c, p[i] === '' ? NaN : Number(p[i])])); });
const rows = all.filter((r) => r.t >= t0 - 0.015 && r.t <= t1 + 1e-6);
const ASSISTS: Assists = { autoShift: true, braking: 'off', abs: 'low', tractionControl: 'medium', steering: 'off' as AssistLevel };
const HZ = 500, SUB = 5; // sim ticks per 10 ms telemetry row

// ---- 1. Reconstruct keys: during each row interval, a key is held towards where steer is heading
// when it moves away from centre (or through it); no key when it moves back towards centre and stops.
const keysAt: number[] = [];
for (let i = 0; i < rows.length - 1; i++) {
  const a = rows[i].steer, b = rows[i + 1].steer, d = b - a;
  if (Math.abs(d) < 1e-5) keysAt.push(Math.abs(a) > 0.995 ? Math.sign(a) : 0);
  else if (Math.sign(d) === Math.sign(b) && Math.abs(b) > Math.abs(a) - 1e-9) keysAt.push(Math.sign(d)); // moving outwards
  else {
    // moving towards centre: release, unless the run continues through centre (opposite key held)
    let j = i + 1;
    while (j < rows.length - 1 && Math.sign(rows[j + 1].steer - rows[j].steer) === Math.sign(d) && Math.abs(rows[j + 1].steer - rows[j].steer) > 1e-5) j++;
    keysAt.push(Math.sign(rows[j].steer) === Math.sign(d) && Math.abs(rows[j].steer) > 0.005 ? Math.sign(d) : 0);
  }
}
{
  const old = new OldShaper(0.35, 3.6);
  old.steering = 'off'; old.steer = rows[0].steer;
  let maxErr = 0, sumErr = 0;
  for (let i = 0; i < keysAt.length; i++) {
    const k: DigitalKeys = { left: keysAt[i] > 0, right: keysAt[i] < 0, throttle: false, brake: false };
    for (let j = 0; j < SUB; j++) old.update(1 / HZ, rows[i].vx, k);
    const e = Math.abs(old.steer - rows[i + 1].steer);
    maxErr = Math.max(maxErr, e); sumErr += e;
  }
  console.log(`key reconstruction ${t0}-${t1}s: old shaper vs recorded steer: mean err ${(sumErr / keysAt.length).toFixed(4)}, max ${maxErr.toFixed(4)} (full lock = 1)`);
}

interface Trace { t: number; s: number; key: number; steer: number; rwDeg: number; ayG: number; yaw: number; beta: number; lat: number; grass: boolean }
function sim0() {
  const p = defaultCarParams(); p.brakes.bias = bias;
  const sim = createDefaultSimulation({ ...ASSISTS }, {}, p);
  restoreFromRow(sim, rows[1], rows[0]);
  return sim;
}
function sample(sim: ReturnType<typeof sim0>, t: number, key: number, steer: number): Trace {
  const v = sim.vehicle;
  return {
    t, s: sim.s, key, steer, rwDeg: ((v.wheels[0].steerAngle + v.wheels[1].steerAngle) / 2) * 57.2958,
    ayG: v.ay / 9.81, yaw: v.r, beta: v.sideslip * 57.2958, lat: sim.lateral,
    grass: v.wheels.some((w) => w.surface.surface === 2 || w.surface.surface === 3),
  };
}
function summary(name: string, tr: Trace[]) {
  const g = tr.find((x) => x.grass);
  const maxAy = Math.max(...tr.map((x) => Math.abs(x.ayG)));
  const maxBeta = Math.max(...tr.map((x) => Math.abs(x.beta)));
  const maxRw = Math.max(...tr.map((x) => Math.abs(x.rwDeg)));
  const minMargin = Math.min(...tr.map((x) => 6 - Math.abs(x.lat))); // asphalt half-width 6 m
  const grassT = tr.filter((x) => x.grass).length * 0.01;
  console.log(`  ${name.padEnd(4)} first grass ${g ? `t ${g.t.toFixed(2)} s ${g.s.toFixed(0)}` : 'none'.padEnd(13)} grass ${grassT.toFixed(2)}s  max|rw| ${maxRw.toFixed(2)}°  max|ay| ${maxAy.toFixed(2)} g  max|beta| ${maxBeta.toFixed(1)}°  min edge margin ${minMargin.toFixed(1)} m  end s ${tr[tr.length - 1].s.toFixed(0)}`);
}
function printTrace(name: string, tr: Trace[], every = 10) {
  console.log(`  -- ${name}: t, s, key, steer, mean front rw°, ay g, yaw rad/s, beta°, lateral m, grass`);
  tr.forEach((x, i) => { if (i % every === 0 || (x.grass && !tr[i - 1]?.grass)) console.log(`   ${x.t.toFixed(2)} ${x.s.toFixed(0).padStart(5)} ${String(x.key).padStart(2)} ${x.steer.toFixed(3).padStart(6)} ${x.rwDeg.toFixed(2).padStart(6)} ${x.ayG.toFixed(2).padStart(5)} ${x.yaw.toFixed(2).padStart(5)} ${x.beta.toFixed(1).padStart(5)} ${x.lat.toFixed(1).padStart(5)} ${x.grass ? 'GRASS' : ''}`); });
}

// ---- 2. Open loop: same keys, same pedals.
const verbose = process.env.TRACE === '1';
console.log(`open loop (recorded keys + pedals), bias ${bias}, ABS low, TC medium, assist off`);
for (const [name, Cls] of [['old', OldShaper], ['new', KeyboardShaper]] as const) {
  const sim = sim0();
  const sh = new Cls(sim.vehicle.p.steering.maxRoadWheelAngle, sim.vehicle.p.wheelbase, estimateGrip(sim.vehicle.p));
  sh.steering = 'off'; sh.steer = rows[1].steer;
  const c = createCommand(), tr: Trace[] = [];
  for (let i = 1; i < keysAt.length; i++) {
    const k: DigitalKeys = { left: keysAt[i] > 0, right: keysAt[i] < 0, throttle: false, brake: false };
    c.throttle = rows[i + 1].throttle; c.brake = rows[i + 1].brake;
    for (let j = 0; j < SUB; j++) { sh.update(1 / HZ, sim.vehicle.vx, k); c.steer = sh.steer; sim.step(c); }
    tr.push(sample(sim, rows[i + 1].t, keysAt[i], sh.steer));
  }
  summary(name, tr);
  if (verbose) printTrace(name, tr);
}

// ---- 3. Closed loop: driver model, same state, same parameters, three reaction/tap settings.
console.log('closed loop (keyboard driver model following the test driver line), same state');
for (const [delay, minTap] of [[0.1, 0.06], [0.1, 0.1], [0.15, 0.1]]) {
  console.log(` reaction ${delay}s, min tap ${minTap}s`);
  for (const [name, Cls] of [['old', OldShaper], ['new', KeyboardShaper]] as const) {
    const sim = sim0();
    const pilot = new TestDriver(sim, 0.85);
    const sh = new Cls(sim.vehicle.p.steering.maxRoadWheelAngle, sim.vehicle.p.wheelbase, estimateGrip(sim.vehicle.p));
    sh.steering = 'off'; sh.steer = rows[1].steer;
    const want = createCommand(), c = createCommand(), tr: Trace[] = [];
    const hist: number[] = [], dly = Math.round(delay * HZ), minN = Math.round(minTap * HZ);
    const keys: DigitalKeys = { left: false, right: false, throttle: false, brake: false };
    let held = minN;
    const n = Math.round((t1 - rows[1].t) * HZ);
    for (let i = 0; i < n; i++) {
      pilot.drive(want);
      hist.push(want.steer);
      const target = hist.length > dly ? hist[hist.length - 1 - dly] : sh.steer;
      const err = target - sh.steer, dir = keys.left ? 1 : keys.right ? -1 : 0;
      if (++held >= minN) {
        const nd = err > 0.03 ? 1 : err < -0.03 ? -1 : dir !== 0 && Math.sign(err) === dir ? dir : 0;
        if (nd !== dir) { keys.left = nd > 0; keys.right = nd < 0; held = 0; }
      }
      sh.update(1 / HZ, sim.vehicle.vx, keys);
      c.steer = sh.steer; c.throttle = want.throttle; c.brake = want.brake;
      sim.step(c);
      if (i % SUB === SUB - 1) tr.push(sample(sim, rows[1].t + (i + 1) / HZ, keys.left ? 1 : keys.right ? -1 : 0, sh.steer));
    }
    summary(name, tr);
    if (verbose) printTrace(name, tr, 20);
  }
}

// ---- 4. Sweep (SWEEP=1): matched closed-loop runs from many recorded states across the drive.
if (process.env.SWEEP === '1') {
  const WIN = 8, starts: number[] = [];
  for (let i = 1; i < all.length; i += 300) { // every 3 s
    const r = all[i];
    const onAsphalt = ['fl', 'fr', 'rl', 'rr'].every((w) => r[`${w}_surface`] === 0 || r[`${w}_surface`] === 1);
    if (r.speed_kmh > 120 && Math.abs(r.sideslip_deg) < 2 && onAsphalt && i + WIN * 100 < all.length) starts.push(i);
  }
  console.log(`sweep: ${starts.length} start states (>120 km/h, on asphalt, |beta|<2), ${WIN} s each, bias ${bias}`);
  for (const [delay, minTap] of [[0.1, 0.06], [0.1, 0.1], [0.15, 0.1]]) {
    const tally: Record<string, { dep: number; grass: number; spins: number; margin: number; ay: number; byStart: string[] }> = {};
    for (const [name, Cls] of [['old', OldShaper], ['new', KeyboardShaper]] as const) {
      const T = (tally[name] = { dep: 0, grass: 0, spins: 0, margin: 0, ay: 0, byStart: [] as string[] });
      for (const i0 of starts) {
        const p = defaultCarParams(); p.brakes.bias = bias;
        const sim = createDefaultSimulation({ ...ASSISTS }, {}, p);
        restoreFromRow(sim, all[i0], all[i0 - 1]);
        const pilot = new TestDriver(sim, 0.85);
        const sh = new Cls(p.steering.maxRoadWheelAngle, p.wheelbase, estimateGrip(sim.vehicle.p));
        sh.steering = 'off'; sh.steer = all[i0].steer;
        const want = createCommand(), c = createCommand(), hist: number[] = [];
        const dly = Math.round(delay * HZ), minN = Math.round(minTap * HZ);
        const keys: DigitalKeys = { left: false, right: false, throttle: false, brake: false };
        let held = minN, grass = 0, dep = false, spun = false, minMargin = 99, maxAy = 0;
        for (let k = 0; k < WIN * HZ; k++) {
          pilot.drive(want); hist.push(want.steer);
          const target = hist.length > dly ? hist[hist.length - 1 - dly] : sh.steer;
          const err = target - sh.steer, dir = keys.left ? 1 : keys.right ? -1 : 0;
          if (++held >= minN) {
            const nd = err > 0.03 ? 1 : err < -0.03 ? -1 : dir !== 0 && Math.sign(err) === dir ? dir : 0;
            if (nd !== dir) { keys.left = nd > 0; keys.right = nd < 0; held = 0; }
          }
          sh.update(1 / HZ, sim.vehicle.vx, keys);
          c.steer = sh.steer; c.throttle = want.throttle; c.brake = want.brake;
          sim.step(c);
          const v = sim.vehicle;
          if (v.wheels.some((w) => w.surface.surface === 2 || w.surface.surface === 3)) { grass++; dep = true; }
          if (Math.abs(v.sideslip) > 0.35) spun = true;
          minMargin = Math.min(minMargin, 6 - Math.abs(sim.lateral));
          maxAy = Math.max(maxAy, Math.abs(v.ay) / 9.81);
        }
        if (dep) { T.dep++; T.byStart.push(`${all[i0].t.toFixed(0)}`); }
        T.grass += grass / HZ; if (spun) T.spins++; T.margin += minMargin; T.ay += maxAy;
      }
    }
    console.log(` reaction ${delay}s, min tap ${minTap}s`);
    for (const n of ['old', 'new']) {
      const T = tally[n];
      console.log(`  ${n}: departures ${T.dep}/${starts.length}  grass ${T.grass.toFixed(1)} s  spins(>20°) ${T.spins}  mean min edge margin ${(T.margin / starts.length).toFixed(2)} m  mean peak ay ${(T.ay / starts.length).toFixed(2)} g  [starts t: ${T.byStart.join(' ')}]`);
    }
  }
}

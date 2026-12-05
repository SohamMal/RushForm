/**
 * Human-like keyboard driver on Monza with the steering assist OFF: it follows the test driver's
 * wanted steer but only after a reaction delay, with a minimum key-press length and a coarse
 * deadband (a person cannot hit an exact angle). Compares the current KeyboardShaper with the
 * pre-2026-12-04 turn-in rate. Usage: vite-node tools/human-keys.ts [pace]
 */
import { KeyboardShaper, type DigitalKeys } from '../src/input/keyboardShaper';
import { createCommand, type AssistLevel } from '../src/sim/commands';
import { createDefaultSimulation } from '../src/sim/factory';
import { TestDriver } from '../src/sim/testDriver';
import { estimateGrip } from '../src/sim/gripEstimate';

class OldShaper extends KeyboardShaper {
  override turnInRate(v: number): number { return 3.0 / (1 + v / 50); }
}

const BIAS = process.env.BIAS;
function run(Shaper: typeof KeyboardShaper, pace: number, steering: AssistLevel, seed: number, cAlphaScale = 1, fixedMargins = false) {
  const sim = createDefaultSimulation({ autoShift: true, braking: 'off', abs: 'medium', tractionControl: 'medium', steering });
  sim.vehicle.p.tyreFront.cAlpha *= cAlphaScale; sim.vehicle.p.tyreRear.cAlpha *= cAlphaScale;
  if (BIAS) sim.vehicle.p.brakes.bias = Number(BIAS);
  const pilot = new TestDriver(sim, pace);
  const g = estimateGrip(sim.vehicle.p);
  // fixedMargins: the pre-2026-12-05 assist (fixed-angle margins, i.e. a grip estimate without peakSlip).
  const sh = new Shaper(sim.vehicle.p.steering.maxRoadWheelAngle, sim.vehicle.p.wheelbase, fixedMargins ? { mu: g.mu, k: g.k } : g);
  sh.steering = steering;
  const want = createCommand(), cmd = createCommand();
  const keys: DigitalKeys = { left: false, right: false, throttle: false, brake: false };
  const delay = Math.round(Number(process.env.DELAY ?? 0.15) * sim.hz), minPress = 0.1 * sim.hz;
  const hist: number[] = [];
  let held = 0, maxBeta = 0, grassT = 0, spins = 0, spun = false, maxLat = 0;
  let rnd = seed; let trig = '';
  const noise = () => { rnd = (rnd * 1103515245 + 12345) % 2147483648; return rnd / 2147483648 - 0.5; };
  let bias = 0;
  for (let i = 0; i < sim.hz * 300 && sim.timing.lapNumber < 2; i++) {
    pilot.drive(want);
    if (i % 50 === 0) bias = noise() * 0.06; // the person's idea of "enough lock" wanders
    hist.push(want.steer);
    const target = hist.length > delay ? hist[hist.length - 1 - delay] + bias : 0;
    const err = target - sh.steer;
    const dir = keys.left ? 1 : keys.right ? -1 : 0;
    held++;
    if (held >= minPress) {
      const nd = err > 0.04 ? 1 : err < -0.04 ? -1 : (dir !== 0 && Math.sign(err) === dir ? dir : 0);
      if (nd !== dir) { keys.left = nd > 0; keys.right = nd < 0; held = 0; }
    }
    keys.throttle = want.throttle > 0.5; keys.brake = want.brake > 0.1;
    sh.update(sim.dt, sim.vehicle.vx, keys);
    cmd.steer = sh.steer; cmd.throttle = sh.throttle; cmd.brake = sh.brake;
    sim.step(cmd);
    const v = sim.vehicle;
    if (Math.abs(v.sideslip) * 57.3 > 8 && trig === '') trig = `s${sim.s?.toFixed(0)} v${(v.speed * 3.6).toFixed(0)} b${cmd.brake.toFixed(2)} t${cmd.throttle.toFixed(2)} st${cmd.steer.toFixed(2)} surf${v.wheels.map((w) => w.surface.surface).join('')}`;
    if (Math.abs(v.sideslip) * 57.3 < 3) trig = '';
    if (v.speed > 10) maxBeta = Math.max(maxBeta, Math.abs(v.sideslip));
    const beta = Math.abs(v.sideslip) * 57.3;
    if (beta > 30 && !spun) { spins++; spun = true; if (process.env.LOG && spins <= 6) console.log(`    spin @s ${sim.s.toFixed(0)} t ${(i / sim.hz).toFixed(1)} v ${(v.speed * 3.6).toFixed(0)} brk ${cmd.brake.toFixed(2)} thr ${cmd.throttle.toFixed(2)} steer ${cmd.steer.toFixed(2)} surf ${v.wheels.map((w) => w.surface.surface).join('')} trig ${trig}`); } else if (beta < 5) spun = false;
    if (v.wheels.some((w) => w.surface.surface === 2 || w.surface.surface === 3)) grassT += sim.dt;
    maxLat = Math.max(maxLat, Math.abs(sim.lateral));
  }
  const laps = sim.timing.completedLaps.map((l) => l.time.toFixed(1)).join(' ');
  return `laps [${laps}] spins ${spins} offTrack ${grassT.toFixed(1)}s maxLat ${maxLat.toFixed(1)} maxBeta ${(maxBeta * 57.3).toFixed(1)} walls ${sim.wallHits}`;
}

const pace = Number(process.argv.filter((a) => a !== '--')[2] ?? 0.85);
/** Turn-in rate scaled by TURNIN (VARIANTS=1 mode). */
class FastShaper extends KeyboardShaper {
  override turnInRate(v: number): number { return Number(process.env.TURNIN ?? 2) * super.turnInRate(v); }
}
if (process.env.MARGIN_SWEEP === '1') {
  // Steering-assist margins only: fixed angles vs sized by the tyre's peak slip. 10 seeds.
  for (const steering of (process.env.ASSIST ?? 'medium,high').split(',') as AssistLevel[]) for (const fixed of [true, false]) {
    console.log(`margins ${fixed ? 'fixed' : 'tyre-sized'}, assist ${steering}, pace ${pace}`);
    for (let seed = 1; seed <= 10; seed++) console.log(`  seed ${String(seed).padStart(2)}:`, run(KeyboardShaper, pace, steering, seed * 7919, 1, fixed));
  }
  process.exit(0);
}
if (process.env.TYRE_SWEEP === '1') {
  // Tyre cornering stiffness only (both axles), 10 seeds, same driver model and assists.
  const steering = (process.env.ASSIST ?? 'medium') as AssistLevel;
  for (const cs of [1, 1.3, 1.7]) {
    console.log(`tyre x${cs}, assist ${steering}, pace ${pace}`);
    for (let seed = 1; seed <= 10; seed++) console.log(`  seed ${String(seed).padStart(2)}:`, run(KeyboardShaper, pace, steering, seed * 7919, cs));
  }
  process.exit(0);
}
if (process.env.VARIANTS === '1') {
  // Matched: same driver model, seeds, pace and assists; one variable per row (then the pair).
  const cs = Number(process.env.CALPHA ?? 1.3);
  for (const steering of (process.env.ASSIST ?? 'off').split(',') as AssistLevel[]) for (const seed of [1, 7, 42]) {
    console.log(`assist ${steering} seed ${seed} pace ${pace}`);
    console.log('  base       :', run(KeyboardShaper, pace, steering, seed));
    console.log(`  tyre x${cs}   :`, run(KeyboardShaper, pace, steering, seed, cs));
    console.log(`  turn-in x${process.env.TURNIN ?? 2}:`, run(FastShaper, pace, steering, seed));
    console.log('  both       :', run(FastShaper, pace, steering, seed, cs));
  }
  process.exit(0);
}
for (const steering of (process.env.ASSIST ?? 'off').split(',') as AssistLevel[]) for (const seed of [1, 7, 42]) {
  console.log(`assist ${steering} seed ${seed} pace ${pace}`);
  console.log('  old:', run(OldShaper, pace, steering, seed));
  console.log('  new:', run(KeyboardShaper, pace, steering, seed));
}

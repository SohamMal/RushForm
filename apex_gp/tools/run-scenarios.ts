/**
 * Repeatable headless scenarios -> telemetry CSVs in ./telemetry and a summary on stdout.
 * Run: npm run scenarios
 * Every number here comes from the deterministic fixed-step simulation (500 Hz).
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { createCommand, defaultAssists, type Assists } from '../src/sim/commands';
import { createDefaultSimulation, defaultCarParams } from '../src/sim/factory';
import { TestDriver } from '../src/sim/testDriver';
import { FlatGround, SurfaceId } from '../src/sim/track/surface';
import { Vehicle } from '../src/sim/vehicle/vehicle';

const DT = 1 / 500;
const out: string[] = [];
const log = (s: string) => { out.push(s); console.log(s); };
mkdirSync('telemetry', { recursive: true });

function rolling(v: Vehicle, speed: number) {
  v.vx = speed;
  for (const w of v.wheels) w.omega = speed / w.tyre.radius;
  let g = 1;
  const rpm = (k: number) => ((speed / v.p.tyreRear.radius) * v.gearRatio(k) * 60) / (2 * Math.PI);
  while (g < v.p.gearbox.ratios.length && rpm(g) > 10500) g++;
  v.gear = g; v.pendingGear = g; v.clutchLocked = rpm(g) > v.p.clutch.stallRpm * 1.2;
  if (v.clutchLocked) v.engineOmega = (speed / v.p.tyreRear.radius) * v.gearRatio(g);
}

// 1. Straight-line acceleration.
{
  const v = new Vehicle(defaultCarParams(), defaultAssists());
  const c = createCommand(); c.throttle = 1;
  const g = new FlatGround();
  const marks: Record<string, number> = {};
  let t = 0;
  while (t < 70) {
    v.step(DT, c, g); t += DT;
    const kmh = v.vx * 3.6;
    for (const m of [100, 200, 250, 300]) if (!(`${m}` in marks) && kmh >= m) marks[`${m}`] = t;
  }
  log(`ACCEL  0-100 ${marks['100']?.toFixed(2)} s | 0-200 ${marks['200']?.toFixed(2)} s | 0-250 ${marks['250']?.toFixed(2) ?? 'n/a'} s | 0-300 ${marks['300']?.toFixed(2) ?? 'not reached'} | v(70 s) ${(v.vx * 3.6).toFixed(1)} km/h (TC on)`);
}

// 2. Threshold braking from several speeds (ABS on and off).
for (const abs of ['high', 'medium', 'low', 'off'] as const) {
  const parts: string[] = [];
  for (const kmh of [100, 200, 250]) {
    const v = new Vehicle(defaultCarParams(), { ...defaultAssists(), abs });
    rolling(v, kmh / 3.6);
    const c = createCommand(); c.brake = 1;
    const x0 = v.x; let t = 0, peak = 0;
    while (v.vx > 0.1 && t < 20) { v.step(DT, c, new FlatGround()); t += DT; peak = Math.max(peak, -v.ax / 9.81); }
    parts.push(`${kmh}->0 ${(v.x - x0).toFixed(1)} m (${t.toFixed(2)} s, peak ${peak.toFixed(2)} g)`);
  }
  log(`BRAKE  ABS ${abs.padEnd(6)} | ${parts.join(' | ')}`);
}

// 3. Constant-speed ramp steer: max lateral g vs speed, understeer indicator.
{
  const parts: string[] = [];
  for (const speed of [20, 35, 50, 70]) {
    const v = new Vehicle(defaultCarParams(), defaultAssists());
    rolling(v, speed);
    const c = createCommand(); let integ = 0, maxAy = 0, spun = false, ratioAt05g = NaN;
    for (let i = 0; i < 10 / DT; i++) {
      const t = i * DT;
      c.steer = Math.min(1, t / 8) * 0.6;
      const err = speed - v.vx; integ += err * DT;
      c.throttle = Math.max(0, Math.min(1, 0.15 + err * 0.3 + integ * 0.2));
      v.step(DT, c, new FlatGround());
      if (Math.abs(v.sideslip) > 0.35) spun = true;
      maxAy = Math.max(maxAy, v.ay);
      if (Number.isNaN(ratioAt05g) && v.ay > 0.5 * 9.81) ratioAt05g = v.r / ((v.vx * Math.tan(c.steer * v.p.steering.maxRoadWheelAngle)) / v.p.wheelbase);
    }
    parts.push(`${(speed * 3.6).toFixed(0)} km/h: ${(maxAy / 9.81).toFixed(2)} g${spun ? ' SPUN' : ''} (r/r_neutral@0.5g ${ratioAt05g.toFixed(2)})`);
  }
  log(`RAMP   ${parts.join(' | ')}`);
}

// 4. Surface comparison.
{
  const parts: string[] = [];
  for (const [name, id] of [['asphalt', SurfaceId.Asphalt], ['kerb', SurfaceId.Kerb], ['grass', SurfaceId.Grass], ['gravel', SurfaceId.Gravel], ['wet', SurfaceId.WetAsphalt]] as const) {
    const v = new Vehicle(defaultCarParams(), defaultAssists());
    rolling(v, 30);
    const c = createCommand(); c.brake = 1;
    const x0 = v.x; let t = 0;
    while (v.vx > 0.1 && t < 30) { v.step(DT, c, new FlatGround(id)); t += DT; }
    parts.push(`${name} ${(v.x - x0).toFixed(1)} m`);
  }
  log(`SURFACE braking 108->0 km/h: ${parts.join(' | ')}`);
}

// 5. Test-driver laps with full telemetry export.
for (const [label, assists, grip] of [['assists', defaultAssists(), 0.8], ['no-assists', { autoShift: true, braking: 'off', abs: 'off', tractionControl: 'off', steering: 'off' } as Assists, 0.8]] as const) {
  const sim = createDefaultSimulation({ ...assists }, { hz: 500, telemetryHz: 100, telemetrySeconds: 400 });
  const d = new TestDriver(sim, grip);
  const c = createCommand();
  let maxBeta = 0, maxAy = 0, maxBrake = 0, vmax = 0;
  for (let i = 0; i < sim.hz * 300 && sim.timing.lapNumber < 3; i++) {
    sim.step(d.drive(c));
    const v = sim.vehicle;
    if (v.speed > 10) maxBeta = Math.max(maxBeta, Math.abs(v.sideslip));
    maxAy = Math.max(maxAy, Math.abs(v.ay)); maxBrake = Math.max(maxBrake, -v.ax); vmax = Math.max(vmax, v.vx);
  }
  const laps = sim.timing.completedLaps.map((l) => `${l.time.toFixed(3)}${l.valid ? '' : '*'}`).join(', ');
  const s = sim.timing.bestSectors.map((x) => x.toFixed(3)).join(' / ');
  log(`LAPS   ${label} (test driver @${grip} grip): ${laps} | best sectors ${s} | vmax ${(vmax * 3.6).toFixed(0)} km/h | max |ay| ${(maxAy / 9.81).toFixed(2)} g | max decel ${(maxBrake / 9.81).toFixed(2)} g | max |beta| ${((maxBeta * 180) / Math.PI).toFixed(1)} deg | wall hits ${sim.wallHits}`);
  writeFileSync(`telemetry/laps-${label}.csv`, sim.telemetry.toCSV());
}
writeFileSync('telemetry/summary.txt', out.join('\n') + '\n');
console.log('wrote telemetry/*.csv and telemetry/summary.txt');

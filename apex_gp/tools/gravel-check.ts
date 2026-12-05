/**
 * Gravel behaviour on flat ground (no track geometry), per traction-control level:
 *  - drive out from rest at full throttle (what the player does after beaching the car);
 *  - recover from 20 km/h at full throttle;
 *  - coast in from 150 km/h without inputs (how hard the trap slows the car).
 * Usage: npx vite-node tools/gravel-check.ts
 */
import { SurfaceId } from '../src/sim/track/surface';
import { ASSISTS, flat, makeVehicle, run, setRolling } from '../tests/helpers';
import type { AssistLevel } from '../src/sim/commands';

const kmh = (v: number) => (v * 3.6).toFixed(0).padStart(3);
const gravel = flat(SurfaceId.Gravel);

for (const tc of ['off', 'low', 'medium', 'high'] as AssistLevel[]) {
  const a = { ...ASSISTS, tractionControl: tc };
  // From rest.
  let v = makeVehicle(a);
  const at: number[] = [];
  let minTc = 1;
  run(v, 6, (_t, c) => { c.throttle = 1; }, gravel, (t, vv) => { minTc = Math.min(minTc, vv.tcFactor); if ([2, 4, 6].some((s) => Math.abs(t - s) < 1e-6)) at.push(vv.vx); });
  const restDist = v.x;
  // From 20 km/h.
  v = makeVehicle(a); setRolling(v, 20 / 3.6);
  run(v, 3, (_t, c) => { c.throttle = 1; }, gravel);
  const rec = v.vx;
  // Coasting in from 150 km/h.
  v = makeVehicle(a); setRolling(v, 150 / 3.6);
  let t50 = NaN, dStop = NaN;
  run(v, 8, () => {}, gravel, (t, vv) => {
    if (Number.isNaN(t50) && vv.vx < 50 / 3.6) t50 = t;
    if (Number.isNaN(dStop) && vv.vx < 1) dStop = vv.x;
  });
  console.log(`TC ${tc.padEnd(6)} from rest: ${kmh(at[0])} / ${kmh(at[1])} / ${kmh(at[2])} km/h at 2/4/6 s (${restDist.toFixed(0)} m, min TC factor ${minTc.toFixed(2)})` +
    ` | 20 km/h + 3 s full throttle: ${kmh(rec)} km/h | coast from 150: <50 km/h after ${t50.toFixed(1)} s, stop at ${Number.isNaN(dStop) ? '>' + v.x.toFixed(0) : dStop.toFixed(0)} m`);
}
// Reference: asphalt coast-down and grass.
for (const [name, s] of [['asphalt', SurfaceId.Asphalt], ['grass', SurfaceId.Grass]] as const) {
  const v = makeVehicle(ASSISTS); setRolling(v, 150 / 3.6);
  run(v, 3, () => {}, flat(s));
  console.log(`${name}: coast 150 km/h for 3 s -> ${kmh(v.vx)} km/h`);
}

// Turning out of the trap: full throttle with the steering held at a given fraction of lock, from 20 km/h.
for (const lock of [0.5, 1]) {
  const parts: string[] = [];
  for (const tc of ['off', 'low', 'medium', 'high'] as AssistLevel[]) {
    const v = makeVehicle({ ...ASSISTS, tractionControl: tc, steering: 'off' }); setRolling(v, 20 / 3.6);
    let tcSum = 0, n = 0;
    run(v, 4, (_t, c) => { c.throttle = 1; c.steer = lock; }, gravel, (_t, vv) => { tcSum += vv.tcFactor; n++; });
    parts.push(`${tc}: ${kmh(v.speed)} km/h (mean TC ${(tcSum / n).toFixed(2)})`);
  }
  console.log(`steer ${lock * 100}% lock, 20 km/h + 4 s full throttle -> ` + parts.join(', '));
}

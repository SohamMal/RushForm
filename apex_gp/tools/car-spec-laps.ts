/**
 * Team-car calibration: solo AI laps with the car spec of different carPace values, everything else equal (same AI
 * pace, same seed, same track). One variable per row: the car.
 * Run: npx vite-node tools/car-spec-laps.ts [pace] [carPace...]   (TRACK=<id>, PART=power|downforce|grip|all)
 * Output: lap time, delta to the reference car (carPace 0.72), offs, wall hits, max sideslip.
 */
import { AiDriver } from '../src/sim/ai/aiDriver';
import { aiLineFor } from '../src/sim/ai/aiLine';
import { createCommand, type Assists } from '../src/sim/commands';
import { createDefaultSimulation, DEFAULT_TRACK_ID, isTrackId } from '../src/sim/factory';
import { NEUTRAL_SPEC, specForCarPace, type CarSpec } from '../src/sim/vehicle/carSpec';
import { SurfaceId } from '../src/sim/track/surface';

const AI_ASSISTS: Assists = { autoShift: true, braking: 'off', abs: 'medium', tractionControl: 'medium', steering: 'off' };
const trackId = isTrackId(process.env.TRACK) ? process.env.TRACK : DEFAULT_TRACK_ID;
const part = process.env.PART ?? 'all';
const args = process.argv.slice(2).map(Number).filter((x) => x > 0);
const pace = args[0] ?? 0.9;
const carPaces = args.length > 1 ? args.slice(1) : [0.485, 0.6, 0.72, 0.82, 0.905];

function only(spec: CarSpec): CarSpec {
  if (part === 'all') return spec;
  return { ...NEUTRAL_SPEC, [part]: spec[part as keyof CarSpec] } as CarSpec;
}

function lap(spec: CarSpec): { time: number; offs: number; walls: number; slip: number } {
  const sim = createDefaultSimulation({ ...AI_ASSISTS }, { telemetrySeconds: 1 }, undefined, trackId);
  sim.vehicle.carSpec = spec;
  const ai = new AiDriver(sim, aiLineFor(sim.track, sim.vehicle.p), { pace, braking: pace * 0.95, consistency: 1, aggression: 0.5, reaction: 0.2 }, 1);
  ai.lightsOut();
  const cmd = createCommand();
  let offs = 0, wasOff = false, slip = 0;
  const end = 3 * (sim.track.length / 50 + 15);
  while (sim.time < end && sim.timing.lapNumber < 3) {
    ai.drive(cmd, [], false);
    sim.step(cmd);
    const off = sim.vehicle.wheels.every((w) => w.surface.surface !== SurfaceId.Asphalt && w.surface.surface !== SurfaceId.Kerb);
    if (off && !wasOff) offs++;
    wasOff = off;
    if (sim.vehicle.speed > 10) slip = Math.max(slip, Math.abs(sim.vehicle.sideslip));
  }
  const second = sim.timing.completedLaps[1];
  return { time: second ? second.time : Number.NaN, offs, walls: sim.wallHits, slip: slip * 57.3 };
}

const ref = lap(NEUTRAL_SPEC);
console.log(`${trackId} pace ${pace} part ${part}: reference lap ${ref.time.toFixed(3)} offs ${ref.offs} walls ${ref.walls}`);
for (const cp of carPaces) {
  const spec = only(specForCarPace(cp));
  const r = lap(spec);
  const pct = ((r.time - ref.time) / ref.time) * 100;
  console.log(`carPace ${cp.toFixed(3)} power ${spec.power.toFixed(3)} df ${spec.downforce.toFixed(3)} drag ${spec.drag.toFixed(3)} grip ${spec.grip.toFixed(3)}: ` +
    `lap ${r.time.toFixed(3)} (${(r.time - ref.time >= 0 ? '+' : '') + (r.time - ref.time).toFixed(3)} s, ${pct >= 0 ? '+' : ''}${pct.toFixed(2)} %) offs ${r.offs} walls ${r.walls} maxSlip ${r.slip.toFixed(1)}deg`);
}

/**
 * Solo AI laps on Monza at several pace settings: lap times, offs, wall hits, max |sideslip|.
 * Run: npx vite-node tools/ai-lap.ts [pace...]   (TRACK=<id> for another circuit; default monza)
 */
import { AiDriver } from '../src/sim/ai/aiDriver';
import { aiLineFor } from '../src/sim/ai/aiLine';
import { createCommand, type Assists } from '../src/sim/commands';
import { createDefaultSimulation, DEFAULT_TRACK_ID, isTrackId } from '../src/sim/factory';
import { SurfaceId } from '../src/sim/track/surface';

const AI_ASSISTS: Assists = { autoShift: true, braking: 'off', abs: 'medium', tractionControl: 'medium', steering: 'off' };
const trackId = isTrackId(process.env.TRACK) ? process.env.TRACK : DEFAULT_TRACK_ID;
const paces = process.argv.slice(2).map(Number).filter((x) => x > 0);
for (const pace of paces.length ? paces : [0.9, 0.95, 1.0]) {
  const sim = createDefaultSimulation({ ...AI_ASSISTS }, { telemetrySeconds: 1 }, undefined, trackId);
  const ai = new AiDriver(sim, aiLineFor(sim.track, sim.vehicle.p), { pace, braking: pace * 0.95, consistency: 1, aggression: 0.5, reaction: 0.2 }, 1);
  ai.lightsOut();
  const cmd = createCommand();
  let offs = 0, wasOff = false, maxSlip = 0;
  const t0 = performance.now();
  const end = 3 * (sim.track.length / 50 + 15);
  let steps = 0;
  while (sim.time < end && sim.timing.lapNumber < 3) {
    ai.drive(cmd, [], false);
    sim.step(cmd);
    steps++;
    const off = sim.vehicle.wheels.every((w) => w.surface.surface !== SurfaceId.Asphalt && w.surface.surface !== SurfaceId.Kerb);
    if (off && !wasOff) { offs++; console.log(`  off at s=${sim.s.toFixed(0)} v=${(sim.vehicle.speed * 3.6).toFixed(0)} lat=${sim.lateral.toFixed(1)}`); }
    wasOff = off;
    if (sim.vehicle.speed > 10) maxSlip = Math.max(maxSlip, Math.abs(sim.vehicle.sideslip));
  }
  const ms = performance.now() - t0;
  const laps = sim.timing.completedLaps.map((l) => `${l.time.toFixed(3)}${l.valid ? '' : '*'}`).join(' ');
  console.log(`pace ${pace}: laps [${laps}] offs ${offs} walls ${sim.wallHits} maxSlip ${(maxSlip * 57.3).toFixed(1)}deg  ${(ms * 1000 / steps).toFixed(1)} us/step`);
}

/**
 * Replay fidelity: how much state does a telemetry-row restore (tools/telemetryState.ts) lose?
 *
 * A reference run is driven by the test driver. At a boundary tick (a telemetry row, shortly
 * before a trail-braking corner entry) it captures a complete snapshot and then the exact
 * per-tick commands for the next 2 s. Copies of the simulation are then restored at the boundary
 * in different ways and fed the same commands:
 *   - full snapshot (must reproduce the reference exactly, or the snapshot itself misses state);
 *   - restoreFromRow from the recorded rows (as the replay tools do with player CSVs);
 *   - restoreFromRow plus one group of the missing state at a time, to see which group matters.
 * Command line: tools/replay-fidelity.ts. Used by tests/replay_fidelity.test.ts.
 */
import { createCommand, type AssistLevel, type DriverCommand } from '../src/sim/commands';
import { createDefaultSimulation, type TrackId } from '../src/sim/factory';
import { TestDriver } from '../src/sim/testDriver';
import type { Simulation } from '../src/sim/world';
import { applyFields, applySnapshot, captureSnapshot, type SimSnapshot } from './simSnapshot';
import { restoreFromRow, type TelemetryRow } from './telemetryState';

export const GROUPS: Record<string, { vehicle: string[]; wheel: string[] }> = {
  'suspension (compression, velocity, road height)': { vehicle: [], wheel: ['compression', 'compressionVel', 'prevRoadHeight', 'suspForce'] },
  'ABS factors': { vehicle: [], wheel: ['absFactor'] },
  'load-transfer lag states': { vehicle: ['sumFxPrev', 'fyFrontPrev', 'fyRearPrev'], wheel: [] },
  'gearbox / clutch / TC timers': { vehicle: ['shiftTimer', 'pendingGear', 'clutchLocked', 'reverseTimer', 'prevShiftUp', 'prevShiftDown', 'tcFactor', 'engineOmega'], wheel: [] },
  'exact (unrounded) restored values': { vehicle: ['x', 'y', 'yaw', 'vx', 'vy', 'r', 'heave', 'heaveV', 'pitch', 'pitchV', 'roll', 'rollV'], wheel: ['omega', 'defX', 'defY'] },
  'tyre temperature / wear': { vehicle: [], wheel: ['temperature', 'wear'] },
};

interface Sample { x: number; y: number; beta: number; speed: number }

export function fidelityRun(trackId: TrackId, abs: AssistLevel, horizon = 2, pace = 0.95, lead = 0.3, needAbs = false) {
  const assists = { autoShift: true, braking: 'off' as AssistLevel, abs, tractionControl: 'medium' as AssistLevel, steering: 'off' as AssistLevel };
  const make = () => createDefaultSimulation({ ...assists }, {}, undefined, trackId);

  // Find a boundary: `lead` s before the first trail-braking moment after 15 s.
  const probe = make(), pd = new TestDriver(probe, pace), c0 = createCommand();
  let event = -1;
  for (let i = 0; i < probe.hz * 120 && event < 0; i++) {
    pd.drive(c0); probe.step(c0);
    // On a 10 ms telemetry boundary, so with lead 0 the snapshot is taken at the event itself.
    if (probe.time > 15 && probe.stepCount % Math.round(probe.hz / 100) === 0 && c0.brake > 0.3 && Math.abs(c0.steer) > 0.05 && (!needAbs || probe.vehicle.wheels.some((w) => w.absFactor < 1))) event = probe.stepCount;
  }
  if (event < 0) throw new Error('no boundary event found');
  const every = Math.round(probe.hz / 100);
  const K = Math.floor((event - lead * probe.hz) / every) * every;

  // Reference run up to K, snapshot, then record commands and trajectory.
  const ref = make(), drv = new TestDriver(ref, pace), cmd = createCommand();
  while (ref.stepCount < K) { drv.drive(cmd); ref.step(cmd); }
  const snap = captureSnapshot(ref);
  const tel = ref.telemetry, n = tel.size;
  const rowAt = (i: number): TelemetryRow => Object.fromEntries(tel.channels.map((ch, c) => [ch, Math.round(tel.get(i, c) * 10000) / 10000])); // CSV precision
  const rowK = rowAt(n - 1), rowPrev = rowAt(n - 2);
  const cmds: DriverCommand[] = [], refTrace: Sample[] = [];
  const H = Math.round(horizon * ref.hz);
  for (let i = 0; i < H; i++) {
    drv.drive(cmd); cmds.push({ ...cmd }); ref.step(cmd); refTrace.push(sample(ref));
  }

  const variants: [string, (s: Simulation) => void][] = [
    ['full snapshot', (s) => applySnapshot(s, snap)],
    ['restoreFromRow (CSV row)', (s) => restoreFromRow(s, rowK, rowPrev)],
    ...Object.entries(GROUPS).map(([g, f]): [string, (s: Simulation) => void] => [`row + ${g}`, (s) => { restoreFromRow(s, rowK, rowPrev); applyFields(s, snap, f.vehicle, f.wheel); }]),
    ['row + all groups', (s) => { restoreFromRow(s, rowK, rowPrev); for (const f of Object.values(GROUPS)) applyFields(s, snap, f.vehicle, f.wheel); }],
  ];
  const results = variants.map(([name, restore]) => {
    const s = make();
    restore(s);
    const err = { pos05: 0, pos1: 0, pos2: 0, beta: 0, speed: 0 };
    for (let i = 0; i < H; i++) {
      s.step(cmds[i]);
      const a = sample(s), b = refTrace[i];
      const pe = Math.hypot(a.x - b.x, a.y - b.y), t = (i + 1) / s.hz;
      if (t <= 0.5) err.pos05 = Math.max(err.pos05, pe);
      if (t <= 1) err.pos1 = Math.max(err.pos1, pe);
      err.pos2 = Math.max(err.pos2, pe);
      err.beta = Math.max(err.beta, Math.abs(a.beta - b.beta));
      err.speed = Math.max(err.speed, Math.abs(a.speed - b.speed));
    }
    return { name, ...err };
  });
  return { boundaryT: K / probe.hz, speed: rowK.speed_kmh, absCycling: snap.wheels.some((w) => (w.w.absFactor as number) < 1), snap: snap as SimSnapshot, results };
}

function sample(s: Simulation): Sample {
  const v = s.vehicle;
  return { x: v.x, y: v.y, beta: v.sideslip * 57.2958, speed: v.speed * 3.6 };
}


import type { Simulation } from '../src/sim/world';

/**
 * Complete state snapshot of a simulation, for replay-fidelity checks. Copies every own number
 * and boolean field of the vehicle, each wheel (plus its tyre-force and surface records), the
 * simulation itself and the braking assist. Parameters and other object references are left alone
 * (they do not change while driving). Generic on purpose: a field added later is captured too.
 */
export interface SimSnapshot { sim: Rec; vehicle: Rec; wheels: { w: Rec; forces: Rec; surface: Rec }[]; braking: Rec }
type Rec = Record<string, number | boolean>;

function grab(o: object): Rec {
  const r: Rec = {};
  for (const [k, v] of Object.entries(o)) if (typeof v === 'number' || typeof v === 'boolean') r[k] = v;
  return r;
}
function put(o: object, r: Rec): void { Object.assign(o, r); }

export function captureSnapshot(sim: Simulation): SimSnapshot {
  const v = sim.vehicle;
  return {
    sim: grab(sim), vehicle: grab(v), braking: grab(sim.brakingAssist),
    wheels: v.wheels.map((w) => ({ w: grab(w), forces: grab(w.forces), surface: grab(w.surface) })),
  };
}

export function applySnapshot(sim: Simulation, s: SimSnapshot): void {
  const v = sim.vehicle;
  put(sim, s.sim); put(v, s.vehicle); put(sim.brakingAssist, s.braking);
  v.wheels.forEach((w, i) => { put(w, s.wheels[i].w); put(w.forces, s.wheels[i].forces); put(w.surface, s.wheels[i].surface); });
  sim.track.resetHints();
}

/** Copy only the named vehicle / wheel fields from a snapshot (for finding which state matters). */
export function applyFields(sim: Simulation, s: SimSnapshot, vehicleKeys: string[], wheelKeys: string[]): void {
  const v = sim.vehicle as unknown as Rec;
  for (const k of vehicleKeys) v[k] = s.vehicle[k];
  sim.vehicle.wheels.forEach((w, i) => { const wr = w as unknown as Rec; for (const k of wheelKeys) wr[k] = s.wheels[i].w[k]; });
}

/**
 * Surface table. Values are documented gameplay approximations, not measured data:
 *  - grip: multiplier on tyre peak friction coefficient.
 *  - rollingResistance: coefficient (force = c * Fz), includes sinkage/drag for loose surfaces. For
 *    loose surfaces it is the value at speed; see looseResistance() for the speed dependence.
 *  - roughness: amplitude (m) of the road-height input fed into suspension.
 */
export const SurfaceId = { Asphalt: 0, Kerb: 1, Grass: 2, Gravel: 3, WetAsphalt: 4, Runoff: 5, PackedSnow: 6, Ice: 7, LooseSnow: 8 } as const;
export type SurfaceId = (typeof SurfaceId)[keyof typeof SurfaceId];

/** Surfaces whose rolling resistance is mostly ploughing (it grows with speed). */
export const isLoose = (s: SurfaceId): boolean => s === SurfaceId.LooseSnow || s === SurfaceId.Grass || s === SurfaceId.Gravel;

/**
 * Rolling-resistance coefficient of a loose surface at ground speed `v` (m/s). Ploughing through
 * gravel drags hard at speed (the trap's job) but little at walking pace, or a car that stops in
 * it could never drive out on 0.42 grip (2026-12-04 drive: 10 s to crawl out of the second-chicane
 * trap). 40 % of the full value at rest, rising to full at 30 m/s (108 km/h).
 */
export function looseResistance(full: number, v: number): number {
  return full * (0.4 + 0.6 * Math.min(1, Math.abs(v) / 30));
}

export interface SurfaceProps {
  readonly name: string;
  readonly grip: number;
  readonly rollingResistance: number;
  readonly roughness: number;
  readonly wetness: number;
}

export const SURFACES: readonly SurfaceProps[] = [
  { name: 'asphalt', grip: 1.0, rollingResistance: 0.012, roughness: 0.0, wetness: 0 },
  { name: 'kerb', grip: 0.9, rollingResistance: 0.016, roughness: 0.012, wetness: 0 },
  { name: 'grass', grip: 0.5, rollingResistance: 0.06, roughness: 0.006, wetness: 0 },
  { name: 'gravel', grip: 0.42, rollingResistance: 0.3, roughness: 0.012, wetness: 0 },
  { name: 'wet-asphalt', grip: 0.7, rollingResistance: 0.014, roughness: 0.0, wetness: 1 },
  // Paved, painted run-off behind the kerbs: firm like the road, but paint and dust cost grip, so
  // running wide is safe yet slower. Off track for the track limits (world.ts counts it as off).
  { name: 'runoff', grip: 0.85, rollingResistance: 0.014, roughness: 0.002, wetness: 0 },
  { name: 'packed-snow', grip: 0.70, rollingResistance: 0.025, roughness: 0.002, wetness: 0 },
  { name: 'ice', grip: 0.41, rollingResistance: 0.015, roughness: 0.0005, wetness: 0 },
  { name: 'loose-snow', grip: 0.47, rollingResistance: 0.12, roughness: 0.008, wetness: 0 },
];

export interface SurfaceSample {
  surface: SurfaceId;
  grip: number;
  rollingResistance: number;
  /** Road height under the point (m, +Z up), including roughness profile. */
  height: number;
  /** Distance along track centreline (m). */
  s: number;
  /** Signed lateral offset from centreline (m, + = left). */
  lateral: number;
}

export function createSurfaceSample(): SurfaceSample {
  return { surface: SurfaceId.Asphalt, grip: 1, rollingResistance: 0.012, height: 0, s: 0, lateral: 0 };
}

/** Anything that can answer "what is under this world point". */
export interface GroundQuery {
  /** slot: caller-owned cache slot index (per wheel / per probe) for temporal coherence. */
  sample(x: number, y: number, slot: number, out: SurfaceSample): void;
}

/** Infinite flat plane with a single surface. Used by unit tests. */
export class FlatGround implements GroundQuery {
  surface: SurfaceId;
  constructor(surface: SurfaceId = SurfaceId.Asphalt) { this.surface = surface; }
  sample(_x: number, _y: number, _slot: number, out: SurfaceSample): void {
    const p = SURFACES[this.surface];
    out.surface = this.surface;
    out.grip = p.grip;
    out.rollingResistance = p.rollingResistance;
    out.height = 0;
    out.s = 0;
    out.lateral = 0;
  }
}

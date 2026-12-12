/**
 * Team car performance as four multipliers on the shared car (career mode). 1 everywhere is the car as it is
 * today, bit for bit (x * 1 is exact), so races outside career mode and teams at the reference pace are unchanged.
 *
 *  power      full-throttle engine torque
 *  downforce  lift coefficient (clA)
 *  drag       drag coefficient (cdA); more downforce costs some drag
 *  grip       tyre friction on every surface (mechanical grip)
 *
 * The mapping from a team's `carPace` (0..1, TeamState) is one line per multiplier and is calibrated with
 * tools/car-spec-laps.ts (see docs/design/CAREER.md, "Team cars").
 */
export interface CarSpec { power: number; downforce: number; drag: number; grip: number }

export const NEUTRAL_SPEC: CarSpec = Object.freeze({ power: 1, downforce: 1, drag: 1, grip: 1 });

/** Car pace of the reference car (RUSHFORM at the start of a career): its spec is the neutral spec. */
export const REFERENCE_CAR_PACE = 0.72;

/** Slopes per unit of carPace away from the reference. Calibrated, see tools/car-spec-laps.ts. */
export const SPEC_SLOPE = { power: 0.15, downforce: 0.28, drag: 0.11, grip: 0.083 } as const;

/**
 * Corner-speed factor an AI driver applies for a car: speed scales with the square root of grip, and downforce
 * helps a little (it only acts at speed). Exactly 1 for the neutral spec.
 */
export function specCornerFactor(s: CarSpec): number {
  return Math.sqrt(s.grip) * (1 + 0.15 * (s.downforce - 1));
}

const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));

export function specForCarPace(carPace: number): CarSpec {
  const d = clamp(carPace, 0.3, 1) - REFERENCE_CAR_PACE;
  if (d === 0) return NEUTRAL_SPEC;
  return {
    power: 1 + SPEC_SLOPE.power * d,
    downforce: 1 + SPEC_SLOPE.downforce * d,
    drag: 1 + SPEC_SLOPE.drag * d,
    grip: 1 + SPEC_SLOPE.grip * d,
  };
}

/**
 * How much slower (fraction of lap time) a car with this carPace is than the reference car; negative = faster.
 * Used where no car is simulated (AI qualifying times). Calibrated with tools/car-spec-laps.ts.
 */
export const LAP_FRACTION_PER_CARPACE = 0.062;
export function lapFractionFor(carPace: number): number {
  return (REFERENCE_CAR_PACE - clamp(carPace, 0.3, 1)) * LAP_FRACTION_PER_CARPACE;
}

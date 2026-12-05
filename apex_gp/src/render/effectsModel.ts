/**
 * When the player's car leaves marks, smoke, dust and sparks. Pure rules (no Three.js) so they can
 * be unit-tested; src/render/effects.ts turns them into geometry and particles.
 *
 * The thresholds are visual choices, matched to the tyre model's quantities:
 *  - phi is combined slip relative to the friction peak (1 = at the peak, above = sliding);
 *  - slipRatio < 0 is braking slip (-1 = locked), > 0 is wheelspin.
 * Sparks come from the titanium skid blocks under the floor when the car bottoms out: we use the
 * suspension reaching its bump stop at speed as the sign that the plank touches the road.
 */
export interface WheelFxInput {
  phi: number;
  slipRatio: number;
  /** SurfaceId: 0 asphalt, 1 kerb, 2 grass, 3 gravel, 4 wet asphalt, 5 paved run-off. */
  surface: number;
  /** Suspension compression from static (m) and its bump-stop travel (m). */
  compression: number;
  bumpTravel: number;
}

export interface WheelFx {
  /** Skid-mark darkness 0..1 (0 = no mark). */
  mark: number;
  /** Particles per second. */
  smoke: number;
  dust: number;
  sparks: number;
  /** 2 = grass dust, 3 = gravel dust (colour), 0 otherwise. */
  dustKind: number;
}

const clamp01 = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);
const SPARK_SPEED = 150 / 3.6;

export function wheelFx(w: WheelFxInput, speed: number): WheelFx {
  const out: WheelFx = { mark: 0, smoke: 0, dust: 0, sparks: 0, dustKind: 0 };
  if (speed < 2) return out;
  const paved = w.surface === 0 || w.surface === 1 || w.surface === 4 || w.surface === 5;
  if (paved) {
    const lock = clamp01((-w.slipRatio - 0.12) / 0.3);
    const spin = clamp01((w.slipRatio - 0.15) / 0.35);
    const slide = clamp01((w.phi - 1.04) / 0.3);
    out.mark = Math.max(lock, spin, slide * 0.8);
    // Smoke needs real sliding: a locked or spinning tyre, or a big slide (not just a scrub at the limit).
    const smoke = Math.max(clamp01((-w.slipRatio - 0.3) / 0.4), clamp01((w.slipRatio - 0.25) / 0.4), clamp01((w.phi - 1.2) / 0.4));
    out.smoke = w.surface === 4 ? 0 : smoke * 45;
  } else if (w.surface === 2 || w.surface === 3) {
    out.dustKind = w.surface;
    out.dust = clamp01(speed / 30) * (w.surface === 3 ? 90 : 45) * (0.6 + 0.4 * clamp01(w.phi));
  }
  if (speed > SPARK_SPEED) {
    const over = w.compression - w.bumpTravel - 0.002;
    if (over > 0) out.sparks = clamp01(over / 0.006) * 600 * clamp01((speed - SPARK_SPEED) / 15 + 0.3);
  }
  return out;
}

/** Turn a rate (per second) into a whole number of particles for this frame, carrying the remainder. */
export function emitCount(rate: number, dt: number, carry: { v: number }): number {
  carry.v += rate * dt;
  const n = Math.floor(carry.v);
  carry.v -= n;
  return n;
}

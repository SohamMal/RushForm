/**
 * Pure (DOM-free) maths for driving on a touch screen. Like KeyboardShaper, it only changes what the
 * "driver" asks for; the vehicle physics are the same as on a computer.
 */
import { clamp } from '../sim/math/scalar';

/** Share of the slide that does nothing, so a resting thumb drives straight. */
const DEAD = 0.05;
/** Above 1: gentle near the centre, full lock still reached at the end of the slide. */
const CURVE = 1.35;
/** Seconds from straight to the most the tyres can use: quick enough for a chicane, no thumb twitches. */
const FULL_TIME = 0.14;

/** Steering (-1 right .. +1 left, as DriverCommand.steer) for a thumb `dx` pixels right of where it landed. */
export function slideSteer(dx: number, reach: number): number {
  const t = Math.min(1, Math.abs(dx) / reach);
  if (t <= DEAD) return 0;
  return -Math.sign(dx) * ((t - DEAD) / (1 - DEAD)) ** CURVE;
}

/** A thumb past the end of the slide drags the centre along, so turning back works at once. */
export function slideCentre(centre: number, x: number, reach: number): number {
  return clamp(centre, x - reach, x + reach);
}

/**
 * Steering for the phone turned like a wheel. `gx`, `gy` are the in-plane gravity readings. Level is always one
 * of the two landscape directions, so nothing has to be calibrated; readings with the opposite sign
 * (iPhone and Android disagree) give the same answer. Null while the phone lies too flat to tell.
 */
export function tiltSteer(gx: number, gy: number): number | null {
  if (!Number.isFinite(gx) || !Number.isFinite(gy) || Math.hypot(gx, gy) < 3) return null;
  const angle = Math.atan2(gx, gy);
  const level = angle >= 0 ? Math.PI / 2 : -Math.PI / 2;
  const roll = ((angle - level) * 180) / Math.PI;
  return Math.sign(roll) * Math.min(1, Math.max(0, (Math.abs(roll) - 2.5) / 35)) ** 1.35;
}

/** Move the steering towards the thumb, no faster than FULL_TIME for the whole usable range. */
export function followSteer(current: number, wanted: number, limit: number, dt: number): number {
  const goal = wanted * limit, step = (limit / FULL_TIME) * dt;
  return current + clamp(goal - current, -step, step);
}

export interface Pedals { throttle: number; brake: number }

/**
 * Automatic gas. Full throttle unless the player brakes or the car has to wait for the start. Under a
 * caution, where `speedCap` (m/s) is finite, it holds that speed, braking gently if the car arrives too fast.
 */
export function autoGas(speed: number, braking: boolean, wait: boolean, speedCap: number): Pedals {
  if (braking) return { throttle: 0, brake: 1 };
  if (wait) return { throttle: 0, brake: 0 };
  if (!Number.isFinite(speedCap)) return { throttle: 1, brake: 0 };
  const spare = speedCap - 1 - speed;
  return { throttle: clamp(spare * 0.3, 0, 1), brake: spare < -2 ? clamp((-spare - 2) * 0.12, 0, 0.7) : 0 };
}

/** Is this car standing still although it should be driving? Feed every frame; true after `after` seconds. */
export class StuckWatch {
  private time = 0;
  constructor(private readonly after = 2.5) {}
  update(dt: number, speed: number, shouldMove: boolean): boolean {
    this.time = shouldMove && Math.abs(speed) < 2 ? this.time + dt : 0;
    return this.time > this.after;
  }
}

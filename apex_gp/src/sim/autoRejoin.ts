import { wrapAngle } from './math/scalar';
import type { Simulation } from './world';

/** Seconds a car may stand stranded before it is put back on the track. */
export const REJOIN_SECONDS = 5;
/** Say nothing for the first moments: most stops off the road are over by then. */
const QUIET_SECONDS = 1.5;
const STOPPED = 2, DRIVING = 4, MOVED = 3;

/** Off the road or facing the wrong way, and not in the pit lane. */
export function stranded(sim: Simulation): boolean {
  const { track, vehicle } = sim;
  const pit = track.pit;
  if (pit && pit.area(pit.rel(sim.s), -sim.lateral) !== 'none') return false;
  return Math.abs(sim.lateral) > track.def.width / 2 + 0.5 || Math.abs(wrapAngle(vehicle.yaw - track.poseAt(sim.s, 0).heading)) > 1.6;
}

/**
 * The player's own "put me back": counts while the car stands stranded. Driving off (or 3 m of progress, for a car
 * creeping out of gravel) ends the count; cancel() ends it until the car has driven again or is back on the road.
 */
export class AutoRejoin {
  private time = 0;
  private x = 0;
  private y = 0;
  private cancelled = false;

  /** Call once a frame. `allowed`: driving, and nobody else is in charge of the car. Returns true when the car is due back. */
  update(dt: number, sim: Simulation, allowed: boolean): boolean {
    const v = sim.vehicle, speed = v.speed;
    const out = stranded(sim);
    if (speed > DRIVING || !out) this.cancelled = false;
    if (!allowed || this.cancelled || speed > DRIVING || !out) { this.time = 0; return false; }
    if (this.time === 0) { if (speed > STOPPED) return false; this.x = v.x; this.y = v.y; }
    else if (Math.hypot(v.x - this.x, v.y - this.y) > MOVED) { this.time = 0; return false; }
    this.time += dt;
    return this.time >= REJOIN_SECONDS;
  }

  /** Whole seconds left to show, 0 while waiting for a gap, or null when there is nothing to say. */
  get left(): number | null {
    return this.time < QUIET_SECONDS ? null : Math.max(0, Math.ceil(REJOIN_SECONDS - this.time));
  }

  cancel(): void { this.cancelled = true; this.time = 0; }
  done(): void { this.time = 0; }
}

import type { AssistLevel, DriverCommand } from './commands';
import { clamp } from './math/scalar';
import { computeSpeedProfile, profileSpeedAt } from './speedProfile';
import type { Simulation } from './world';

/**
 * Braking assist (racing-game style): automatically adds brake, and lifts the throttle, when the car
 * is faster than a safe speed for the corners ahead. It only ever ADDS braking to the driver's
 * command; it never steers and never changes the physics. Distinct from ABS.
 *
 * Levels set how conservative the safe-speed profile is and how early/strongly it intervenes:
 *   low    - catches only big overspeed (profile at ~100 % of estimated grip, 5 m/s tolerance)
 *   medium - profile at 92 % grip, 2.5 m/s tolerance
 *   high   - profile at 85 % grip, 1 m/s tolerance (beginner: brakes for you into every corner)
 * It is active only when the car is on or near the track and travelling forwards along it.
 */
const LEVELS: Record<AssistLevel, { grip: number; tolerance: number } | null> = {
  off: null,
  low: { grip: 1.0, tolerance: 5 },
  medium: { grip: 0.92, tolerance: 2.5 },
  high: { grip: 0.85, tolerance: 1 },
};

export class BrakingAssist {
  private readonly sim: Simulation;
  private readonly profiles = new Map<AssistLevel, Float32Array>();
  level: AssistLevel;
  /** Brake added on the last call (0..1), for HUD/telemetry. */
  active = 0;

  constructor(sim: Simulation, level: AssistLevel) {
    this.sim = sim;
    this.level = level;
  }

  private profile(level: AssistLevel): Float32Array | null {
    const cfg = LEVELS[level];
    if (!cfg) return null;
    let p = this.profiles.get(level);
    if (!p) { p = computeSpeedProfile(this.sim.track, this.sim.vehicle.p, cfg.grip, 0.8); this.profiles.set(level, p); }
    return p;
  }

  /** A cautious speed (m/s) for where the car is now, whatever the assist is set to. */
  safeSpeed(): number { return profileSpeedAt(this.sim.track, this.profile('high')!, this.sim.s + this.sim.vehicle.vx * 0.2); }

  /** Modify the driver's command in place (call once per step, before sim.step). */
  apply(cmd: DriverCommand): DriverCommand {
    this.active = 0;
    const cfg = LEVELS[this.level];
    const prof = this.profile(this.level);
    if (!cfg || !prof) return cmd;
    const sim = this.sim, v = sim.vehicle, track = sim.track;
    if (v.vx < 8 || Math.abs(sim.lateral) > track.def.width / 2 + 3) return cmd;
    // Must be heading roughly along the track.
    const pose = track.poseAt(sim.s, 0);
    let dh = v.yaw - pose.heading;
    dh = Math.atan2(Math.sin(dh), Math.cos(dh));
    if (Math.abs(dh) > 0.6) return cmd;
    // Look slightly ahead to cover the driver's/actuator reaction (~0.2 s).
    const vt = profileSpeedAt(track, prof, sim.s + v.vx * 0.2);
    const over = v.vx - vt - cfg.tolerance;
    if (over <= 0) return cmd;
    const add = clamp(over * 0.35, 0, 1);
    this.active = add;
    if (add > cmd.brake) cmd.brake = add;
    cmd.throttle = Math.min(cmd.throttle, clamp(1 - add * 3, 0, 1));
    return cmd;
  }
}

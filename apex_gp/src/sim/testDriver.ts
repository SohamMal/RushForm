import type { DriverCommand } from './commands';
import { clamp } from './math/scalar';
import { computeSpeedProfile, profileSpeedAt } from './speedProfile';
import type { Simulation } from './world';

/**
 * Scenario test driver (pure pursuit on the centreline + curvature speed profile).
 * This is a deterministic TEST HARNESS used to prove the car can lap repeatably and to
 * generate telemetry. It is NOT the race AI (that is M4 and will drive a racing line).
 */
export class TestDriver {
  readonly profile: Float32Array;
  private readonly sim: Simulation;
  /** Fraction of the estimated grip the profile uses. */
  readonly gripFactor: number;
  private throttle = 0;

  constructor(sim: Simulation, gripFactor = 0.8) {
    this.sim = sim;
    this.gripFactor = gripFactor;
    this.profile = computeSpeedProfile(sim.track, sim.vehicle.p, gripFactor);
  }

  targetSpeedAt(s: number): number {
    return profileSpeedAt(this.sim.track, this.profile, s);
  }

  drive(out: DriverCommand): DriverCommand {
    const sim = this.sim, v = sim.vehicle, track = sim.track;
    const speed = Math.max(0, v.vx);
    const look = 7 + 0.45 * speed;
    const target = track.poseAt(sim.s + look, 0);
    const dx = target.x - v.x, dy = target.y - v.y;
    const c = Math.cos(v.yaw), s = Math.sin(v.yaw);
    const lx = c * dx + s * dy, ly = -s * dx + c * dy;
    const alpha = Math.atan2(ly, lx);
    const ld = Math.hypot(lx, ly);
    const delta = Math.atan((2 * v.p.wheelbase * Math.sin(alpha)) / ld);
    // Cross-track term: with the long look-ahead needed at speed, pure pursuit alone let a steady
    // offset build up in fast sweepers (5+ m at 260 km/h once the car had 740 kW).
    out.steer = clamp(delta / v.p.steering.maxRoadWheelAngle - 0.02 * v.r - 0.01 * sim.lateral, -1, 1);
    const vt = this.targetSpeedAt(sim.s + 0.5 * speed * 0.3);
    const err = vt - speed;
    let thr = err > 0 ? clamp(0.3 + err * 0.4, 0, 1) : 0;
    // Driver "feel": lift when the rear wheels spin up, and squeeze the throttle progressively
    // (a human cannot go 0 -> 100 % instantly and would back off on wheelspin). Independent of TC.
    const rearSlip = Math.max(v.wheels[2].slipRatio, v.wheels[3].slipRatio);
    if (rearSlip > 0.1) thr = Math.min(thr, this.throttle * 0.6);
    const dt = sim.dt;
    this.throttle = thr > this.throttle ? Math.min(thr, this.throttle + 2.5 * dt) : thr;
    out.throttle = this.throttle;
    out.brake = err < -1 ? clamp(-err * 0.12, 0, 1) : 0;
    out.shiftUp = false; out.shiftDown = false;
    return out;
  }
}

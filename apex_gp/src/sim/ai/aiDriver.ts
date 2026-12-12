import type { DriverCommand } from '../commands';
import { specCornerFactor } from '../vehicle/carSpec';
import { estimateGrip, lateralCapability, type GripEstimate } from '../gripEstimate';
import { clamp, wrapAngle } from '../math/scalar';
import { hashNoise } from '../math/rng';
import type { Simulation } from '../world';
import type { AiLine } from './aiLine';

/**
 * AI driver. It produces an ordinary DriverCommand (steer/throttle/brake) for its own Simulation,
 * exactly like the player's input layer does: same car, same tyres, same physics. Nothing here
 * moves the car directly.
 *
 * Layers (TECHNICAL_ARCHITECTURE.md "AI architecture", docs/AI.md):
 *  1. racing line + target-speed profile (AiLine, shared);
 *  2. planner: target speed a short reaction time ahead, slower when forced off the line;
 *  3. controller: pure pursuit + cross-track/yaw terms for steering, proportional pedals with a
 *     progressive throttle squeeze;
 *  4. racecraft: follow, choose a passing side, leave a car's width to a car alongside;
 *  5. situations: grid hold, launch reaction, recovery after a spin or off (rejoin is the race's job).
 * Difficulty changes pace (fraction of grip used), braking, consistency and reaction only.
 */
export interface AiSkill {
  /** Fraction of estimated grip used for cornering speed (pace). ~0.88 .. 1.0 */
  pace: number;
  /** Fraction of estimated grip used for braking. */
  braking: number;
  /** 0..1: 1 = identical every lap; lower adds per-corner speed variation (mistakes). */
  consistency: number;
  /** 0..1: willingness to go for a gap. */
  aggression: number;
  /** Launch reaction time at lights out (s). */
  reaction: number;
}

/** What the race tells a driver about another car (along-track frame). */
export interface Neighbour {
  /** Other car's progress minus mine (m); + = ahead. */
  ds: number;
  /** Other car's lateral offset from the centreline (m, + = left). */
  lateral: number;
  /** Other car's speed (m/s). */
  speed: number;
  /** Other car's longitudinal acceleration (m/s^2, negative when braking). */
  accel: number;
}

/** Lateral distance between car centres below which two cars overlap side by side (body 2.0 m + margin). */
const SIDE_CLEAR = 2.5;

export class AiDriver {
  readonly sim: Simulation;
  readonly line: AiLine;
  readonly skill: AiSkill;
  private readonly seed: number;
  private readonly prof: Float32Array;
  private readonly grip: GripEstimate;
  /** Smoothed deviation from the racing line chosen by racecraft (m). */
  private dev = 0;
  private throttle = 0;
  /** Lateral offset from the racing line chosen by the lane planner (m). */
  private laneDev = 0;
  private planClock = 0;
  /** Time since lights out (s); negative while held. */
  private launchClock = -1;
  /** Formation lap: never go faster than this (m/s), and steer to this offset from the centreline if set. */
  speedLimit = Infinity;
  holdLateral: number | null = null;
  /** For debugging/telemetry: the last planned target speed and mode. */
  targetSpeed = 0;
  mode: 'grid' | 'race' | 'follow' | 'pass' | 'recover' = 'grid';
  lap = 0;

  constructor(sim: Simulation, line: AiLine, skill: AiSkill, seed: number) {
    this.sim = sim;
    this.line = line;
    this.skill = skill;
    this.seed = seed;
    this.prof = line.profile(skill.pace, skill.braking);
    this.grip = estimateGrip(sim.vehicle.p);
  }

  /** Called when the start lights go out. */
  lightsOut(): void { this.launchClock = 0; }
  /** Called after the car is placed somewhere new (grid, rejoin). */
  /** Set when the planner is braking hard from high speed: the start of a heavy braking zone. */
  private hardBraking = false;
  /** Brakes have failed (an incident staged by the race director). */
  faulted = false;
  /** The engine has failed: no power, the car coasts to the nearest verge and stops there. */
  engineDead = false;
  /** Pace multiplier while limping on a punctured tyre (1 = normal). */
  limp = 1;
  brakingZoneAhead(): boolean { return this.hardBraking; }
  failBrakes(): void { this.faulted = true; }
  failEngine(): void { this.faulted = true; this.engineDead = true; }
  /** A puncture: the car limps round at a fraction of its pace until it has new tyres. */
  puncture(): void { this.limp = 0.35; }
  repairPuncture(): void { this.limp = 1; }
  /** The brakes work again (a staged failure that did not end in a crash is called off). */
  repairBrakes(): void { this.faulted = false; }
  resetState(): void { this.dev = 0; this.throttle = 0; this.laneDev = 0; this.planClock = 0; }

  /**
   * Racecraft lane planner. Candidate offsets from the racing line every 0.5 m across the track are
   * scored: distance from the ideal line (costly in corners), lateral effort, and traffic. A lane is
   * forbidden if a car alongside occupies it or sits between me and it (leave a car's width); a lane
   * holding a slower car ahead costs more the closer and slower that car is (so the driver picks a
   * side to pass on, preferring the one that keeps it nearest the line, i.e. usually the inside).
   * Hysteresis keeps a chosen lane unless another is clearly better.
   */
  private chooseLane(nbs: readonly Neighbour[], count: number, s: number, lineHere: number, myLat: number, vLine: number, cornerness: number, halfW: number): number {
    const len = this.sim.vehicle.p.bodyLength;
    const lo = -halfW + 1.1 - lineHere, hi = halfW - 1.1 - lineHere;
    const myDev = myLat - lineHere;
    const clear = SIDE_CLEAR + 0.8 * cornerness;
    // Passing happens on straights and in braking zones; mid-corner a driver mostly follows.
    const trafficWeight = 3 * (0.6 + 0.4 * this.skill.aggression) * (1 - 0.7 * cornerness);
    const cost = (dev: number): number => {
      const lane = lineHere + dev;
      let c = (0.04 + 0.12 * cornerness) * Math.abs(dev) + 0.05 * Math.abs(dev - myDev);
      for (let k = 0; k < count; k++) {
        const nb = nbs[k];
        if (nb.ds < -len - 1 || nb.ds > 80) continue;
        if (nb.ds <= len + 1) {
          // Alongside: cannot take or cross its lane.
          if (Math.abs(lane - nb.lateral) < clear + 0.3) c += 50;
          else if ((nb.lateral - myLat) * (nb.lateral - lane) < 0) c += 50;
        } else {
          const nbDev = nb.lateral - this.line.offsetAt(s + nb.ds);
          if (Math.abs(dev - nbDev) < clear) {
            const faster = vLine - nb.speed;
            c += clamp(faster / 4 + 0.4, 0.2, 2.5) * (1 - nb.ds / 80) * trafficWeight;
          }
        }
      }
      return c;
    };
    let best = clamp(this.laneDev, lo, hi);
    let bestCost = cost(best) - 0.25;
    for (let d = lo; d <= hi + 1e-6; d += 0.5) {
      const c = cost(d);
      if (c < bestCost) { bestCost = c; best = d; }
    }
    // Prefer exactly the line when it is (nearly) as good.
    if (cost(clamp(0, lo, hi)) <= bestCost + 0.05) best = clamp(0, lo, hi);
    return best;
  }

  /** Per-corner pace variation from consistency: deterministic noise per ~150 m section and lap. */
  private variation(s: number): number {
    const k = 1 - this.skill.consistency;
    if (k <= 0) return 1;
    const sec = Math.floor(s / 150);
    return 1 - k * 0.05 * (0.5 + 0.5 * hashNoise(this.seed * 7919 + sec * 31 + this.lap * 104729));
  }

  drive(out: DriverCommand, neighbours: readonly Neighbour[], hold: boolean, count = neighbours.length, dt = this.sim.dt): DriverCommand {
    const sim = this.sim, v = sim.vehicle, track = sim.track, line = this.line;

    out.shiftUp = false; out.shiftDown = false;
    if (hold) {
      this.mode = 'grid';
      // 0.25: below the auto gearbox's reverse-select threshold (see GRID_HOLD_BRAKE in race.ts).
      out.steer = 0; out.throttle = 0; out.brake = 0.25;
      return out;
    }
    if (this.launchClock >= 0) this.launchClock += dt;
    const launching = this.launchClock >= 0 && this.launchClock < this.skill.reaction;

    const speed = Math.max(0, v.vx);
    const s = sim.s;
    const halfW = track.def.width / 2;
    const pose = track.poseAt(s, 0);
    const headingErr = wrapAngle(v.yaw - pose.heading);
    const recovering = Math.abs(headingErr) > 0.9 || Math.abs(sim.lateral) > halfW + 1.5;

    // ---------------------------------------------------------------- planner
    const react = 0.12 + 0.05 * (1 - this.skill.consistency);
    const vLine = line.sample(this.prof, s + speed * react);
    let vt = vLine * this.variation(s);
    const lineHere = line.offsetAt(s);

    // ---------------------------------------------------------------- racecraft
    const len = v.p.bodyLength;
    const myLat = sim.lateral;
    const cornerness = clamp((75 - vLine) / 45, 0, 1);
    // Lane choice at 50 Hz: score lateral offsets from the racing line against every nearby car.
    if (--this.planClock <= 0) {
      this.planClock = Math.max(1, Math.round(0.02 / dt));
      this.laneDev = this.chooseLane(neighbours, count, s, lineHere, myLat, vLine, cornerness, halfW);
    }
    // Speed: never close on a car in my lane (now, or the lane I am moving to).
    let speedCap = Infinity;
    let traffic = false;
    // Cars are at an angle to each other in slow corners, so they need more room side by side there.
    const clear = SIDE_CLEAR + 0.8 * cornerness;
    for (let k = 0; k < count; k++) {
      const nb = neighbours[k];
      if (nb.ds <= 0.5 || nb.ds > 80) continue;
      traffic = true;
      const nbDev = nb.lateral - line.offsetAt(s + nb.ds);
      const overlapNow = Math.abs(nb.lateral - myLat) < clear - 0.1;
      const overlapPlan = Math.abs(nbDev - this.dev) < clear - 0.1 && Math.abs(nbDev - this.laneDev) < clear - 0.1;
      if (!overlapNow && !overlapPlan) continue;
      if (nb.ds < len + 0.5) speedCap = Math.min(speedCap, nb.speed - 1); // overlapping wheels: yield
      // Anticipate the car ahead braking (its deceleration over ~0.35 s of reaction).
      else speedCap = Math.min(speedCap, nb.speed + Math.min(0, nb.accel) * 0.35 + 1.2 * (nb.ds - (len + 1 + 0.1 * speed)));
    }
    // Slew the deviation so line changes look like a driver's, not a teleport (~4 m/s laterally).
    const maxRate = 4 * dt;
    this.dev += clamp(this.laneDev - this.dev, -maxRate, maxRate);
    // Off the ideal line a corner is tighter: give up some speed in proportion (only where it is slow).
    vt *= 1 - Math.min(0.2, 0.025 * Math.abs(this.dev) * cornerness);
    const following = speedCap < vt;
    vt = Math.min(vt, speedCap);
    this.mode = recovering ? 'recover' : following ? 'follow' : traffic && Math.abs(this.laneDev) > 1 ? 'pass' : 'race';

    // ---------------------------------------------------------------- steering
    const look = recovering ? 6 + 0.2 * speed : 6 + 0.32 * speed;
    const tgtLat = recovering ? clamp(sim.lateral * 0.3, -halfW + 2, halfW - 2)
      : this.engineDead ? Math.sign(sim.lateral || 1) * (halfW - 1.4) : this.holdLateral ?? line.offsetAt(s + look) + this.dev;
    const target = track.poseAt(s + look, clamp(tgtLat, -halfW + 0.8, halfW - 0.8));
    const dx = target.x - v.x, dy = target.y - v.y;
    const c = Math.cos(v.yaw), sn = Math.sin(v.yaw);
    const lx = c * dx + sn * dy, ly = -sn * dx + c * dy;
    const alpha = Math.atan2(ly, lx);
    const ld = Math.max(1, Math.hypot(lx, ly));
    const delta = Math.atan((2 * v.p.wheelbase * Math.sin(alpha)) / ld);
    const crossErr = sim.lateral - (this.holdLateral ?? lineHere + this.dev);
    let steerDemand = delta - 0.02 * v.r * v.p.steering.maxRoadWheelAngle - (recovering ? 0 : 0.004 * crossErr);
    // A driver does not steer past the front tyres' peak: limit road-wheel angle to what the car can
    // use at this speed (path curvature at the grip limit) plus the tyres' peak slip angle.
    const L = v.p.wheelbase, peak = this.grip.peakSlip ?? 0.1;
    const lim = Math.atan((L * lateralCapability(this.grip, speed)) / Math.max(25, speed * speed)) + 1.15 * peak;
    const saturated = Math.abs(steerDemand) > lim;
    if (saturated) steerDemand = Math.sign(steerDemand) * lim;
    // Oversteer: the rear steps out to the outside of the turn. Catch it like a driver: steer
    // towards the direction of travel and come off the throttle.
    const over = speed > 8 ? -v.sideslip * Math.sign(v.r) : 0;
    const overDeg = (over * 180) / Math.PI;
    if (overDeg > 1.5) steerDemand += v.sideslip * clamp((overDeg - 1.5) / 3, 0, 1) * 0.9;
    out.steer = clamp(steerDemand / v.p.steering.maxRoadWheelAngle, -1, 1);
    // Wide of the planned line in a corner, or at the steering limit: slow down to tighten the line.
    vt *= 1 - Math.min(0.25, 0.03 * Math.max(0, Math.abs(crossErr) - 1) * cornerness);
    if (saturated && speed > 12) vt = Math.min(vt, speed - 0.6);

    // ---------------------------------------------------------------- pedals
    if (recovering) vt = Math.min(vt, 14);
    vt *= Math.sqrt(Math.min(1, v.slickGrip)) * this.limp * specCornerFactor(v.carSpec);
    vt = Math.min(vt, this.speedLimit);
    this.targetSpeed = vt;
    // Held at (or all but at) a standstill: a light brake, below the gearbox's reverse threshold.
    if (this.speedLimit < 0.5 && speed < 1) { out.throttle = 0; out.brake = 0.25; this.throttle = 0; return out; }
    if (launching) { out.throttle = 0; out.brake = 0; this.throttle = 0; return out; }
    const err = vt - speed;
    let thr = err > 0 ? clamp(0.35 + err * 0.5, 0, 1) : 0;
    // Lift on rear wheelspin (driver feel; the car's TC is also on, as for any player on Medium).
    const rearSlip = Math.max(v.wheels[2].slipRatio, v.wheels[3].slipRatio);
    if (rearSlip > 0.12) thr = Math.min(thr, this.throttle * 0.7);
    if (overDeg > 2.5) thr = Math.min(thr, clamp(1 - (overDeg - 2.5) / 3, 0, 1) * this.throttle);
    // Progressive squeeze: no driver goes 0 -> 100 % instantly, least of all in a corner.
    const rate = Math.abs(out.steer) > 0.35 ? 2.5 : 5;
    this.throttle = thr > this.throttle ? Math.min(thr, this.throttle + rate * dt) : thr;
    out.throttle = this.throttle;
    out.brake = err < -0.4 ? clamp(-err * (following ? 0.5 : 0.28), 0, 1) : 0;
    this.hardBraking = out.brake > 0.6 && speed > 50;
    // A brake failure: no brakes, and the driver can only go straight on while the car is fast.
    if (this.engineDead) { out.throttle = 0; out.brake = Math.abs(sim.lateral) > halfW - 2 ? 0.2 : 0; }
    else if (this.faulted) { out.brake = 0; out.throttle = 0; if (speed > 20) out.steer = 0; }
    return out;
  }
}

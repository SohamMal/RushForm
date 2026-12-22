export type Slick = 'soft' | 'medium' | 'hard';
export type Compound = Slick | 'intermediate' | 'wet';
export const SLICKS: readonly Slick[] = ['soft', 'medium', 'hard'];
/** Grip of a new set. */
export const SLICK_GRIP: Record<Slick, number> = { soft: 1.07, medium: 1.035, hard: 1 };

/** Races longer than this many laps require a tyre change. */
export const STOP_REQUIRED_OVER = 10;
export const stopRequired = (laps: number): boolean => laps > STOP_REQUIRED_OVER;

/**
 * Laps a set lasts, as a multiple of the race. A soft is gone by half distance. A hard reaches the flag: with room to
 * spare in a long race, and only just in a short one, where stopping is optional.
 */
export const tyreLife = (c: Slick, laps: number): number =>
  laps * (c === 'soft' ? 0.49 : c === 'medium' ? (stopRequired(laps) ? 0.68 : 0.95) : stopRequired(laps) ? 0.88 : 1.25);

/** Wear beyond which grip falls away sharply, and how much is lost by the time the set is finished. */
export const CLIFF_WEAR = 0.75;
const CLIFF_LOSS = 0.18;
/** Grip lost to wear: gently with its square, then off a cliff. */
export function wearLoss(wear: number): number {
  const w = Math.min(1, wear);
  return 0.19 * w * w + CLIFF_LOSS * Math.max(0, (w - CLIFF_WEAR) / (1 - CLIFF_WEAR));
}

/** When a stop is required, finishing without a tyre change adds this to the race time (s). */
export const NO_STOP_PENALTY = 30;
export const NO_STOP_REASON = 'No pit stop';
export const alternate = (slick: Compound): Slick => slick === 'soft' ? 'hard' : 'soft';
import type { Simulation } from '../world';
import type { DriverCommand } from '../commands';
import type { PitLane } from '../track/pitLane';
import { clamp } from '../math/scalar';

/** Seconds the car stands still in its box while the crew works. */
export const SERVICE_TIME = 2.8;
/** Seconds a stop-go penalty stands still in the box (no tyres are changed). */
export const STOPGO_SECONDS = 10;
/** The longest a car is held for traffic in the fast lane before it is sent anyway (s). */
export const MAX_HOLD = 25;
/** Brake pedal that holds a stopped car in its box without engaging reverse. */
export const HOLD_BRAKE = 0.28;
/** Where AI cars start steering for the pit entry, metres before the entry road. */
export const PIT_APPROACH = 470;

const smooth = (n: number) => { const t = clamp(n, 0, 1); return t * t * (3 - 2 * t); };

/** What the race tells a car about the cars around it in the pit lane (computed by Race, not by the car). */
export interface PitContext {
  /** Free distance (m) to the car in front in the same lane, or Infinity. */
  gapAhead: number;
  /** Speed (m/s) of that car. */
  aheadSpeed: number;
  /** Nobody is coming down the fast lane towards this car's box. */
  releaseClear: boolean;
  /** No car on the track is about to pass the pit exit. */
  exitClear: boolean;
  /** What the car's own driver would do here (m/s): the racing line's corner speed. Limits the approach, which can start inside a corner. */
  lineSpeed: number;
}
export const NO_TRAFFIC: PitContext = { gapAhead: Infinity, aheadSpeed: 0, releaseClear: true, exitClear: true, lineSpeed: Infinity };

export type PitPhase = 'On track' | 'Pit entry' | 'Changing tyres' | 'Serving penalty' | 'Hold for traffic' | 'Pit exit';
/** What this visit to the pit lane is for: tyres, or a penalty that has to be served. */
export type PitService = 'tyres' | 'drivethrough' | 'stopgo';

/**
 * Tyres and pit stops of one car. The tyre state (compound, wear, grip) is here too. A stop is a state
 * machine on top of the track's PitLane geometry: the car drives the lane on the normal vehicle
 * physics, stops in its team box, is held while the crew works, and is released when the fast lane
 * is clear. Nothing is teleported and cars in the lane are solid.
 */
export class Stint {
  wear = 0;
  stops = 0;
  active = false;
  phase: PitPhase = 'On track';
  next: Compound;
  water = 0;
  /** Team box (index into the pit lane's boxes). Set by the race from the driver's team. */
  box = 0;
  /** Seconds this car has been held in its box waiting for the lane to clear. */
  holdTime = 0;
  /** AI: the car is following the pit path (set by the race when it decides to box). */
  guiding = false;
  /** What the next entry into the lane is for. Set by the race while the car is on the track; frozen at entry. */
  service: PitService = 'tyres';
  private mode: PitService = 'tyres';
  /** Seconds since the car was released from its box (0 when not released). */
  sinceRelease = 0;
  /** Set when a drive-through or stop-go was just served; the race reads and clears it. */
  servedNow: 'drivethrough' | 'stopgo' | null = null;
  /** AI: where the car was (right of centreline) and where d started when it began the approach. */
  private approachRight = 0;
  private approachStart = 0;
  private serviceClock = 0;

  setForecast(water: number, lap: number, recommendation: Compound, autoPlan: boolean) {
    this.water = water;
    if (autoPlan && !this.active && recommendation !== this.compound && lap < this.laps) {
      this.next = recommendation; this.boxLap = lap;
    }
  }
  constructor(public compound: Compound, public boxLap: number, readonly laps: number) {
    this.next = alternate(compound);
  }
  drive(sim: Simulation, distance: number) {
    this.wear = Math.min(1, this.wear + Math.abs(distance) / sim.track.length /
      tyreLife(this.compound === 'soft' || this.compound === 'medium' ? this.compound : 'hard', this.laps));
    const fresh = this.compound === 'intermediate' ? 0.96 - 0.19 * this.water :
      this.compound === 'wet' ? 0.83 - 0.025 * this.water :
      SLICK_GRIP[this.compound] - 0.55 * this.water;
    sim.vehicle.slickGrip = fresh - wearLoss(this.wear);
    for (const wheel of sim.vehicle.wheels) wheel.wear = this.wear;
  }
  get serviceFraction() { return this.phase === 'Changing tyres' ? Math.min(1, this.serviceClock / SERVICE_TIME) : 0; }

  /** The penalty being served on this visit to the pit lane; secondsLeft is set while standing for a stop-go. */
  get servingPenalty(): { kind: 'drivethrough' | 'stopgo'; secondsLeft: number | null } | null {
    if (!this.active || this.mode === 'tyres') return null;
    if (this.mode === 'stopgo' && (this.phase === 'Hold for traffic' || this.phase === 'Pit exit')) return null;
    return { kind: this.mode, secondsLeft: this.phase === 'Serving penalty' ? Math.max(0, STOPGO_SECONDS - this.serviceClock) : null };
  }

  /** Is the car stopped in its box, square enough for the crew to work? */
  private inBox(sim: Simulation, pit: PitLane): boolean {
    const d = pit.rel(sim.s), right = -sim.lateral, v = sim.vehicle;
    if (sim.vehicle.speed > 0.5) return false;
    const heading = sim.track.poseAt(sim.s, 0).heading;
    const yaw = Math.atan2(Math.sin(v.yaw - heading), Math.cos(v.yaw - heading));
    return Math.abs(d - pit.boxS(this.box)) <= 2.2 && Math.abs(right - pit.workRight) <= 1.7 && Math.abs(yaw) < 0.25;
  }

  /** Speed (m/s) the car may have at distance d on a pit road: the limit, and braking down to it before the line. */
  static roadCap(pit: PitLane, d: number, grip = 1): number {
    const over = pit.limiterS0 - d;
    return over > 0 ? Math.sqrt(pit.speed * pit.speed + 2 * 30 * grip * over) : pit.speed;
  }

  /**
   * One physics step. Applies the pit limiter and the box hold to `cmd`, steps the simulation, then
   * advances the stop. Players and AI cars both come through here.
   */
  step(sim: Simulation, cmd: DriverCommand, ctx: PitContext = NO_TRAFFIC, steps = 1) {
    const pit = sim.track.pit;
    const before = sim.s;
    if (this.phase === 'Changing tyres' || this.phase === 'Serving penalty' || this.phase === 'Hold for traffic') {
      // Below the automatic gearbox's 0.3 'brake at rest selects reverse' threshold (see GRID_HOLD_BRAKE).
      cmd.throttle = 0; cmd.brake = HOLD_BRAKE; cmd.shiftDown = false; cmd.shiftUp = false;
    }
    if (pit && this.active) {
      // Automatic pit limiter: never above the lane speed once on the pit road.
      const cap = Stint.roadCap(pit, pit.rel(sim.s));
      const speed = sim.vehicle.speed;
      if (speed > cap) { cmd.throttle = 0; cmd.brake = Math.max(cmd.brake, clamp((speed - cap) * 0.25, 0.1, 1)); }
    }
    sim.step(cmd, steps);
    this.drive(sim, sim.track.deltaS(before, sim.s));
    if (!pit) return;

    const d = pit.rel(sim.s), right = -sim.lateral;
    if (!this.active) {
      if (pit.area(d, right) !== 'none') { this.active = true; this.phase = 'Pit entry'; this.serviceClock = 0; this.holdTime = 0; this.mode = this.service; }
      return;
    }
    if (this.phase === 'Pit entry' && this.mode !== 'drivethrough' && pit.area(d, right) === 'lane' && this.inBox(sim, pit)) {
      this.phase = this.mode === 'stopgo' ? 'Serving penalty' : 'Changing tyres'; this.serviceClock = 0;
    }
    if (this.phase === 'Serving penalty') {
      this.serviceClock += sim.dt;
      if (this.serviceClock >= STOPGO_SECONDS) {
        this.servedNow = 'stopgo';
        this.holdTime = 0;
        this.phase = ctx.releaseClear ? 'Pit exit' : 'Hold for traffic';
      }
    }
    if (this.phase === 'Changing tyres') {
      this.serviceClock += sim.dt;
      if (this.serviceClock >= SERVICE_TIME) {
        this.compound = this.next; this.next = alternate(this.compound);
        this.wear = 0; this.stops++; this.boxLap = Infinity;
        this.drive(sim, 0);
        this.holdTime = 0;
        this.phase = ctx.releaseClear ? 'Pit exit' : 'Hold for traffic';
      }
    } else if (this.phase === 'Hold for traffic') {
      this.holdTime += sim.dt;
      if (ctx.releaseClear || this.holdTime > MAX_HOLD) this.phase = 'Pit exit';
    }
    this.sinceRelease = this.phase === 'Pit exit' ? this.sinceRelease + sim.dt : 0;
    // Crossed the exit line, or the driver turned back onto the track before the wall.
    if (d > pit.limiterS1 || (d < pit.wallS0 && pit.area(d, right) === 'none' && right < pit.halfWidth)) {
      if (d > pit.limiterS1 && this.mode === 'drivethrough') this.servedNow = 'drivethrough';
      this.active = false; this.phase = 'On track'; this.sinceRelease = 0;
    }
  }

  /** AI: steer, throttle and brake along the pit path, with the same controls a player has. */
  /**
   * The car starts steering for the pit entry from where it is now: the path to the entry road is
   * measured from this position and this lateral offset. (An AI car may begin up to a window of
   * metres after the nominal approach start, so the anchor must be taken here and not at that line.)
   */
  beginApproach(sim: Simulation) {
    const pit = sim.track.pit;
    if (!pit) return;
    this.approachRight = -sim.lateral;
    this.approachStart = pit.rel(sim.s);
    this.guiding = true;
  }

  guide(sim: Simulation, cmd: DriverCommand, ctx: PitContext = NO_TRAFFIC) {
    const pit = sim.track.pit;
    if (!pit) { this.guiding = false; return; }
    const v = sim.vehicle, d = pit.rel(sim.s);
    if (d > pit.limiterS1 + 8 && !this.active) { this.guiding = false; return; }
    const look = 4 + 0.32 * v.speed, dl = d + look;
    const boxD = pit.boxS(this.box), fast = pit.fastRight, work = pit.workRight;
    const mode = this.active ? this.mode : this.service;

    // Where to steer (distance right of the centreline).
    let target: number;
    if (dl < pit.def.entryS) {
      target = this.approachRight + (pit.edgeRight - this.approachRight) *
        smooth((dl - this.approachStart) / Math.max(1, pit.def.entryS - this.approachStart));
    } else {
      target = pit.pathRight(dl);
      if (pit.hasWall(dl)) {
        if (mode === 'drivethrough') target = fast; // straight through in the fast lane
        else if (this.phase === 'Pit entry' || this.phase === 'Changing tyres' || this.phase === 'Serving penalty' || this.phase === 'Hold for traffic')
          target += (work - fast) * smooth((dl - (boxD - 30)) / 24);
        else if (this.phase === 'Pit exit') target = fast + (work - fast) * (1 - smooth((dl - boxD) / 24));
      }
    }
    const goal = sim.track.poseAt(sim.s + look, -target);
    const dx = goal.x - v.x, dy = goal.y - v.y;
    const cross = -Math.sin(v.yaw) * dx + Math.cos(v.yaw) * dy;
    cmd.steer = clamp(Math.atan2(2 * v.p.wheelbase * cross, dx * dx + dy * dy) / v.p.steering.maxRoadWheelAngle, -1, 1);

    // How fast to go.
    const stopFor = (remaining: number) => Math.sqrt(2 * 5 * Math.max(0, remaining));
    // Worn tyres brake less well, so the approach has to start slowing earlier.
    let speed = Stint.roadCap(pit, d, Math.min(1, v.slickGrip) ** 1.5);
    // Until the car is in the lane it goes no faster than its driver would here: the approach can begin
    // inside a corner, and at full throttle the car runs off the outside of it.
    if (!this.active) speed = Math.min(speed, ctx.lineSpeed);
    if (this.phase === 'Pit entry' || !this.active) {
      if (this.active && mode !== 'drivethrough') {
        const remaining = boxD - d;
        speed = Math.min(speed, stopFor(remaining - 0.2) + (remaining > 1.5 ? 1 : 0));
      } else if (this.active && d > pit.limiterS1 - 2) speed = 70;
    } else if (this.phase === 'Changing tyres' || this.phase === 'Serving penalty' || this.phase === 'Hold for traffic') speed = 0;
    else if (this.phase === 'Pit exit') {
      speed = pit.speed;
      if (!ctx.exitClear) speed = Math.min(speed, stopFor(pit.limiterS1 - d - 1));
      else if (d > pit.limiterS1 - 2) speed = 70;
    }
    // Keep a braking distance to the car in front (it may be moving: then only the speed difference matters).
    speed = Math.min(speed, ctx.aheadSpeed + stopFor(ctx.gapAhead - 6));
    // Side by side or overlapping (a merge or a pull-out into a moving car): drop back rather than keep pace.
    if (ctx.gapAhead < 1) speed = Math.min(speed, Math.max(0, ctx.aheadSpeed - 4));
    cmd.throttle = clamp((speed - v.speed) * 0.25, 0, 1);
    cmd.brake = speed < 0.3 ? (v.speed > 0.6 ? 1 : HOLD_BRAKE) : clamp((v.speed - speed) * 0.2, 0, 1);
    if (cmd.brake > 0) cmd.throttle = 0;
  }
}

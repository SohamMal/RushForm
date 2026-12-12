import type { Race, RaceCar } from './race';
import { STOPGO_SECONDS } from './stint';

/**
 * The stewards: every rule that can cost a driver time lives here, behind one switch.
 *
 *  off       no penalties and no steward messages (flags and safety cars still happen)
 *  standard  pit lane speeding, unsafe release, passing under yellow / VSC / safety car, closed pit lane
 *  strict    standard plus track limits (warnings, then time) and blame for collisions
 *
 * Penalties are typed. A time penalty is added to the finishing time. A drive-through or stop-go has to
 * be served in the pit lane within SERVE_LAPS laps (Stint does the serving); if it is not, it becomes
 * a time penalty. Collisions and unsafe releases are investigated for a few seconds first.
 */
/** Closing speed (m/s) below which contact between two computer cars is not looked at. */
const LIGHT_TOUCH = 8;
export type PenaltyMode = 'off' | 'standard' | 'strict';
export const PENALTY_MODES: readonly PenaltyMode[] = ['off', 'standard', 'strict'];
export const PENALTY_MODE_LABEL: Record<PenaltyMode, string> = { off: 'No penalties', standard: 'Standard', strict: 'Strict' };
export const PENALTY_MODE_NOTE: Record<PenaltyMode, string> = {
  off: 'Race freely. Flags and safety cars still happen.',
  standard: 'Pit lane speeding, unsafe release, passing under caution.',
  strict: 'Standard plus track limits and blame for collisions.',
};

export type PenaltyKind = 'time' | 'drivethrough' | 'stopgo';

export interface Penalty {
  id: number;
  car: number;
  reason: string;
  kind: PenaltyKind;
  /** Time penalty: seconds added. Stop-go: seconds stood still. Drive-through: unused. */
  seconds: number;
  issuedAt: number;
  issuedLap: number;
  served: boolean;
  /** A service penalty that was not served in time and was turned into time. */
  converted: boolean;
}

/** Laps a driver has to serve a drive-through or stop-go. */
export const SERVE_LAPS = 3;
/** Time added when a drive-through / stop-go is not served. */
const CONVERT_SECONDS: Record<'drivethrough' | 'stopgo', number> = { drivethrough: 20, stopgo: 30 };
/** How long an incident is investigated before the decision (s). */
const INVESTIGATION = 6;
/** Closing speed (m/s) below which a touch is not looked at. */
const COLLISION_MIN = 4;
/** Track limits: warnings before a penalty, and the time it costs. */
const LIMITS_WARNINGS = 2, LIMITS_SECONDS = 5;
/** All four wheels off the track for this long (s) counts as leaving it. */
const LIMITS_TIME = 0.12;

interface Decision { at: number; car: RaceCar; reason: string; kind: PenaltyKind; seconds: number }

export class Stewards {
  readonly penalties: Penalty[] = [];
  private nextId = 1;
  private readonly decisions: Decision[] = [];
  private readonly offTime = new Map<number, number>();
  private readonly counted = new Set<number>();
  private readonly exceedances = new Map<number, number>();
  private readonly lastLateral = new Map<number, number>();
  private readonly lateralSpeed = new Map<number, number>();
  private readonly pairCooldown = new Map<number, number>();

  constructor(private readonly race: Race, readonly mode: PenaltyMode) {}

  get active(): boolean { return this.mode !== 'off'; }
  get strict(): boolean { return this.mode === 'strict'; }

  /** Seconds that this car's time penalties (and converted service penalties) add to its time. */
  secondsFor(c: RaceCar): number { return c.timePenalty; }

  /** The service penalty this car still owes, if any. */
  pending(c: RaceCar): Penalty | null {
    for (const p of this.penalties) if (p.car === c.index && p.kind !== 'time' && !p.served && !p.converted) return p;
    return null;
  }

  /** Penalties issued to a car, oldest first. */
  forCar(c: RaceCar): Penalty[] { return this.penalties.filter((p) => p.car === c.index); }

  /** Issue a penalty now. Does nothing when the mode is off. */
  issue(c: RaceCar, reason: string, kind: PenaltyKind = 'time', seconds = 5): Penalty | null {
    if (!this.active || c.finished && kind !== 'time') return null;
    const r = this.race;
    if (kind === 'stopgo') seconds = STOPGO_SECONDS;
    const p: Penalty = { id: this.nextId++, car: c.index, reason, kind, seconds, issuedAt: r.raceTime, issuedLap: c.lapsDone, served: false, converted: false };
    this.penalties.push(p);
    c.penalties.push(reason);
    if (kind === 'time') c.timePenalty += seconds;
    r.control.notices.push({ time: r.raceTime, text: c.driver.code + ' · ' + this.describe(p) + ' · ' + reason });
    r.onEvent?.({ type: 'penalty', car: c, reason, kind, seconds });
    return p;
  }

  /** Note an incident now and decide on it after the investigation. */
  investigate(c: RaceCar, reason: string, kind: PenaltyKind, seconds: number): void {
    if (!this.active) return;
    const r = this.race;
    for (const d of this.decisions) if (d.car === c && d.reason === reason) return;
    r.control.notices.push({ time: r.raceTime, text: c.driver.code + ' · ' + reason + ' · under investigation' });
    r.onEvent?.({ type: 'investigation', car: c, reason });
    this.decisions.push({ at: r.time + INVESTIGATION, car: c, reason, kind, seconds });
  }

  describe(p: Pick<Penalty, 'kind' | 'seconds'>): string {
    return p.kind === 'time' ? '+' + p.seconds + 's' : p.kind === 'drivethrough' ? 'drive-through' : 'stop-go ' + p.seconds + 's';
  }

  /** The car finished serving a drive-through or stop-go in the pit lane. */
  served(c: RaceCar, kind: Exclude<PenaltyKind, 'time'>): void {
    for (const p of this.penalties) {
      if (p.car === c.index && p.kind === kind && !p.served && !p.converted) {
        p.served = true;
        this.race.control.notices.push({ time: this.race.raceTime, text: c.driver.code + ' · ' + this.describe(p) + ' served' });
        this.race.onEvent?.({ type: 'served', car: c, kind });
        return;
      }
    }
  }

  /** Called every plan step (5 sim steps). */
  update(): void {
    if (!this.active) return;
    const r = this.race, dt = 5 * r.dt;
    for (let i = this.decisions.length - 1; i >= 0; i--) {
      const d = this.decisions[i];
      if (r.time < d.at) continue;
      this.decisions.splice(i, 1);
      this.issue(d.car, d.reason, d.kind, d.seconds);
    }
    // Unserved drive-throughs and stop-gos become time.
    for (const p of this.penalties) {
      if (p.kind === 'time' || p.served || p.converted) continue;
      const c = r.cars[p.car];
      if (c.finished || c.retired || c.lapsDone >= p.issuedLap + SERVE_LAPS) {
        p.converted = true;
        const add = CONVERT_SECONDS[p.kind];
        c.timePenalty += add;
        r.control.notices.push({ time: r.raceTime, text: c.driver.code + ' · ' + this.describe(p) + ' not served · +' + add + 's' });
      }
    }
    for (const c of r.cars) {
      const prev = this.lastLateral.get(c.index);
      const lat = c.sim.lateral;
      if (prev !== undefined) this.lateralSpeed.set(c.index, (lat - prev) / dt);
      this.lastLateral.set(c.index, lat);
    }
    if (this.strict) this.trackLimits(dt);
  }

  /** Leaving the track with all four wheels: a warning, then time. */
  private trackLimits(dt: number): void {
    const r = this.race;
    for (const c of r.cars) {
      const racing = r.phase === 'racing' && r.control.flag === 'green' && !c.inPit && !c.finished && !c.retired && c.sim.vehicle.speed > 15;
      if (!racing || !c.sim.offTrack) { this.offTime.set(c.index, 0); this.counted.delete(c.index); continue; }
      const t = (this.offTime.get(c.index) ?? 0) + dt;
      this.offTime.set(c.index, t);
      if (t < LIMITS_TIME || this.counted.has(c.index)) continue;
      this.counted.add(c.index);
      const n = (this.exceedances.get(c.index) ?? 0) + 1;
      this.exceedances.set(c.index, n);
      if (n % (LIMITS_WARNINGS + 1) === 0) this.issue(c, 'Leaving the track', 'time', LIMITS_SECONDS);
      else {
        const left = LIMITS_WARNINGS - (n % (LIMITS_WARNINGS + 1)) + 1;
        r.control.notices.push({ time: r.raceTime, text: c.driver.code + ' · track limits warning · ' + left + ' left' });
        r.onEvent?.({ type: 'warning', car: c, reason: 'Track limits', left });
        r.onEvent?.({ type: 'callout', call: 'trackLimits', car: c, left });
      }
    }
  }

  /** A contact between cars i and j at this closing speed (m/s). */
  contact(i: number, j: number, speed: number): void {
    if (!this.active || speed < COLLISION_MIN) return;
    const r = this.race, a = r.cars[i], b = r.cars[j];
    if (a.finished || b.finished || r.phase !== 'racing') return;
    const key = Math.min(i, j) * 64 + Math.max(i, j);
    if ((this.pairCooldown.get(key) ?? -Infinity) > r.time) return;
    this.pairCooldown.set(key, r.time + 3);

    // A car pulled out of its box into a car that was already coming down the lane.
    for (const [x, y] of [[a, b], [b, a]] as const) {
      const s = x.stint;
      if (s && s.active && s.phase === 'Pit exit' && s.sinceRelease < 6 && (y.inPit || !!y.stint?.active)) {
        if (speed >= 10) this.investigate(x, 'Unsafe release', 'drivethrough', 0);
        else if (speed >= 6) this.investigate(x, 'Unsafe release', 'stopgo', STOPGO_SECONDS);
        else this.investigate(x, 'Unsafe release', 'time', 5);
        return;
      }
    }
    if (!this.strict || a.inPit || b.inPit || r.control.flag !== 'green' || r.raceTime < 12) return;

    // A light touch between two computer cars is racing: noted for the race report, nobody is looked at.
    if (!a.isPlayer && !b.isPlayer && speed < LIGHT_TOUCH) {
      r.control.notices.push({ time: r.raceTime, text: a.driver.code + ' / ' + b.driver.code + ' · racing incident · no further action' });
      return;
    }

    const track = a.sim.track;
    const ds = track.deltaS(a.sim.s, b.sim.s); // > 0: b is ahead of a
    let guilty: RaceCar | null = null;
    if (Math.abs(ds) > 1.5) guilty = ds > 0 ? a : b; // the car behind
    else {
      // Side by side: whoever moved towards the other.
      const toward = (x: RaceCar, y: RaceCar) => Math.sign(y.sim.lateral - x.sim.lateral) * (this.lateralSpeed.get(x.index) ?? 0);
      const ta = toward(a, b), tb = toward(b, a);
      if (Math.abs(ta - tb) > 0.4) guilty = ta > tb ? a : b;
    }
    if (!guilty) {
      r.control.notices.push({ time: r.raceTime, text: a.driver.code + ' / ' + b.driver.code + ' · racing incident · no further action' });
      r.onEvent?.({ type: 'noaction', cars: [a, b] });
      return;
    }
    if (speed >= 15) this.investigate(guilty, 'Causing a collision', 'drivethrough', 0);
    else if (speed >= 8) this.investigate(guilty, 'Causing a collision', 'time', 10);
    else this.investigate(guilty, 'Causing a collision', 'time', 5);
  }
}

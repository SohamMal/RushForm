import type { Race, RaceCar } from './race';
import { Rng } from '../math/rng';

/**
 * Race incidents. Each race gets its own drama, drawn from the seed so that nobody can predict it: none at all, one, two
 * or three events, of different kinds and at unpredictable moments (see DramaKind). Brake failures, engine failures and
 * a lap-one pile-up come out of the physics; a puncture and track debris leave something on the circuit without a car
 * stopping. The director also watches every AI car for a stop on the circuit. An incident has a location, a sector, a
 * severity, a cause and a clearing timeline (marshals arrive, a recovery vehicle works, the car is retired or put back).
 * Race control reads it to pick yellow, VSC or safety car, and does not release the field until it is cleared.
 */
export type IncidentFrequency = 'off' | 'low' | 'normal' | 'high';
export const INCIDENT_FREQUENCIES: readonly IncidentFrequency[] = ['off', 'low', 'normal', 'high'];

/** What can go wrong. 'startcrash' is a brake failure into the first corner with the pack right behind. */
export type DramaKind = 'brakes' | 'engine' | 'puncture' | 'debris' | 'startcrash';
export const DRAMA_KINDS: readonly DramaKind[] = ['brakes', 'engine', 'puncture', 'debris', 'startcrash'];
/** How likely a race holds 0, 1, 2, 3 events, per frequency setting. Most races are clean: a caution is an occasion. */
const COUNT_WEIGHTS: Record<IncidentFrequency, number[]> = { off: [1], low: [80, 18, 2], normal: [62, 29, 7, 2], high: [1.5, 4, 3, 1.5] };
/** Relative odds of each kind. */
const KIND_WEIGHTS: Record<DramaKind, number> = { brakes: 0.3, engine: 0.25, puncture: 0.2, debris: 0.2, startcrash: 0.05 };

export type IncidentCause = 'crash' | 'engine' | 'puncture' | 'debris';

export type IncidentSeverity = 'minor' | 'major';
export type IncidentPhase = 'down' | 'marshals' | 'recovery' | 'cleared';

export interface Incident {
  id: number;
  car: number;
  /** Arc length (m) and lateral offset (m, + = left) of the stopped car. */
  s: number;
  lateral: number;
  /** Timing sector (0-based) the incident is in. */
  sector: number;
  /** On the racing surface, or debris left on it: needs a safety car. */
  blocksTrack: boolean;
  debris: boolean;
  /** Impact speed lost in the crash (m/s), 0 for a plain stop. */
  impact: number;
  severity: IncidentSeverity;
  cause: IncidentCause;
  /** A car is stopped here and held until the incident is cleared (false for debris alone: the car drove on). */
  holds: boolean;
  /** Race.time (s) when it happened, when marshals arrive, when the recovery vehicle starts, when it is over. */
  startedAt: number;
  marshalsAt: number;
  recoveryAt: number;
  clearAt: number;
  cleared: boolean;
  /** The car is taken off the circuit (retired); otherwise it is put back on the edge. */
  retire: boolean;
  /** The stopped car is the player's: never held, retired or moved. */
  player: boolean;
}

/** Time (s) for marshals to reach the scene, then for the recovery vehicle to arrive and work. */
const MARSHALS_DELAY = 8, RECOVERY_DELAY = 20, MAJOR_WORK = 22, MINOR_WORK = 8;
/** A car must stand still this long (s) before it counts as stopped. */
const STOP_TIME = 2.5;
/** Impact speed loss (m/s) above which a crash leaves debris and retires the car. */
const CRASH_IMPACT = 14;

interface Scheduled {
  kind: DramaKind;
  /** Fraction of the race distance the leader must have covered (forced plans) ... */
  at: number;
  /** ... or, in a real race, seconds after the strategies start to split that it strikes (so it is never at the same moment). */
  delay: number;
  done: boolean;
}

export class IncidentDirector {
  readonly incidents: Incident[] = [];
  /** The events this race has in store (empty when none). Exposed for tests and the race report. */
  readonly schedule: Scheduled[] = [];
  private readonly rng: Rng;
  private victim: RaceCar | null = null;
  /** Race.time since which the next event could have been staged (green, past its trigger distance). */
  private eligibleSince = Infinity;
  private staged = false;
  /** The brake failure that is waiting to turn into a crash. */
  private pendingBrakes: Scheduled | null = null;
  /** Race.time when the last incident was cleared: the field gets a breather before the next one. */
  private lastClearedAt = -Infinity;
  private readonly puncture = new Set<number>();
  /** Race.time since which the strategies have been split (Infinity while they are not). */
  private splitSince = Infinity;
  /** Race.time at which the current brake failure was staged, and how many have been staged. */
  private stagedAt = 0;
  private attempts = 0;
  private nextId = 1;
  private readonly still = new Map<number, number>();
  /** Cars currently held where they stopped until their incident is cleared. */
  private readonly held = new Map<number, Incident>();

  /** Events wait for a moment when the strategies can split (see strategySplit); forced plans (tests) fire as soon as they are due. */
  private readonly gated: boolean;

  /** `plan` forces exactly these events (tests); otherwise the seed decides how many and which. */
  constructor(private readonly race: Race, readonly frequency: IncidentFrequency, seed: number, plan?: readonly DramaKind[]) {
    this.rng = new Rng((seed ^ 0x5a17c3) >>> 0);
    this.gated = !plan;
    if (frequency === 'off') return;
    const kinds = plan ? [...plan] : this.draw(race.config.laps);
    const open = kinds.filter((k) => k !== 'startcrash');
    // Spread the rest of the events over the race, each in its own slice so two never land together, and not in the opening lap.
    const first = Math.min(0.5, (race.length * 1.3) / race.totalDistance), span = 0.92 - first;
    open.forEach((kind, i) => this.schedule.push({ kind, at: first + ((i + this.rng.range(0.08, 0.92)) / open.length) * span, delay: this.rng.range(0, 90), done: false }));
    if (kinds.includes('startcrash')) this.schedule.unshift({ kind: 'startcrash', at: 0, delay: 0, done: false });
  }

  /** The kinds of event this race will have, drawn from the seed. */
  private draw(laps: number): DramaKind[] {
    const pick = (weights: readonly number[]): number => {
      let t = this.rng.next() * weights.reduce((a, b) => a + b, 0);
      for (let i = 0; i < weights.length; i++) { t -= weights[i]; if (t < 0) return i; }
      return weights.length - 1;
    };
    // A short race cannot hold much drama.
    const n = Math.min(pick(COUNT_WEIGHTS[this.frequency]), Math.max(1, Math.floor(laps / 2)));
    const kinds: DramaKind[] = [];
    for (let i = 0; i < n; i++) {
      const k = DRAMA_KINDS[pick(DRAMA_KINDS.map((d) => KIND_WEIGHTS[d]))];
      if (k === 'startcrash' && kinds.includes('startcrash')) { i--; continue; }
      kinds.push(k);
    }
    return kinds;
  }

  get active(): boolean { return this.frequency !== 'off'; }
  holds(c: RaceCar): boolean { return this.held.has(c.index); }
  get current(): Incident | null { for (const i of this.incidents) if (!i.cleared) return i; return null; }

  /** Called every plan step (5 sim steps). */
  update(): void {
    if (!this.active || this.race.phase !== 'racing') return;
    this.stage();
    this.watch();
    this.progress();
  }

  /**
   * The moment a caution changes the race: some of the field has already made its stop (they lose their gap under the
   * safety car) while others are about to (they stop cheaply). Before that nothing is at stake, after it the race has settled.
   */
  private strategySplit(): boolean {
    const r = this.race;
    let n = 0, stopped = 0, waiting = 0;
    for (const c of r.cars) {
      if (!c.stint || c.finished || c.retired) continue;
      n++;
      if (c.stint.stops > 0) stopped++;
      else if (Number.isFinite(c.stint.boxLap) && r.lapOf(c) >= c.stint.boxLap - 2) waiting++;
    }
    return n > 0 && stopped / n >= 0.2 && waiting / n >= 0.3;
  }

  /**
   * When the leader reaches an event's distance (under green, with the field settled), make it happen: fail the brakes,
   * kill the engine or puncture a tyre of an AI car that can do so without taking the pack with it, or drop debris.
   */
  private stage(): void {
    const r = this.race;
    this.callOffFailedStaging();
    const ev = this.schedule.find((e) => !e.done);
    const waiting = this.pendingBrakes !== null;
    if (!ev || waiting) return;
    const start = ev.kind === 'startcrash';
    const split = this.strategySplit();
    this.splitSince = split ? Math.min(this.splitSince, r.time) : Infinity;
    const due = start ? r.raceTime > 2 && r.order[0].dist < r.length * 0.9
      : this.gated ? split && r.time - this.splitSince >= ev.delay && r.order[0].dist >= r.length * 1.3
      : r.order[0].dist >= ev.at * r.totalDistance;
    if (r.control.flag !== 'green' || !due || this.current || r.time - this.lastClearedAt < 35) { if (!start) this.eligibleSince = Infinity; return; }
    if (!Number.isFinite(this.eligibleSince)) this.eligibleSince = r.time;
    const pool: RaceCar[] = [];
    for (let i = 1; i < r.order.length; i++) {
      const c = r.order[i];
      if (!c.ai || c.isPlayer || c.inPit || c.finished || c.retired || c.stint?.guiding) continue;
      if (start) { if (i >= 3 && i <= 13 && c.ai.brakingZoneAhead()) pool.push(c); continue; }
      if (ev.kind === 'brakes' ? c.ai.brakingZoneAhead() && this.clearBehind(c, 220) : this.clearBehind(c, ev.kind === 'debris' ? 40 : 110)) pool.push(c);
    }
    if (!pool.length) return;
    const v = pool[Math.floor(this.rng.next() * pool.length)];
    this.victim = v;
    if (ev.kind === 'brakes' || start) {
      v.ai!.failBrakes();
      this.staged = true;
      this.stagedAt = r.time;
      this.attempts++;
      this.pendingBrakes = ev;
      return;
    }
    ev.done = true;
    this.eligibleSince = Infinity;
    if (ev.kind === 'engine') v.ai!.failEngine();
    else if (ev.kind === 'puncture') {
      v.ai!.puncture();
      this.puncture.add(v.index);
      if (v.stint) v.stint.boxLap = r.lapOf(v); // limp to the pits
      this.declareDebris(v, 'puncture', 'minor');
    } else this.declareDebris(v, 'debris', this.rng.next() < 0.45 ? 'major' : 'minor');
  }

  /**
   * A brake failure that finds a big run-off and rolls to a stop never becomes an incident. If nothing
   * came of it within a while, the brakes work again and another car is tried (at most three times).
   */
  private callOffFailedStaging(): void {
    const v = this.victim, ev = this.pendingBrakes;
    if (!ev) return;
    if (v && this.incidents.some((i) => i.car === v.index)) { ev.done = true; this.pendingBrakes = null; this.staged = false; this.eligibleSince = Infinity; return; }
    if (!v || this.race.time - this.stagedAt < 25) return;
    v.ai?.repairBrakes();
    this.victim = null;
    this.staged = false;
    this.pendingBrakes = null;
    this.eligibleSince = Infinity;
    if (this.attempts >= 3) ev.done = true; // give up on this one
  }

  /** A player incident that is still open is not declared twice. */
  private playerActive(c: RaceCar): boolean { return this.incidents.some((i) => i.player && !i.cleared && i.car === c.index); }

  private clearBehind(v: RaceCar, gap: number): boolean {
    const track = v.sim.track;
    // A bunched field after a restart has no big gaps: the longer it stays green, the smaller the gap we accept.
    const need = Math.max(40, gap - 5 * Math.max(0, this.race.time - this.eligibleSince));
    for (const o of this.race.cars) {
      if (o === v || o.inPit || o.finished) continue;
      const ds = track.deltaS(v.sim.s, o.sim.s);
      if (ds > -need && ds < 8) return false;
    }
    return true;
  }

  /** Turn stopped cars into incidents. */
  private watch(): void {
    const r = this.race, dt = 5 * r.dt;
    for (const c of r.cars) {
      if (c.finished || c.inPit || this.held.has(c.index) || (c.isPlayer && this.playerActive(c))) continue;
      if (r.raceTime < 6) continue;
      c.impact *= 1 - 0.2 * dt; // an impact is remembered for a few seconds
      const half = c.sim.track.def.width / 2 + 1.5;
      // Stopped, or crawling beached off the circuit.
      const stopped = c.sim.vehicle.speed < 1.5 || (!!c.ai?.faulted && c.sim.vehicle.speed < 8 && Math.abs(c.sim.lateral) > half);
      const t = stopped ? (this.still.get(c.index) ?? 0) + dt : 0;
      this.still.set(c.index, t);
      // Only real crashes become incidents. A spun or beached car that can drive on is put back by the stuck-car recovery.
      if (t >= STOP_TIME && (c.impact >= CRASH_IMPACT || c.ai?.faulted)) this.declare(c);
    }
  }

  private declare(c: RaceCar): void {
    const r = this.race, track = c.sim.track;
    const half = track.def.width / 2, lat = c.sim.lateral;
    const impact = c.impact;
    const cause: IncidentCause = c.ai?.engineDead ? 'engine' : 'crash';
    const blocks = Math.abs(lat) < half + 1.2;
    const debris = impact >= CRASH_IMPACT;
    const severity: IncidentSeverity = blocks || debris ? 'major' : 'minor';
    const sector = track.def.sectorS.filter((s) => c.sim.s >= s).length;
    const t = r.time;
    const inc: Incident = {
      id: this.nextId++, car: c.index, s: c.sim.s, lateral: lat, sector, blocksTrack: blocks, debris, impact, severity, cause, holds: !c.isPlayer,
      startedAt: t, marshalsAt: t + MARSHALS_DELAY, recoveryAt: t + RECOVERY_DELAY,
      clearAt: t + RECOVERY_DELAY + (severity === 'major' ? MAJOR_WORK : MINOR_WORK), cleared: false,
      // A car with no engine cannot go on, wherever it stopped.
      retire: !c.isPlayer && (cause === 'engine' || severity === 'major'), player: c.isPlayer,
    };
    this.incidents.push(inc);
    // The player stays in control of their car: marshals and a truck come, but the car is not held or taken away.
    if (!c.isPlayer) this.held.set(c.index, inc);
    r.control.declare(r, inc, c);
  }

  /** Something is left on the circuit (a tyre, a wing) but the car drives on. */
  private declareDebris(c: RaceCar, cause: IncidentCause, severity: IncidentSeverity): void {
    const r = this.race, track = c.sim.track, t = r.time;
    const major = severity === 'major';
    const inc: Incident = {
      id: this.nextId++, car: c.index, s: c.sim.s, lateral: c.sim.lateral, sector: track.def.sectorS.filter((x) => c.sim.s >= x).length,
      blocksTrack: major, debris: true, impact: 0, severity, cause, holds: false,
      startedAt: t, marshalsAt: t + MARSHALS_DELAY, recoveryAt: t + RECOVERY_DELAY,
      clearAt: t + RECOVERY_DELAY + (major ? MAJOR_WORK : MINOR_WORK) * 0.6, cleared: false, retire: false, player: false,
    };
    this.incidents.push(inc);
    r.control.declare(r, inc, c);
  }

  /** Marshals, recovery, clearance. */
  private progress(): void {
    const r = this.race;
    // A punctured car has new tyres once it is in its box.
    for (const i of this.puncture) {
      const c = r.cars[i];
      if (c.stint?.phase === 'Changing tyres' || c.retired) { c.ai?.repairPuncture(); this.puncture.delete(i); }
    }
    for (const inc of this.incidents) {
      if (inc.cleared) continue;
      const c = r.cars[inc.car];
      if (inc.player) {
        // Over when the player has driven off, or the crew has finished.
        const away = r.time >= inc.startedAt + 6 && c.sim.vehicle.speed > 8;
        if (!away && r.time < inc.clearAt) continue;
      } else {
        if (r.time < inc.clearAt) continue;
        if (inc.retire) r.retire(c);
        else if (inc.holds && !r.rejoin(c)) continue; // wait for a gap
      }
      inc.cleared = true;
      this.held.delete(inc.car);
      this.still.set(inc.car, 0);
      this.lastClearedAt = r.time;
      r.control.cleared(r, inc);
    }
  }

  /** Phase of an incident at the current race time (for the renderer). */
  phase(inc: Incident): IncidentPhase {
    const t = this.race.time;
    return inc.cleared ? 'cleared' : t >= inc.recoveryAt ? 'recovery' : t >= inc.marshalsAt ? 'marshals' : 'down';
  }
}

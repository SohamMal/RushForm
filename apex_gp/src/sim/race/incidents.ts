import type { Race, RaceCar } from './race';
import { Rng } from '../math/rng';

/**
 * Race incidents: a car stops somewhere it should not be. The director (a) optionally causes one
 * deterministic incident per race by failing an AI car's brakes before a heavy braking zone, so the
 * crash comes out of the physics, and (b) watches every AI car for a stop on the circuit. A stopped
 * car becomes an Incident with a location, a sector, a severity, and a clearing timeline (marshals
 * arrive, a recovery vehicle works, the car is retired or put back). Race control reads the incident
 * to pick yellow, VSC or safety car, and does not release the field until it is cleared.
 */
export type IncidentFrequency = 'off' | 'low' | 'normal' | 'high';
export const INCIDENT_FREQUENCIES: readonly IncidentFrequency[] = ['off', 'low', 'normal', 'high'];
/** Chance that a race contains a staged crash. */
const STAGED_CHANCE: Record<IncidentFrequency, number> = { off: 0, low: 0.3, normal: 0.6, high: 1 };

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

export class IncidentDirector {
  readonly incidents: Incident[] = [];
  private readonly rng: Rng;
  private readonly triggerDist: number;
  private victim: RaceCar | null = null;
  /** Race.time since which a crash could have been staged (green, past the trigger distance). */
  private eligibleSince = Infinity;
  private staged = false;
  /** Race.time at which the current brake failure was staged, and how many have been staged. */
  private stagedAt = 0;
  private attempts = 0;
  private nextId = 1;
  private readonly still = new Map<number, number>();
  /** Cars currently held where they stopped until their incident is cleared. */
  private readonly held = new Map<number, Incident>();

  constructor(private readonly race: Race, readonly frequency: IncidentFrequency, seed: number) {
    this.rng = new Rng((seed ^ 0x5a17c3) >>> 0);
    const wants = frequency !== 'off' && this.rng.next() < STAGED_CHANCE[frequency];
    // Somewhere between a quarter and 70 % of the race, after the first lap has strung the field out.
    const at = frequency === 'high' ? this.rng.range(0.2, 0.45) : this.rng.range(0.25, 0.7);
    this.triggerDist = wants ? Math.max(race.length * 1.2, at * race.totalDistance) : Infinity;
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
   * Once the race reaches the trigger distance (under green), fail the brakes of one AI car that is at a
   * heavy braking zone with clear road behind it, so a single car crashes rather than the pack.
   */
  private stage(): void {
    const r = this.race;
    this.callOffFailedStaging();
    if (this.staged || r.control.flag !== 'green' || r.order[0].dist < this.triggerDist) { this.eligibleSince = Infinity; return; }
    if (!Number.isFinite(this.eligibleSince)) this.eligibleSince = r.time;
    const pool: RaceCar[] = [];
    for (let i = 1; i < r.order.length; i++) {
      const c = r.order[i];
      if (c.ai && !c.isPlayer && !c.inPit && !c.finished && !c.stint?.guiding && c.ai.brakingZoneAhead() && this.clearBehind(c)) pool.push(c);
    }
    if (!pool.length) return;
    const v = pool[Math.floor(this.rng.next() * pool.length)];
    v.ai!.failBrakes();
    this.victim = v;
    this.staged = true;
    this.stagedAt = r.time;
    this.attempts++;
  }

  /**
   * A brake failure that finds a big run-off and rolls to a stop never becomes an incident. If nothing
   * came of it within a while, the brakes work again and another car is tried (at most three times).
   */
  private callOffFailedStaging(): void {
    const v = this.victim;
    if (!v || !this.staged || this.attempts >= 3 || this.race.time - this.stagedAt < 25) return;
    if (this.incidents.some((i) => i.car === v.index)) return;
    v.ai?.repairBrakes();
    this.victim = null;
    this.staged = false;
    this.eligibleSince = Infinity;
  }

  /** A player incident that is still open is not declared twice. */
  private playerActive(c: RaceCar): boolean { return this.incidents.some((i) => i.player && !i.cleared && i.car === c.index); }

  private clearBehind(v: RaceCar): boolean {
    const track = v.sim.track;
    // A bunched field after a restart has no 220 m gaps: the longer it stays green, the smaller the gap we accept.
    const need = Math.max(40, 220 - 5 * Math.max(0, this.race.time - this.eligibleSince));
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
    const crashed = true;
    const blocks = Math.abs(lat) < half + 1.2;
    const debris = impact >= CRASH_IMPACT;
    const severity: IncidentSeverity = blocks || debris ? 'major' : 'minor';
    const sector = track.def.sectorS.filter((s) => c.sim.s >= s).length;
    const t = r.time;
    const inc: Incident = {
      id: this.nextId++, car: c.index, s: c.sim.s, lateral: lat, sector, blocksTrack: blocks, debris, impact, severity,
      startedAt: t, marshalsAt: t + MARSHALS_DELAY, recoveryAt: t + RECOVERY_DELAY,
      clearAt: t + RECOVERY_DELAY + (severity === 'major' ? MAJOR_WORK : MINOR_WORK), cleared: false, retire: !c.isPlayer && crashed && severity === 'major', player: c.isPlayer,
    };
    this.incidents.push(inc);
    // The player stays in control of their car: marshals and a truck come, but the car is not held or taken away.
    if (!c.isPlayer) this.held.set(c.index, inc);
    r.control.declare(r, inc, c);
  }

  /** Marshals, recovery, clearance. */
  private progress(): void {
    const r = this.race;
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
        else if (!r.rejoin(c)) continue; // wait for a gap
      }
      inc.cleared = true;
      this.held.delete(inc.car);
      this.still.set(inc.car, 0);
      r.control.cleared(r, inc);
    }
  }

  /** Phase of an incident at the current race time (for the renderer). */
  phase(inc: Incident): IncidentPhase {
    const t = this.race.time;
    return inc.cleared ? 'cleared' : t >= inc.recoveryAt ? 'recovery' : t >= inc.marshalsAt ? 'marshals' : 'down';
  }
}

import { RaceControl, type Flag } from './raceControl';
import { IncidentDirector, type DramaKind, type IncidentFrequency } from './incidents';
import { StrategyDirector, planCar, suggestBoxLap, pitLoss } from './strategy';
import { Stewards, type PenaltyKind, type PenaltyMode } from './stewards';
import { AiDriver, type AiSkill, type Neighbour } from '../ai/aiDriver';
import { aiLineFor } from '../ai/aiLine';
import { createCommand, type Assists, type DriverCommand } from '../commands';
import { createDefaultSimulation, type TrackId } from '../factory';
import { Rng } from '../math/rng';
import { wrapAngle } from '../math/scalar';
import { SurfaceId } from '../track/surface';
import type { Simulation } from '../world';
import { resolveCarContacts } from './contacts';
import { NEUTRAL_SPEC, type CarSpec } from '../vehicle/carSpec';
import { Formation, type FormationStage } from './formation';
import { PLAYER_DRIVER, skillFor, type Difficulty, type Driver } from './roster';
import { aiLapEstimate } from './weekend';

/**
 * A race: N cars, each its own Simulation (same car model and physics; the AI only produces
 * commands), plus the rules around them: grid, start lights, laps, positions, gaps, chequered flag,
 * classification. Rules live here, never in the vehicle model (TECHNICAL_ARCHITECTURE.md).
 * Deterministic for a seed and a player command sequence.
 */
export type RacePhase = 'formation' | 'grid' | 'lights' | 'racing' | 'chequered' | 'complete';

/** AI driver aids: the same assists a player can choose (they act on inputs/torque, not physics). */
export const AI_ASSISTS: Assists = { autoShift: true, braking: 'off', abs: 'medium', tractionControl: 'medium', steering: 'off' };

/** Points for 1st..10th. */
export const POINTS = [25, 18, 15, 12, 10, 8, 6, 4, 2, 1] as const;

/** F1-style grid: one car every 8 m, alternating sides. */
export const GRID_SPACING = 8;
export const GRID_LATERAL = 2.6;
/**
 * Brake pedal used to hold cars on the grid. Below the auto gearbox's 0.3 "hold brake at rest to
 * select reverse" threshold, otherwise every held car would engage reverse before the lights go out.
 */
export const GRID_HOLD_BRAKE = 0.25;
/** Speed (m/s) of the cool-down drive after the flag. */
const COOLDOWN_SPEED = 30;
/** How far (m) a car may creep before lights out without being called for a jump start. */
const JUMP_DISTANCE = 0.3;
/** Most cars the AI lets into the pit lane (and its approach) at once; the rest wait for the next opportunity. */
const PIT_CAPACITY = 10;

import { NO_STOP_PENALTY, NO_STOP_REASON, stopRequired, NO_TRAFFIC, PIT_APPROACH, Stint, type PitContext, type PitService, type Slick, type Compound } from './stint';

export interface RaceConfig {
  controlDrill?: boolean;
  showers?: boolean;
  startingSlick?: Slick;
  laps: number;
  /** AI drivers in the race (the player is added). */
  drivers: readonly Driver[];
  /** The player's entry; defaults to PLAYER_DRIVER (career mode puts the player in their own team). */
  player?: Driver;
  /** Car performance by team index (career mode). Missing = every car is the standard car. */
  teamSpecs?: readonly CarSpec[];
  difficulty: Difficulty;
  /** Starting order as indices into the entry list (0 = player, 1.. = drivers[i-1]). */
  gridOrder: readonly number[];
  seed: number;
  trackId?: TrackId;
  /** Which rules the stewards apply. Default 'standard'. */
  penalties?: PenaltyMode;
  /**
   * Once the player's car is on the pit road, the car drives itself to its box, stops, is serviced and leaves,
   * and the player gets the controls back at the exit line. Default true.
   */
  autoPit?: boolean;
  /**
   * The car also steers itself from the track onto the pit road on the lap the player boxes (touch screens,
   * where the turn-in is hard to hit with a thumb). Default false: the player drives in.
   */
  pitApproach?: boolean;
  /**
   * Slow processors (phones): opponents well clear of the player take one double physics step in place of two.
   * Near the player, in the pits or in trouble they run at the full rate. Default false.
   */
  lightPhysics?: boolean;
  /** Force the compulsory stop on or off; by default races over STOP_REQUIRED_OVER laps require it. */
  stopRequired?: boolean;
  /** Drive a formation lap before the start. Default off (tests); the game passes the weekend setting. */
  formationLap?: boolean;
  /** How often the race director stages a crash. Default 'off' (tests); the game passes 'normal'. */
  incidents?: IncidentFrequency;
  /** Tests: force exactly these incident kinds instead of drawing them from the seed. */
  drama?: readonly DramaKind[];
  /** Headless tests: drive the player's car with an AI of this skill. */
  playerAi?: AiSkill;
}

/** Distance from the player (m) inside which every car runs at the full physics rate. */
const LIGHT_PHYSICS_RANGE = 30;

export class RaceCar {
  readonly index: number;
  readonly driver: Driver;
  readonly sim: Simulation;
  readonly ai: AiDriver | null;
  readonly cmd: DriverCommand = createCommand();
  readonly gridSlot: number;
  /** Distance covered from the start line (m); negative on the grid. */
  dist = 0;
  /** Distance used for classification (frozen when the car takes the flag). */
  classDist = 0;
  finished = false;
  /** Steps already covered by a double physics step, and the size of the last one (RaceConfig.lightPhysics). */
  stepsAhead = 0;
  lastSteps = 1;
  finishTime = Number.NaN;
  /** Laps after which this car takes the flag (set when the flag falls). */
  private targetDist = Infinity;
  position = 0;
  /** Every penalty issued to this car (reasons, oldest first). */
  readonly penalties: string[] = [];
  /** Seconds added to this car's time by time penalties and converted drive-throughs / stop-gos. */
  timePenalty = 0;
  stint?: Stint;
  /** In the pit lane, or taken to the garage: skipped by traffic, contact and recovery logic. */
  get inPit() { return this.retired || !!this.stint?.active; }
  /** Out of the race after an incident (parked in its garage). */
  retired = false;
  /** Largest speed lost in one impact since last cleared (m/s). */
  impact = 0;
  /** Wall-hit count at the last pit-lane stuck check. */
  pitWallHits = 0;
  vscStart = 0;
  stuckTime = 0;
  rejoins = 0;
  /** Neighbour list reused every step (no allocation). */
  readonly neighbours: Neighbour[] = [];
  /** Number of valid entries in `neighbours` this step. */
  nCount = 0;

  constructor(index: number, driver: Driver, sim: Simulation, ai: AiDriver | null, gridSlot: number) {
    this.index = index; this.driver = driver; this.sim = sim; this.ai = ai; this.gridSlot = gridSlot;
  }

  get isPlayer(): boolean { return this.index === 0; }
  get lapsDone(): number { return Math.max(0, Math.floor(this.classDist / this.sim.track.length + 1e-9)); }

  /** @internal */ setTarget(d: number): void { this.targetDist = d; }
  /** @internal */ get target(): number { return this.targetDist; }
  /** @internal */ beginNeighbours(): void { this.nCount = 0; }
  /** @internal */ addNeighbour(ds: number, other: Simulation): void {
    let n = this.neighbours[this.nCount];
    if (!n) { n = { ds: 0, lateral: 0, speed: 0, accel: 0 }; this.neighbours.push(n); }
    n.ds = ds; n.lateral = other.lateral; n.speed = other.vehicle.speed; n.accel = other.vehicle.ax;
    this.nCount++;
  }
}

export class Race {
  readonly control: RaceControl;
  readonly incidents: IncidentDirector;
  readonly stewards: Stewards;
  readonly strategy: StrategyDirector;
  private readonly contact = (i:number,j:number,speed:number) => {
    this.stewards.contact(i, j, speed);
    this.cars[i].impact = Math.max(this.cars[i].impact, speed);
    this.cars[j].impact = Math.max(this.cars[j].impact, speed);
    if (this.config.startingSlick && speed >= 7 && !this.cars[i].finished && !this.cars[j].finished)
      this.control.report(this,this.cars[i].sim.s,speed>=19,speed<11);
  };
  water = 0;
  recommendation: 'soft' | 'intermediate' | 'wet' = 'soft';
  readonly config: RaceConfig;
  readonly cars: RaceCar[];
  readonly player: RaceCar;
  readonly length: number;
  readonly dt: number;
  phase: RacePhase = 'grid';
  /** Race clock (s) since the race was created; lights go out at lightsOutTime. */
  time = 0;
  /** Number of red lights lit (0..5). */
  lightsLit = 0;
  readonly lightsOutTime: number;
  private formation: Formation | null = null;
  private coolDownDriver: AiDriver | null = null;
  private coolDownMake: (() => AiDriver) | null = null;
  private jumpReleased = false;
  private jumpPenalised = false;
  /** Time at which the race started (lights out), for race time. */
  flagTime = Number.NaN;
  winnerTime = Number.NaN;
  /** Cars ordered by position (updated every step). */
  order: RaceCar[];
  /** Time the leader first reached each 5 m bin of race distance (for gaps). */
  private readonly leaderTrace: Float64Array;
  private leaderBin = -1;
  private finishCount = 0;
  /** Callbacks for presentation (flags, overtakes); never affect the simulation. */
  onEvent: ((e: RaceEvent) => void) | null = null;

  constructor(config: RaceConfig, playerSim: Simulation) {
    this.config = config;
    this.dt = playerSim.dt;
    const track = playerSim.track;
    this.length = track.length;
    const rng = new Rng(config.seed);
    // Lights: one per second from t = 2 s; out 0.4 .. 2.6 s after the fifth (random, as in F1).
    this.lightsOutTime = 2 + 5 + rng.range(0.4, 2.6);
    const line = aiLineFor(track, playerSim.vehicle.p);
    this.control = new RaceControl(config.startingSlick ? line : undefined);
    this.stewards = new Stewards(this, config.penalties ?? 'standard');
    this.strategy = new StrategyDirector(this);
    this.incidents = new IncidentDirector(this, config.startingSlick ? config.incidents ?? 'off' : 'off', config.seed, config.drama);
    const entries: Driver[] = [config.player ?? PLAYER_DRIVER, ...config.drivers];
    const slotOf = new Map<number, number>();
    config.gridOrder.forEach((e, slot) => slotOf.set(e, slot));
    this.cars = entries.map((d, i) => {
      const slot = slotOf.get(i) ?? i;
      let sim = playerSim;
      let ai: AiDriver | null = i === 0 && config.playerAi ? new AiDriver(sim, line, config.playerAi, config.seed) : null;
      if (i > 0) {
        sim = createDefaultSimulation({ ...AI_ASSISTS }, { hz: playerSim.hz, telemetrySeconds: 1, telemetryHz: 2 }, playerSim.vehicle.p, config.trackId);
        ai = new AiDriver(sim, line, skillFor(d, config.difficulty, config.seed), config.seed * 31 + i);
      }
      return new RaceCar(i, d, sim, ai, slot);
    });
    this.player = this.cars[0];
    for (const c of this.cars) {
      c.sim.vehicle.slickGrip = 1;
      c.sim.vehicle.carSpec = config.teamSpecs?.[c.driver.team] ?? NEUTRAL_SPEC;
      if (config.startingSlick) {
        const loss = this.stopLoss(c);
        const baseLap = this.length / 65;
        let slick: Slick, boxLap: number, planned: Compound | undefined;
        if (c.isPlayer) { slick = config.startingSlick; boxLap = suggestBoxLap(slick, config.laps, baseLap, loss, this.stopRequired); }
        else {
          const plan = planCar(new Rng(config.seed * 131 + c.index * 17 + 5), config.laps, baseLap, loss, this.stopRequired);
          slick = plan.start; boxLap = plan.boxLap; planned = plan.next;
        }
        c.stint = new Stint(slick, Number.isFinite(boxLap) ? Math.max(1, Math.min(config.laps - 1, boxLap)) : Infinity, config.laps);
        if (planned) c.stint.next = planned;
        if (config.showers) {
          c.stint.next = 'intermediate';
          c.stint.boxLap = Math.max(1, Math.round(config.laps * 0.32));
        }
        c.stint.drive(c.sim, 0);
        const pit = c.sim.track.pit;
        if (pit) c.stint.box = c.driver.team % pit.def.boxCount;
      }
    }
    for (const c of this.cars) this.placeOnGrid(c);
    this.coolDownMake = () => new AiDriver(playerSim, line, skillFor(PLAYER_DRIVER, config.difficulty, config.seed), config.seed);
    if (config.formationLap) {
      const driver = new AiDriver(playerSim, line, skillFor(PLAYER_DRIVER, config.difficulty, config.seed), config.seed);
      this.formation = new Formation(this, driver);
      this.phase = 'formation';
    }
    this.order = this.cars.slice().sort((a, b) => a.gridSlot - b.gridSlot);
    this.order.forEach((c, i) => { c.position = i + 1; });
    const bins = Math.ceil(((config.laps + 1) * this.length) / 5) + 2;
    this.leaderTrace = new Float64Array(bins).fill(Number.NaN);
  }

  get totalDistance(): number { return this.config.laps * this.length; }
  /** Race time since lights out (s), or 0 before. */
  get raceTime(): number { return Math.max(0, this.time - this.lightsOutTime); }
  get started(): boolean { return this.phase !== 'formation' && this.phase !== 'grid' && this.phase !== 'lights'; }

  /** The game is parking the player's car at the end of the formation lap. */
  get formationParking(): boolean { return this.phase === 'formation' && !!this.formation?.parking; }

  /** After the flag: the game drives the player's car round gently while the finish is shown. */
  coolDown(): void {
    if (!this.player.finished || this.coolDownDriver || this.player.ai) return;
    this.coolDownDriver = this.coolDownMake!();
    this.coolDownDriver.speedLimit = COOLDOWN_SPEED;
  }

  /** End the formation lap now: everyone is put on the grid and the start procedure begins. */
  skipFormation(): void { if (this.phase === 'formation') this.endFormation(); }

  private endFormation(): void {
    this.formation?.release();
    this.formation = null;
    for (const c of this.cars) this.placeOnGrid(c);
    this.phase = 'grid';
    this.onEvent?.({ type: 'formation', stage: 'done' });
  }

  private placeOnGrid(c: RaceCar): void {
    const track = c.sim.track;
    const s = -track.def.gridOffset - c.gridSlot * GRID_SPACING;
    c.sim.placeAt(s, c.gridSlot % 2 === 0 ? GRID_LATERAL : -GRID_LATERAL, true);
    c.dist = track.deltaS(0, c.sim.s);
    c.classDist = c.dist;
    c.ai?.resetState();
  }

  /**
   * Jump start. The car is held on the grid until lights out, unless the player opens the throttle while the
   * red lights are on: that lets it go, and rolling off the grid slot costs a time penalty. With penalties off
   * the car simply stays held.
   */
  private jumping(c: RaceCar, cmd: DriverCommand): boolean {
    if (this.phase !== 'lights' || !this.stewards.active) return false;
    if (cmd.throttle > 0.5) this.jumpReleased = true;
    if (!this.jumpReleased) return false;
    const slot = -c.sim.track.def.gridOffset - c.gridSlot * GRID_SPACING;
    if (!this.jumpPenalised && c.sim.track.deltaS(slot, c.sim.s) > JUMP_DISTANCE) {
      this.jumpPenalised = true;
      this.stewards.issue(c, 'Jump start', 'time', 5);
    }
    return true;
  }

  /** Grid / lights / race clock. */
  private updatePhase(): void {
    if (this.phase === 'grid' && this.time >= 2) this.phase = 'lights';
    if (this.phase === 'lights') {
      this.lightsLit = Math.min(5, Math.max(0, Math.floor(this.time - 2) + 1));
      if (this.time >= this.lightsOutTime) {
        this.lightsLit = 0;
        this.phase = 'racing';
        for (const c of this.cars) c.ai?.lightsOut();
        this.onEvent?.({ type: 'lightsOut' });
      }
    }
  }

  /**
   * Advance every car one fixed step. playerCmd is the player's input (ignored, i.e. held on the
   * brakes, until the lights go out).
   */
  step(playerCmd: DriverCommand): void {
    if (this.phase === 'formation') {
      if (this.formation!.step(playerCmd)) this.endFormation();
      return;
    }
    this.time += this.dt;
    this.updatePhase();
    const hold = !this.started;
    const plan = this.player.sim.stepCount % 5 === 0;
    if (this.config.showers && this.player.sim.stepCount % 50 === 0) {
      const progress = Math.max(0, this.order[0].dist / this.totalDistance);
      this.water = Math.min(1, Math.max(0, (progress - 0.12) / 0.64));
      this.recommendation = this.water > 0.72 ? 'wet' : this.water > 0.25 ? 'intermediate' : 'soft';
      for (const c of this.cars) c.stint?.setForecast(this.water, this.lapOf(c), this.recommendation,
        !c.isPlayer && this.recommendation !== 'soft');
    }
    if (plan) {
      this.buildNeighbours();
      if (this.config.startingSlick) { this.incidents.update(); this.control.update(this,5*this.dt); this.stewards.update(); this.strategy.update(); }
    }
    for (const c of this.cars) {
      if (c.ai) {
        if (plan) c.ai.drive(c.cmd, c.neighbours, hold, c.nCount, this.dt * 5);
      }
      else if (this.coolDownDriver) {
        if (plan) this.coolDownDriver.drive(c.cmd, c.neighbours, false, c.nCount, this.dt * 5);
      }
      else {
        c.cmd.steer = playerCmd.steer; c.cmd.shiftUp = playerCmd.shiftUp; c.cmd.shiftDown = playerCmd.shiftDown;
        const held = hold && !this.jumping(c, playerCmd);
        c.cmd.throttle = held ? 0 : playerCmd.throttle;
        c.cmd.brake = held ? GRID_HOLD_BRAKE : playerCmd.brake;
      }
      if (c.retired || this.incidents.holds(c)) { c.cmd.throttle = 0; c.cmd.brake = c.sim.vehicle.speed < 3 ? GRID_HOLD_BRAKE : 0.6; c.cmd.steer = 0; }
      const prevS = c.sim.s;
      const wallHits = c.sim.wallHits;
      const entrySpeed = c.sim.curr.speed;
      const stint = c.stint;
      let ctx: PitContext | undefined;
      if (stint) {
        // What the next visit to the lane is for: tyres, or a drive-through / stop-go the car owes.
        if (!stint.active) stint.service = (this.stewards.pending(c)?.kind as PitService | undefined) ?? 'tyres';
        if (c.ai) {
          const pit = c.sim.track.pit;
          if (pit && !c.finished && this.started && !stint.guiding && !c.retired && this.control.pitOpen && (this.lapOf(c) >= stint.boxLap || stint.service !== 'tyres')) {
            // A car that still owes its compulsory stop goes in on the lap before the last, full lane or not.
            const lastChance = this.stopRequired && stint.stops === 0 && this.lapOf(c) >= this.config.laps - 1;
            const d = pit.rel(prevS);
            // Under green the field arrives at racing speed, so the window to start the approach is short;
            // behind the safety car or under VSC there is time to turn in much later.
            const window = this.control.flag === 'green' ? 110 : 340;
            if (d > pit.def.entryS - PIT_APPROACH && d < pit.def.entryS - PIT_APPROACH + window && (this.pitTraffic() < PIT_CAPACITY || lastChance)) stint.beginApproach(c.sim);
          }
          if (stint.guiding) {
            stint.guide(c.sim, c.cmd, ctx ??= this.pitContext(c));
            if (!stint.guiding) c.ai?.resetState();
          }
        } else if (this.autoPiloted(c) || this.approaching(c)) {
          // The player's own input is ignored on the pit road: the car follows the same guidance the AI uses.
          stint.guide(c.sim, c.cmd, ctx ??= this.pitContext(c));
          c.cmd.shiftUp = false; c.cmd.shiftDown = false;
        }
        this.control.supervise(this,c,this.dt);
        if (c.stepsAhead > 0) { c.stepsAhead = 0; continue; } // already covered by its double step
        const steps = this.stepsFor(c);
        c.stepsAhead = steps - 1;
        c.lastSteps = steps;
        stint.step(c.sim, c.cmd, ctx ?? (stint.active ? this.pitContext(c) : NO_TRAFFIC), steps);
        if (stint.servedNow) { const kind = stint.servedNow; stint.servedNow = null; this.stewards.served(c, kind); }
      } else c.sim.step(c.cmd);
      if (c.sim.wallHits !== wallHits) c.impact = Math.max(c.impact, entrySpeed - c.sim.curr.speed);
      if (stint && !c.finished && !c.inPit && c.sim.wallHits !== wallHits && entrySpeed-c.sim.curr.speed > 5)
        this.control.report(this,c.sim.s,entrySpeed-c.sim.curr.speed > 14,entrySpeed-c.sim.curr.speed < 9);
      const ds = c.sim.track.deltaS(prevS, c.sim.s);
      if (Math.abs(ds) < 50 && !c.retired) c.dist += ds;
    }
    resolveCarContacts(this.cars,this.contact);
    if (this.started) {
      for (const c of this.cars) {
        this.updateProgress(c);
        if (plan && c.ai && !c.inPit && !this.incidents.holds(c)) this.checkStuck(c);
        else if (plan && (c.ai || this.autoPiloted(c)) && c.inPit && !c.retired) this.checkPitStuck(c);
      }
    }
    this.updateOrder();
  }

  /**
   * What a car in or near the pit lane needs to know about its neighbours: the gap to the car in
   * front in the same lane, whether the fast lane is clear for a release, and whether a car on the
   * track is about to pass the exit.
   */
  pitContext(c: RaceCar): PitContext {
    const pit = c.sim.track.pit;
    if (!pit) return NO_TRAFFIC;
    const d = pit.rel(c.sim.s), right = -c.sim.lateral;
    let gapAhead = Infinity, aheadSpeed = 0, releaseClear = true, exitClear = true;
    for (const o of this.cars) {
      if (o === c || o.finished || o.retired) continue; // retired cars sit in their garage, behind the wall
      const od = pit.rel(o.sim.s), oRight = -o.sim.lateral, ds = od - d;
      // On the pit road, or steering for it (queueing on the approach).
      const oInPit = o.inPit || pit.area(od, oRight) !== 'none' || (!!o.stint?.guiding && od > pit.def.entryS - 200);
      if (oInPit) {
        // Anything ahead that is near my path (wide enough to notice a car pulling out of a box).
        if (ds > 0 && ds < 90 && Math.abs(oRight - (c.inPit ? right : Math.max(right, pit.edgeRight))) < 4.5 && ds - 5.6 < gapAhead) {
          gapAhead = ds - 5.6; aheadSpeed = o.sim.vehicle.speed;
        }
        // A car running down the fast lane towards this box, close behind or alongside.
        // (and ahead, where it may be swinging across towards its own box).
        // Alongside counts even when stopped in a queue (it will pull away); ahead only matters if moving. A car
        // standing behind does not: it may be waiting for this one to go, and then neither would ever move.
        // How far back counts depends on how fast the other car is coming: a car at speed covers 140 m in a few seconds.
        if (ds > -(60 + 7 * o.sim.vehicle.speed) && oRight < pit.workRight - 1.2 && Math.abs(right - pit.fastRight) > 0.5 &&
            (ds < 9 || (ds < 26 && o.sim.vehicle.speed > 2)) && !(ds < -6 && o.sim.vehicle.speed < 1)) releaseClear = false;
      } else if (od > pit.def.exitS - 220 && od < pit.def.exitS + 10 && Math.abs(o.sim.lateral) < pit.halfWidth + 3 && o.sim.vehicle.speed > 30)
        exitClear = false;
    }
    return { gapAhead, aheadSpeed, releaseClear, exitClear, lineSpeed: c.ai ? (c.ai.targetSpeed > 5 ? c.ai.targetSpeed : Infinity) : c.stint?.guiding ? c.sim.brakingAssist.safeSpeed() : Infinity };
  }

  private updateProgress(c: RaceCar): void {
    if (c.retired) return;
    if (!c.finished) c.classDist = c.dist;
    const bin = Math.floor(c.dist / 5);
    while (bin > this.leaderBin && this.leaderBin + 1 < this.leaderTrace.length) {
      this.leaderBin++;
      if (this.leaderBin >= 0) this.leaderTrace[this.leaderBin] = this.time;
    }
    if (c.finished) return;
    if (this.phase === 'racing' && c.dist >= this.totalDistance) {
      // Chequered flag for the leader. Everyone else finishes at their next line crossing.
      this.phase = 'chequered';
      this.flagTime = this.time;
      for (const o of this.cars) if (o !== c) o.setTarget(Math.min(this.totalDistance, (Math.floor(o.dist / this.length) + 1) * this.length));
      c.setTarget(this.totalDistance);
      this.onEvent?.({ type: 'chequered', car: c });
    }
    if (c.dist >= c.target) {
      c.finished = true;
      c.classDist = c.target;
      // The compulsory stop is a race rule, not a stewards' decision: no licence points come with it.
      if (c.stint && c.stint.stops === 0 && c.sim.track.pit && this.stopRequired) {
        c.timePenalty += NO_STOP_PENALTY;
        c.penalties.push(NO_STOP_REASON);
      }
      const over = c.dist - c.target, v = Math.max(1, c.sim.vehicle.speed);
      c.finishTime = this.time - over / v - this.lightsOutTime;
      if (this.finishCount === 0) this.winnerTime = c.finishTime;
      this.finishCount++;
      this.onEvent?.({ type: 'finish', car: c });
      this.checkComplete();
    }
  }

  /** The race is complete when every car has either taken the flag or been retired. */
  private checkComplete(): void {
    if (this.phase === 'complete' || this.finishCount === 0) return;
    if (this.cars.every((c) => c.finished || c.retired)) { this.phase = 'complete'; this.onEvent?.({ type: 'complete' }); }
  }

  /** AI recovery: a car stopped off line or facing the wrong way for a few seconds rejoins. */
  private checkStuck(c: RaceCar): void {
    const sim = c.sim, v = sim.vehicle, track = sim.track;
    const pose = track.poseAt(sim.s, 0);
    const wrongWay = Math.abs(wrapAngle(v.yaw - pose.heading)) > 1.6;
    const slow = v.speed < 4;
    const off = Math.abs(sim.lateral) > track.def.width / 2 + 0.5;
    if ((slow && (off || wrongWay)) || (wrongWay && v.speed < 15) || (slow && c.stuckTime > 0)) c.stuckTime += 5 * this.dt;
    else c.stuckTime = Math.max(0, c.stuckTime - 5 * this.dt);
    if (c.stuckTime > 3) this.rejoin(c);
  }

  /** AI cars in the pit lane or turning in for it. */
  private pitTraffic(): number {
    let n = 0;
    for (const o of this.cars) if (!o.retired && !o.finished && (o.inPit || o.stint?.guiding)) n++;
    return n;
  }

  /**
   * A car jammed in the pit lane (spun against the wall, facing backwards) would block every car queued
   * behind it. After a few seconds it is stood back up in the lane, facing the right way.
   */
  private checkPitStuck(c: RaceCar): void {
    const sim = c.sim, pit = sim.track.pit;
    if (!pit) return;
    const d = pit.rel(sim.s);
    const wrongWay = Math.abs(wrapAngle(sim.vehicle.yaw - sim.track.poseAt(sim.s, 0).heading)) > 1.2;
    const scraping = sim.wallHits !== c.pitWallHits;
    c.pitWallHits = sim.wallHits;
    if (sim.vehicle.speed < 2 && (wrongWay || scraping)) c.stuckTime += 5 * this.dt;
    else c.stuckTime = Math.max(0, c.stuckTime - 5 * this.dt);
    if (c.stuckTime > 3) {
      sim.placeAt(sim.s, -pit.pathRight(d), false);
      c.stuckTime = 0;
      c.rejoins++;
      c.ai?.resetState();
    }
  }

  /**
   * Put a car back on the track edge at its current distance, at rest and facing the right way
   * (for a spun or beached car). Waits while another car is close behind on that side.
   */
  rejoin(c: RaceCar): boolean {
    const sim = c.sim, track = sim.track;
    const halfW = track.def.width / 2;
    const side = sim.lateral >= 0 ? 1 : -1;
    const lat = side * (halfW - 1.6);
    for (const o of this.cars) {
      if (o === c) continue;
      const ds = track.deltaS(sim.s, o.sim.s);
      if (ds > -80 && ds < 12 && Math.abs(o.sim.lateral - lat) < 3.5) return false;
    }
    sim.placeAt(sim.s, lat, false);
    c.stuckTime = 0;
    c.rejoins++;
    c.ai?.resetState();
    this.onEvent?.({ type: 'rejoin', car: c });
    return true;
  }

  /**
   * Take a wrecked car off the circuit: it is parked behind the pit wall in its team's garage and is
   * out of the race. Without a pit lane the car is just put back on the edge.
   */
  retire(c: RaceCar): void {
    const track = c.sim.track, pit = track.pit;
    if (!pit) { this.rejoin(c); return; }
    c.retired = true;
    c.stuckTime = 0;
    const box = c.driver.team % pit.def.boxCount;
    c.sim.placeAt(track.wrapS(pit.boxS(box)), -(pit.garageRight + 3), false);
    c.ai?.resetState();
    this.onEvent?.({ type: 'retire', car: c });
    this.checkComplete();
  }

  /** The player gives up the race: classified DNF (last, no points); the others carry on. */
  retirePlayer(): void {
    const c = this.player;
    if (c.finished || c.retired) return;
    this.retire(c);
    if (c.retired) return;
    c.retired = true; // no pit lane: retire() only put the car back on the edge
    this.onEvent?.({ type: 'retire', car: c });
    this.checkComplete();
  }

  /**
   * Settle the result at once after the player has retired: each car still running takes the flag at
   * the time its pace needs for the distance it has left (no further stops or incidents).
   */
  estimateResult(): void {
    if (this.phase === 'complete' || !(this.player.retired || this.player.finished)) return;
    const raceTime = this.raceTime, full = this.length * this.config.laps;
    for (const c of this.cars) {
      if (c.finished || c.retired) continue;
      const pace = skillFor(c.driver, this.config.difficulty, this.config.seed).pace;
      const target = Number.isFinite(c.target) ? c.target : full;
      const left = Math.max(0, target - c.classDist);
      c.finishTime = raceTime + left / this.length * aiLapEstimate(this.config.trackId ?? 'monza', pace);
      c.classDist = target;
      c.finished = true;
      this.finishCount++;
    }
    this.winnerTime = Math.min(...this.cars.filter((c) => c.finished).map((c) => c.finishTime));
    this.stewards.update(); // unserved drive-throughs and stop-gos become time
    this.phase = 'complete';
    this.onEvent?.({ type: 'complete' });
  }

  private buildNeighbours(): void {
    const cars = this.cars, L = this.length;
    for (const c of cars) c.beginNeighbours();
    for (let i = 0; i < cars.length; i++) {
      const a = cars[i];
      for (let j = i + 1; j < cars.length; j++) {
        const b = cars[j];
        if (a.finished || b.finished || a.inPit || b.inPit) continue;
        let ds = (b.sim.s - a.sim.s) % L;
        if (ds > L / 2) ds -= L; else if (ds < -L / 2) ds += L;
        if (ds > 90 || ds < -90) continue;
        a.addNeighbour(ds, b.sim);
        b.addNeighbour(-ds, a.sim);
      }
    }
  }

  private updateOrder(): void {
    const o = this.order;
    // Insertion sort: order changes rarely, so this is ~O(n) per step.
    for (let i = 1; i < o.length; i++) {
      const c = o[i];
      let j = i - 1;
      while (j >= 0 && ahead(c, o[j])) { o[j + 1] = o[j]; j--; }
      o[j + 1] = c;
    }
    for (let i = 0; i < o.length; i++) {
      const c = o[i];
      if (c.position !== i + 1) {
        const before = c.position;
        c.position = i + 1;
        if (this.started && before > c.position && this.phase !== 'complete') this.onEvent?.({ type: 'overtake', car: c, position: c.position });
      }
    }
  }

  /** Time behind the leader (s) for a car, or NaN before it is known. */
  gapToLeader(c: RaceCar): number {
    if (c.finished && Number.isFinite(this.winnerTime)) return c.finishTime - this.winnerTime;
    if (c.classDist < 0) return Number.NaN;
    const f = c.classDist / 5, b = Math.floor(f);
    const t0 = this.leaderTrace[b], t1 = this.leaderTrace[b + 1];
    if (!Number.isFinite(t0)) return Number.NaN;
    // Interpolate inside the 5 m bin so cars close together still get distinct gaps.
    const t = Number.isFinite(t1) ? t0 + (t1 - t0) * (f - b) : t0;
    return Math.max(0, this.time - t);
  }

  /** Whole laps behind the leader. */
  lapsBehind(c: RaceCar): number {
    const leader = this.order[0];
    return Math.max(0, Math.floor((leader.classDist - c.classDist) / this.length + 1e-9));
  }

  /** Current race lap of a car (1-based, clamped to the race length). */
  /** The player's car is being driven by the pit guidance (on the pit road, auto pit on). */
  /** Is a tyre change compulsory in this race? By its length, unless the config says otherwise. */
  get stopRequired(): boolean { return this.config.stopRequired ?? stopRequired(this.config.laps); }

  autoPiloted(c: RaceCar): boolean {
    return c.isPlayer && !c.ai && this.config.autoPit !== false && !!c.stint?.active && !c.retired;
  }

  /** Physics steps this car may take in one (config.lightPhysics). */
  private stepsFor(c: RaceCar): number {
    if (!this.config.lightPhysics || c.isPlayer || !this.started || c.sim.stepCount % 2 !== 0) return 1;
    if (c.stint!.active || c.stint!.guiding || c.retired || c.finished || c.stuckTime > 0 || this.incidents.holds(c)) return 1;
    const a = c.sim.vehicle, b = this.player.sim.vehicle;
    return Math.hypot(a.x - b.x, a.y - b.y) > LIGHT_PHYSICS_RANGE ? 2 : 1;
  }

  /** Where between its last two states to draw a car, `alpha` of the way to the next step. */
  drawAt(c: RaceCar, alpha: number): number {
    return c.lastSteps === 2 ? (c.stepsAhead > 0 ? alpha : 1 + alpha) / 2 : alpha;
  }

  /** The player's car is steering itself to the pit entry (config.pitApproach); starts the approach when it is due. */
  approaching(c: RaceCar): boolean {
    const stint = c.stint, pit = c.sim.track.pit;
    if (!this.config.pitApproach || !c.isPlayer || c.ai || !stint || !pit || c.finished || c.retired) return false;
    if (!stint.guiding && !stint.active && this.started && this.control.pitOpen
      && (stint.service !== 'tyres' || this.lapOf(c) >= stint.boxLap)) {
      const d = pit.rel(c.sim.s), from = pit.def.entryS - PIT_APPROACH;
      // Not from off the road, and not so late that the turn would be sharp.
      if (d > from && d < from + 340 && Math.abs(c.sim.lateral) < pit.halfWidth + 1) stint.beginApproach(c.sim);
    }
    return stint.guiding;
  }

  /** Seconds a stop costs this car, from the pit lane's length and limit. */
  stopLoss(c: RaceCar): number {
    const pit = c.sim.track.pit;
    if (!pit) return 20;
    const lane = Math.abs(pit.def.exitS - pit.def.entryS);
    return pitLoss(lane, pit.def.speedKph, this.length, this.length / 65);
  }
  lapOf(c: RaceCar): number { return Math.min(this.config.laps, c.lapsDone + 1); }

  /** Fastest valid lap of the race so far. */
  fastestLap(): { car: RaceCar; time: number } | null {
    let best: { car: RaceCar; time: number } | null = null;
    for (const c of this.cars) {
      const t = c.sim.timing.bestLap;
      if (Number.isFinite(t) && (!best || t < best.time)) best = { car: c, time: t };
    }
    return best;
  }

  /** Final (or provisional) classification with points. */
  classification(): ClassifiedResult[] {
    const fl = this.fastestLap();
    const corrected = (c: RaceCar) => c.finishTime + c.timePenalty;
    const ordered = this.order.slice().sort((a,b) => Number(a.retired)-Number(b.retired) || b.lapsDone-a.lapsDone ||
      (a.finished && b.finished ? corrected(a)-corrected(b) : Number(b.finished)-Number(a.finished) || b.classDist-a.classDist));
    return ordered.map((c, i) => ({
      position: i + 1,
      car: c,
      finished: c.finished,
      laps: c.lapsDone,
      time: corrected(c),
      gap: c.finished && ordered[0].finished ? corrected(c)-corrected(ordered[0]) : this.gapToLeader(c),
      lapsBehind: this.lapsBehind(c),
      bestLap: c.sim.timing.bestLap,
      fastest: fl?.car === c,
      points: !c.retired && i < POINTS.length ? POINTS[i] : 0,
    }));
  }
}

export interface ClassifiedResult {
  position: number;
  car: RaceCar;
  finished: boolean;
  laps: number;
  time: number;
  gap: number;
  lapsBehind: number;
  bestLap: number;
  fastest: boolean;
  points: number;
}

export type RaceEvent =
  | { type: 'flag'; flag:Flag }
  | { type: 'penalty'; car:RaceCar; reason:string; kind:PenaltyKind; seconds:number }
  | { type: 'callout'; call: 'trackLimits' | 'engine' | 'puncture' | 'debris' | 'crash'; car: RaceCar; sector?: number; left?: number }
  | { type: 'investigation'; car:RaceCar; reason:string }
  | { type: 'warning'; car:RaceCar; reason:string; left:number }
  | { type: 'noaction'; cars:[RaceCar, RaceCar] }
  | { type: 'served'; car:RaceCar; kind:'drivethrough'|'stopgo' }
  | { type: 'formation'; stage: FormationStage }
  | { type: 'lightsOut' }
  | { type: 'chequered'; car: RaceCar }
  | { type: 'finish'; car: RaceCar }
  | { type: 'complete' }
  | { type: 'rejoin'; car: RaceCar }
  | { type: 'retire'; car: RaceCar }
  | { type: 'control'; text: string; car?: RaceCar; priority?: 'urgent' | 'normal' }
  | { type: 'overtake'; car: RaceCar; position: number };

/** True when a should be classified ahead of b. */
function ahead(a: RaceCar, b: RaceCar): boolean {
  if (a.classDist !== b.classDist) return a.classDist > b.classDist;
  if (a.finished && b.finished) return a.finishTime < b.finishTime;
  return a.gridSlot < b.gridSlot;
}

/** Is any wheel of the car on track (for HUD/flags). */
export function onTrack(c: RaceCar): boolean {
  return c.sim.vehicle.wheels.some((w) => w.surface.surface === SurfaceId.Asphalt || w.surface.surface === SurfaceId.Kerb);
}

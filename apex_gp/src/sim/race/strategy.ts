import { Rng } from '../math/rng';
import { SERVICE_TIME, SLICKS, SLICK_GRIP, alternate, stopRequired, tyreLife, wearLoss, type Compound, type Slick } from './stint';
import type { Race, RaceCar } from './race';

/**
 * Race strategy for the AI cars: a planned one-stop from the tyre model, and live decisions on top
 * of it (undercut, cover, overcut, a cheap stop under caution). Everything here is deterministic for
 * a seed: the only randomness is a seeded Rng, and cars are visited in a fixed order.
 *
 * The tyre model is the one in Stint: soft is 7 % grip up at first and gone after about half a race,
 * hard lasts the distance, grip falls with the square of wear and then off a cliff near the end of a set.
 */

/** Share of a lap time lost per unit of grip lost (0.55: one percent of grip costs about half a percent of lap time). */
const LAP_PER_GRIP = 0.55;
const wearPerLap = (c: Slick, laps: number) => 1 / tyreLife(c, laps);
const fresh = (c: Slick) => SLICK_GRIP[c];
const gripAt = (c: Slick, wear: number) => fresh(c) - wearLoss(wear);

/** Seconds a stop costs: the lane at the limiter instead of racing speed, the stand-still and braking in and out. */
export function pitLoss(laneLength: number, limitKph: number, lapLength: number, baseLap: number): number {
  const vLane = limitKph / 3.6, vRace = lapLength / baseLap;
  return Math.max(8, laneLength * (1 / vLane - 1 / vRace) + SERVICE_TIME + 4);
}

/** Time lost (+) or gained (-) against a lap on grip 1.0 over `n` laps on one set that starts at `wear0`. */
export function stintLoss(c: Slick, wear0: number, n: number, laps: number, baseLap: number): number {
  let loss = 0;
  for (let i = 0; i < n; i++) loss += LAP_PER_GRIP * (1 - gripAt(c, wear0 + wearPerLap(c, laps) * (i + 0.5))) * baseLap;
  return loss;
}

export interface Plan { start: Slick; boxLap: number; next: Slick; cost: number }

/** The fastest one-stop for a start compound: the lap on which to box (the car boxes once `lapOf >= boxLap`). */
export function bestStop(start: Slick, laps: number, baseLap: number, loss: number): Plan {
  const next = alternate(start);
  let best: Plan = { start, boxLap: 1, next, cost: Infinity };
  for (let n = 1; n <= Math.max(1, laps - 1); n++) {
    const cost = stintLoss(start, 0, n, laps, baseLap) + loss + stintLoss(next, 0, laps - n, laps, baseLap);
    if (cost < best.cost) best = { start, boxLap: n, next, cost };
  }
  return best;
}

/** Is running the whole race on one set of hards, where the rules allow it, quicker than the best stop? */
function noStopWins(oneStop: number, laps: number, baseLap: number, required: boolean): boolean {
  return !required && stintLoss('hard', 0, laps, laps, baseLap) <= oneStop;
}

/** How wide a spread of strategies the field uses (laps either side of the best stop). */
const SPREAD = 1;

/**
 * A planned stop for one AI car. The best start compound is the better of the two most of the time,
 * so the field splits between softs and hards without anyone doing something silly, and the stop lap
 * is the best one moved by up to one lap in either direction.
 */
export function planCar(rng: Rng, laps: number, baseLap: number, loss: number, required = stopRequired(laps)): Plan {
  const plans = (['soft', 'hard'] as Slick[]).map((s) => bestStop(s, laps, baseLap, loss));
  plans.sort((a, b) => a.cost - b.cost);
  if (noStopWins(plans[0].cost, laps, baseLap, required)) {
    // Most run to the flag; a few still take the softs and stop, more of them the less it costs.
    const cost = stintLoss('hard', 0, laps, laps, baseLap), behind = plans[0].cost - cost;
    if (rng.next() >= Math.min(0.5, 0.15 + 0.4 / (1 + behind / 4))) return { start: 'hard', boxLap: Infinity, next: 'soft', cost };
  }
  const gap = plans[1].cost - plans[0].cost;
  // The worse compound is still chosen sometimes; the closer the two are, the more often.
  const pick = rng.next() < Math.min(0.5, 0.15 + 0.4 / (1 + gap / 4)) ? plans[1] : plans[0];
  const shift = Math.round(rng.range(-SPREAD, SPREAD));
  const boxLap = Math.max(1, Math.min(laps - 1, pick.boxLap + shift));
  return { ...pick, boxLap };
}

/** The suggested box lap for the player's own start compound. */
export function suggestBoxLap(start: Slick, laps: number, baseLap: number, loss: number, required = stopRequired(laps)): number {
  const plan = bestStop(start, laps, baseLap, loss);
  return start === 'hard' && noStopWins(plan.cost, laps, baseLap, required) ? Infinity : plan.boxLap;
}

export type Reason = 'cheap stop' | 'undercut' | 'cover' | 'overcut';

/** A seconds gap to the car in front (+) or behind (-), or Infinity. */
export function timeGap(from: RaceCar, other: RaceCar | undefined, ahead: boolean): number {
  if (!other) return Infinity;
  const ds = ahead ? other.classDist - from.classDist : from.classDist - other.classDist;
  return ds / Math.max(25, from.sim.vehicle.speed);
}

export interface Situation {
  lap: number; laps: number; boxLap: number; wear: number; stops: number;
  /** Green, or a VSC / safety car with the pit lane open. */
  caution: boolean;
  gapAhead: number; aheadStops: number; aheadInPit: boolean;
  gapBehind: number; behindJustPitted: boolean;
  /** Overcut extensions already used. */
  extended: number;
}

/**
 * What an AI car that has not stopped yet should do now, given what is around it.
 *  'pit'   box this lap (and why)
 *  'stay'  leave the stop one lap later
 *  null    carry on with the plan
 */
export function decide(s: Situation): { action: 'pit' | 'stay'; reason: Reason } | null {
  if (s.stops > 0 || s.lap >= s.laps) return null;
  const lastChance = s.lap >= s.laps - 1; // too late to gain anything
  // A VSC or safety car makes a stop cheap: take it once the tyres have some wear on them.
  if (s.caution && s.wear >= 0.25 && !lastChance) return { action: 'pit', reason: 'cheap stop' };
  const nearWindow = s.lap >= s.boxLap - 3 && s.lap >= 2;
  // Cover: the car behind has just stopped for fresh tyres, so answer before it comes out ahead.
  if (nearWindow && s.behindJustPitted && s.gapBehind < 3 && s.wear >= 0.3 && !lastChance) return { action: 'pit', reason: 'cover' };
  // Undercut: close behind a car that has not stopped, with tyres already worn: stop first.
  if (nearWindow && s.gapAhead < 2.2 && s.aheadStops === 0 && !s.aheadInPit && s.wear >= 0.4 && !lastChance) return { action: 'pit', reason: 'undercut' };
  // Overcut: due to stop, but in clean air on tyres with life left: stay out a lap.
  if (s.lap >= s.boxLap && s.extended < 2 && s.boxLap + 1 <= s.laps - 1 && s.wear < 0.55 && s.gapAhead > 3 && s.gapBehind > 1.5) return { action: 'stay', reason: 'overcut' };
  return null;
}

/** Wear above which a set is nearly gone (the engineer's "box this lap"). */
const WORN_OUT = 0.82;

export interface TyreAdvice { best: Compound; canStay: boolean }

/**
 * The engineer's answer to "which tyre from here?". `lapsLeft` is the laps a new set would run; `weather` is what
 * race control recommends for the water on the track ('soft' means dry). canStay: the set on the car reaches the flag.
 */
export function tyreAdvice(current: Compound, wear: number, lapsLeft: number, raceLaps: number, weather: Compound): TyreAdvice {
  const n = Math.max(1, lapsLeft);
  if (weather === 'intermediate' || weather === 'wet') return { best: weather, canStay: current === weather };
  // The faster slick of those that reach the flag (which is faster does not depend on the lap time, so any base lap
  // will do). If neither does, the one that lasts longer: a fast tyre that is gone before the end is no answer.
  const lasts = (c: Slick) => wearPerLap(c, raceLaps) * n <= WORN_OUT;
  const lasting = SLICKS.filter(lasts);
  const best: Slick = lasting.length
    ? lasting.reduce((a, b) => stintLoss(b, 0, n, raceLaps, 90) < stintLoss(a, 0, n, raceLaps, 90) ? b : a)
    : 'hard';
  const slick = current === 'soft' || current === 'medium' || current === 'hard';
  return { best, canStay: slick && wear + wearPerLap(current as Slick, raceLaps) * n <= WORN_OUT };
}

/** Live strategy decisions for the AI field. Run once per plan step. */
export class StrategyDirector {
  private readonly seen: number[] = [];
  private readonly pittedAt: number[] = [];
  private readonly extended: number[] = [];
  private readonly lastDecisionLap: number[] = [];
  /** Why each car boxed (for the log and for tests). */
  readonly reasons = new Map<number, Reason>();

  constructor(private readonly race: Race) {}

  update(): void {
    const r = this.race, order = r.order, t = r.time;
    if (!r.config.startingSlick || !r.started || r.config.showers) return;
    for (const c of r.cars) {
      const s = c.stint; if (!s) continue;
      if (s.stops !== (this.seen[c.index] ?? 0)) { this.seen[c.index] = s.stops; this.pittedAt[c.index] = t; }
    }
    // A VSC that is going to become a safety car closes the lane, so only a settled caution counts.
    const caution = r.control.pitOpen && (r.control.flag === 'safety' || (r.control.flag === 'vsc' && !r.control.severe));
    for (const c of r.cars) {
      const s = c.stint;
      if (!c.ai || !s || s.guiding || s.active || c.retired || c.finished || s.service !== 'tyres') continue;
      if (!Number.isFinite(s.boxLap)) continue; // running to the flag on this set
      const lap = r.lapOf(c);
      if (this.lastDecisionLap[c.index] === lap && !caution) continue;
      this.lastDecisionLap[c.index] = lap;
      const i = c.position - 1;
      const ahead = order[i - 1], behind = order[i + 1];
      const decision = decide({
        lap, laps: r.config.laps, boxLap: s.boxLap, wear: s.wear, stops: s.stops, caution,
        gapAhead: timeGap(c, ahead, true), aheadStops: ahead?.stint?.stops ?? 0, aheadInPit: !!ahead?.inPit,
        gapBehind: timeGap(c, behind, false),
        behindJustPitted: !!behind && t - (this.pittedAt[behind.index] ?? -Infinity) < 40 && (behind.stint?.stops ?? 0) > 0,
        extended: this.extended[c.index] ?? 0,
      });
      if (!decision) continue;
      if (decision.action === 'pit') { s.boxLap = Math.min(s.boxLap, lap); this.reasons.set(c.index, decision.reason); }
      else { s.boxLap = Math.max(s.boxLap, lap + 1); this.extended[c.index] = (this.extended[c.index] ?? 0) + 1; }
    }
  }
}

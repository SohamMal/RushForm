/**
 * Pit lane geometry, as data on the track (TrackDefinition.pit).
 *
 * Everything is in track coordinates: `d` is the signed distance along the track from the start/finish
 * line (negative before it) and `right` is the distance to the right of the centreline (m). Layout from
 * the track outwards on the right-hand side:
 *
 *   track edge | grass | pit wall | fast lane | working lane (stop boxes) | garage fronts
 *
 * The entry road leaves the track at `entryS`, reaches the fast lane after `blend` metres, runs
 * behind the pit wall, and the exit road mirrors it back to the track at `exitS`. The speed limit
 * applies between the two limiter lines, a short distance inside entry and exit.
 *
 * No three.js here: the simulation (surface, walls, rules, AI) and the renderer both read this.
 */
export interface PitDefinition {
  /** Where the entry road leaves the track edge (m from the start/finish line; may be negative). */
  entryS: number;
  /** Where the exit road rejoins the track edge. */
  exitS: number;
  /** Pit wall centre line, metres right of the track centreline. */
  wallRight: number;
  /** Fast lane width (m), next to the pit wall. */
  fastLane: number;
  /** Working lane width (m), in front of the garages. Cars stop in the middle of it. */
  workLane: number;
  /** Number of team boxes, spacing between box centres and the position of the first one (d). */
  boxCount: number;
  boxSpacing: number;
  firstBoxS: number;
  /** Pit lane speed limit (km/h). */
  speedKph: number;
  /** Length (m) over which entry and exit roads move between the track edge and the fast lane. Default 90. */
  blend?: number;
}

export const PIT_WALL_THICKNESS = 0.8;
/** Half width (m) of the entry and exit roads. */
export const PIT_ROAD_HALF = 4.4;
/** Distance (m) from the road ends to the painted speed limit lines. */
export const PIT_LIMITER_MARGIN = 25;

const smooth = (t: number) => { const x = t < 0 ? 0 : t > 1 ? 1 : t; return x * x * (3 - 2 * x); };

export type PitArea = 'none' | 'entry' | 'lane' | 'exit';

export class PitLane {
  readonly def: PitDefinition;
  readonly speed: number;
  readonly blend: number;
  readonly wallS0: number;
  readonly wallS1: number;
  readonly limiterS0: number;
  readonly limiterS1: number;
  readonly fastRight: number;
  readonly workRight: number;
  readonly garageRight: number;
  /** The track edge (m right of the centreline) where the entry and exit roads meet the track. */
  readonly edgeRight: number;

  constructor(def: PitDefinition, readonly length: number, readonly halfWidth: number, readonly barrier: number) {
    this.def = def;
    this.speed = def.speedKph / 3.6;
    this.blend = def.blend ?? 90;
    this.wallS0 = def.entryS + this.blend;
    this.wallS1 = def.exitS - this.blend;
    this.limiterS0 = def.entryS + PIT_LIMITER_MARGIN;
    this.limiterS1 = def.exitS - PIT_LIMITER_MARGIN;
    const inner = def.wallRight + PIT_WALL_THICKNESS / 2;
    this.fastRight = inner + def.fastLane / 2;
    this.workRight = inner + def.fastLane + def.workLane / 2;
    this.garageRight = inner + def.fastLane + def.workLane;
    this.edgeRight = halfWidth + 0.5;
  }

  /** Signed distance from the start/finish line for an arc length s in [0, length). */
  rel(s: number): number {
    const L = this.length;
    let d = s % L;
    if (d > L / 2) d -= L; else if (d < -L / 2) d += L;
    return d;
  }

  /** Right distance of the lane's driving line at d (0 away from the pit lane). */
  pathRight(d: number): number {
    const { entryS, exitS } = this.def;
    if (d < entryS || d > exitS) return 0;
    if (d < this.wallS0) return this.edgeRight + (this.fastRight - this.edgeRight) * smooth((d - entryS) / this.blend);
    if (d > this.wallS1) return this.edgeRight + (this.fastRight - this.edgeRight) * smooth((exitS - d) / this.blend);
    return this.fastRight;
  }

  /** The pit wall stands between these distances. */
  hasWall(d: number): boolean { return d >= this.wallS0 && d <= this.wallS1; }

  /** Where the outer barrier / garage fronts are at d (m right of the centreline). On narrow street circuits the garages stand outside the barrier line, so it widens there. */
  outerRight(d: number): number {
    const { entryS, exitS } = this.def;
    if (d < entryS || d > exitS) return this.barrier;
    const k = d < this.wallS0 ? smooth((d - entryS) / this.blend) : d > this.wallS1 ? smooth((exitS - d) / this.blend) : 1;
    return this.barrier + (this.garageRight - this.barrier) * k;
  }

  /** The paved strip [inner, outer] (m right of the centreline) at d, or null away from the pit lane. */
  roadRange(d: number): [number, number] | null {
    const { entryS, exitS, wallRight } = this.def;
    if (d < entryS || d > exitS) return null;
    if (this.hasWall(d)) return [wallRight + PIT_WALL_THICKNESS / 2, this.garageRight];
    const path = this.pathRight(d);
    return [Math.max(this.halfWidth - 0.3, path - PIT_ROAD_HALF), Math.min(path + PIT_ROAD_HALF, this.outerRight(d))];
  }

  /** Is the point on pit asphalt (as opposed to grass or track)? */
  paved(d: number, right: number): boolean {
    const r = this.roadRange(d);
    return r !== null && right >= r[0] && right <= r[1];
  }

  /** Is the car inside the speed-limited part of the pit lane? */
  area(d: number, right: number): PitArea {
    if (d < this.limiterS0 || d > this.limiterS1) return 'none';
    const onRoad = this.hasWall(d) ? right > this.def.wallRight :
      right > this.halfWidth + 0.8 && Math.abs(right - this.pathRight(d)) <= PIT_ROAD_HALF;
    if (!onRoad) return 'none';
    return d < this.wallS0 ? 'entry' : d > this.wallS1 ? 'exit' : 'lane';
  }

  /** Distance d of box k's centre. */
  boxS(k: number): number { return this.def.firstBoxS + k * this.def.boxSpacing; }
}

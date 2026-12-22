import { sampleClosedSpline, type SampledPath } from '../math/spline';
import { hashNoise } from '../math/rng';
import { SURFACES, SurfaceId, type GroundQuery, type SurfaceSample } from './surface';
import type { TrackDefinition } from './trackDefinition';
import { PitLane } from './pitLane';

/** Length (m) over which the paved run-off widens from nothing at each end of a run. */
export const RUNOFF_TAPER = 15;

/** Result of a nearest-centreline query. */
export interface TrackProjection {
  segment: number;
  /** Arc length (m) from the start/finish line, in [0, length). */
  s: number;
  /** Signed lateral offset (m, + = left of travel direction). */
  lateral: number;
  /** Unit left-normal of the centreline at the projection. */
  nx: number;
  ny: number;
}

export function createProjection(): TrackProjection {
  return { segment: 0, s: 0, lateral: 0, nx: 0, ny: 1 };
}

export interface Pose2D { x: number; y: number; heading: number }

/** Segments either side of the last answer that project() always compares. */
const NEAR = 4;

/**
 * Headless track model: sampled centreline, uniform-grid spatial index, surface query.
 * No three.js; the renderer builds meshes from this same data.
 */
export class TrackModel implements GroundQuery {
  readonly def: TrackDefinition;
  readonly path: SampledPath;
  readonly length: number;
  /** Per-sample kerb flags: bit0 = left kerb, bit1 = right kerb. */
  readonly kerbMask: Uint8Array;
  /** Per-sample gravel flags: bit0 = left, bit1 = right. */
  readonly gravelMask: Uint8Array;
  /** Per-sample paved run-off flags (kerb and no gravel): bit0 = left, bit1 = right. */
  readonly runoffMask: Uint8Array;
  /** Outer edge of the paved run-off at full width (m from the centreline); the kerb's outer edge when there is none. */
  readonly runoffOuter: number;
  /**
   * Per-sample outer edge of the paved run-off (m from the centreline), left [0] and right [1]. It
   * tapers from the kerb's outer edge at each end of a run up to `runoffOuter`, over RUNOFF_TAPER m
   * (less on short runs), so the strip fades in and out instead of ending square.
   */
  readonly runoffEdge: [Float32Array, Float32Array];
  /** Where gravel traps start (m from the centreline): behind the paved apron when the track has one. */
  readonly gravelInner: number;
  /** Pit lane geometry, if the track has one. */
  readonly pit: PitLane | null;
  private readonly cell: number;
  /** Longest centreline segment (m): how far a segment in a cell's bucket can reach past the cell. */
  private readonly maxSegLen: number;
  private readonly gx0: number;
  private readonly gy0: number;
  private readonly gw: number;
  private readonly gh: number;
  private readonly cellStart: Int32Array;
  private readonly cellItems: Int32Array;
  private readonly hints: Int32Array;
  /**
   * Per hint slot, from its last full search: x, y, the hint then, the segment the near ones are counted from, and
   * the least score any other segment could have had there. A score changes by no more than the distance moved, so
   * until the car has moved far enough for another segment to win, only the near ones need comparing.
   */
  private readonly seen: Float64Array;
  private readonly segmentCells: Int32Array;
  private readonly segmentDx: Float64Array;
  private readonly segmentDy: Float64Array;
  private readonly segmentLengthSquared: Float64Array;
  private readonly tmp = createProjection();
  private readonly proj = createProjection();

  constructor(def: TrackDefinition) {
    this.def = def;
    const path = sampleClosedSpline(def.controlPoints, def.sampleSpacing);
    this.path = path;
    this.length = path.length;
    this.pit = def.pit ? new PitLane(def.pit, path.length, def.width / 2, def.barrierOffset) : null;
    const n = path.count;

    // Kerbs on both sides wherever |curvature| exceeds the threshold, extended by `extend` metres.
    this.kerbMask = new Uint8Array(n);
    const ext = Math.round(def.kerb.extend / (this.length / n));
    for (let i = 0; i < n; i++) {
      if (Math.abs(path.curvature[i]) >= def.kerb.minCurvature) {
        for (let k = -ext; k <= ext; k++) this.kerbMask[(i + k + n) % n] = 3;
      }
    }
    this.gravelMask = new Uint8Array(n);
    for (const z of def.gravelZones) {
      const bits = z.side === 'left' ? 1 : z.side === 'right' ? 2 : 3;
      for (let i = 0; i < n; i++) {
        const s = this.sampleS(i);
        const inside = z.from <= z.to ? s >= z.from && s <= z.to : s >= z.from || s <= z.to;
        if (inside) this.gravelMask[i] |= bits;
      }
    }
    const kerbOuter = def.width / 2 + def.kerb.width;
    const apron = Math.max(0, Math.min(def.gravelApron ?? 0, def.barrierOffset - 4 - kerbOuter));
    this.gravelInner = apron > 0 ? kerbOuter + apron : def.width / 2 + 0.4;
    // Paved run-off: behind kerbs that have no gravel trap, plus the apron in front of every trap.
    this.runoffMask = new Uint8Array(n);
    for (let i = 0; i < n; i++) this.runoffMask[i] = (this.kerbMask[i] & ~this.gravelMask[i]) | (apron > 0 ? this.gravelMask[i] : 0);
    this.runoffOuter = kerbOuter + Math.max(0, Math.min(def.pavedRunoff ?? 5, def.barrierOffset - 1.5 - kerbOuter));
    this.runoffEdge = [new Float32Array(n), new Float32Array(n)];
    const seg = this.length / n, full = this.runoffOuter - kerbOuter;
    for (const [k, bit] of [[0, 1], [1, 2]] as const) {
      const edge = this.runoffEdge[k], apronAt = (i: number) => apron > 0 && (this.gravelMask[(i + n) % n] & bit) !== 0;
      edge.fill(kerbOuter);
      for (let i = 0; i < n; i++) if (apronAt(i)) edge[i] = this.gravelInner;
      const plain = (i: number) => (this.kerbMask[i] & bit) !== 0 && !(this.gravelMask[i] & bit);
      let start = -1;
      for (let i = 0; i < n; i++) if (!plain(i)) { start = i; break; }
      if (start < 0) { edge.fill(this.runoffOuter); continue; } // run-off all the way round
      // Walk once round from a sample without plain run-off; taper each run by distance to its nearer
      // free end. An end that runs into a gravel apron is not tapered: the strip carries on as the apron.
      let runStart = -1;
      for (let j = 1; j <= n; j++) {
        const i = (start + j) % n, on = plain(i);
        if (on && runStart < 0) runStart = j;
        if (!on && runStart >= 0) {
          const len = j - runStart, taper = Math.min(RUNOFF_TAPER, len * seg * 0.35);
          const openA = apronAt(start + runStart - 1), openB = apronAt(start + j);
          for (let q = 0; q < len; q++) {
            const d = (Math.min(openA ? Infinity : q, openB ? Infinity : len - 1 - q) + 0.5) * seg;
            edge[(start + runStart + q) % n] = kerbOuter + full * Math.min(1, d / taper);
          }
          runStart = -1;
        }
      }
    }

    // Uniform grid over segments. Cell size >= barrier reach so a 3x3 lookup covers any point inside the barriers.
    this.cell = Math.max(16, def.barrierOffset * 1.25);
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (let i = 0; i < n; i++) {
      minX = Math.min(minX, path.x[i]); maxX = Math.max(maxX, path.x[i]);
      minY = Math.min(minY, path.y[i]); maxY = Math.max(maxY, path.y[i]);
    }
    const pad = def.barrierOffset + this.cell;
    this.gx0 = minX - pad; this.gy0 = minY - pad;
    this.gw = Math.ceil((maxX - minX + 2 * pad) / this.cell);
    this.gh = Math.ceil((maxY - minY + 2 * pad) / this.cell);
    this.segmentCells = new Int32Array(n*4);
    this.segmentDx = new Float64Array(n);
    this.segmentDy = new Float64Array(n);
    this.segmentLengthSquared = new Float64Array(n);
    const buckets: number[][] = Array.from({ length: this.gw * this.gh }, () => []);
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      const ax = Math.min(path.x[i], path.x[j]), bx = Math.max(path.x[i], path.x[j]);
      const ay = Math.min(path.y[i], path.y[j]), by = Math.max(path.y[i], path.y[j]);
      const c0 = Math.floor((ax - this.gx0) / this.cell), c1 = Math.floor((bx - this.gx0) / this.cell);
      const r0 = Math.floor((ay - this.gy0) / this.cell), r1 = Math.floor((by - this.gy0) / this.cell);
      const dx = path.x[j] - path.x[i], dy = path.y[j] - path.y[i];
      this.segmentDx[i] = dx; this.segmentDy[i] = dy;
      this.segmentLengthSquared[i] = dx*dx + dy*dy || 1e-9;
      const base = 4*i;
      this.segmentCells[base] = c0; this.segmentCells[base+1] = c1;
      this.segmentCells[base+2] = r0; this.segmentCells[base+3] = r1;
      for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) buckets[r * this.gw + c].push(i);
    }
    let maxSeg = 0;
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      maxSeg = Math.max(maxSeg, Math.hypot(path.x[j] - path.x[i], path.y[j] - path.y[i]));
    }
    this.maxSegLen = maxSeg + 0.01;
    this.cellStart = new Int32Array(buckets.length + 1);
    let total = 0;
    for (let b = 0; b < buckets.length; b++) { this.cellStart[b] = total; total += buckets[b].length; }
    this.cellStart[buckets.length] = total;
    this.cellItems = new Int32Array(total);
    let k = 0;
    for (const b of buckets) for (const it of b) this.cellItems[k++] = it;
    this.hints = new Int32Array(64).fill(-1);
    this.seen = new Float64Array(64 * 5).fill(-Infinity);
  }

  /**
   * A second view of this track for another car: shares all geometry and the spatial index, but has
   * its own projection hint cache and scratch objects (those are per-car state).
   */
  fork(): TrackModel {
    const t = Object.create(TrackModel.prototype) as TrackModel;
    Object.assign(t, this);
    const w = t as unknown as { hints: Int32Array; seen: Float64Array; tmp: TrackProjection; proj: TrackProjection };
    w.hints = new Int32Array(this.hints.length).fill(-1);
    w.seen = new Float64Array(this.seen.length).fill(-Infinity);
    w.tmp = createProjection();
    w.proj = createProjection();
    return t;
  }

  get segmentLength(): number { return this.length / this.path.count; }

  /** Arc length of sample i measured from the start/finish line. */
  sampleS(i: number): number {
    return this.wrapS(this.path.s[i] - this.def.startFinishS);
  }

  wrapS(s: number): number {
    const L = this.length;
    s %= L;
    return s < 0 ? s + L : s;
  }

  /** Signed shortest arc-length difference (b - a) in (-L/2, L/2]. */
  deltaS(a: number, b: number): number {
    const L = this.length;
    let d = (b - a) % L;
    if (d > L / 2) d -= L; else if (d <= -L / 2) d += L;
    return d;
  }

  resetHints(): void { this.hints.fill(-1); }

  /** Start hint slot `to` from slot `from`'s last answer (for a probe that skipped its own projections). */
  copyHint(from: number, to: number): void { this.hints[to] = this.hints[from]; }

  private projectOnSegment(i: number, x: number, y: number, out: TrackProjection): number {
    const p = this.path;
    const ax = p.x[i], ay = p.y[i];
    const dx = this.segmentDx[i], dy = this.segmentDy[i];
    const len2 = this.segmentLengthSquared[i];
    let u = ((x - ax) * dx + (y - ay) * dy) / len2;
    u = u < 0 ? 0 : u > 1 ? 1 : u;
    const ex = x - (ax + u * dx), ey = y - (ay + u * dy);
    const len = Math.sqrt(len2);
    out.segment = i;
    out.nx = -dy / len; out.ny = dx / len;
    out.lateral = ex * out.nx + ey * out.ny;
    out.s = this.wrapS(p.s[i] + u * len - this.def.startFinishS);
    return ex * ex + ey * ey;
  }

  /** Squared distance from (x, y) to segment i: the same arithmetic as projectOnSegment, without the outputs. */
  private segDist2(i: number, x: number, y: number): number {
    const p = this.path;
    const ax = p.x[i], ay = p.y[i];
    const dx = this.segmentDx[i], dy = this.segmentDy[i];
    const len2 = this.segmentLengthSquared[i];
    let u = ((x - ax) * dx + (y - ay) * dy) / len2;
    u = u < 0 ? 0 : u > 1 ? 1 : u;
    const ex = x - (ax + u * dx), ey = y - (ay + u * dy);
    return ex * ex + ey * ey;
  }

  /**
   * Nearest point on the centreline via the grid (3x3 cells). With a hint slot, candidates
   * far (in arc length) from the previous answer get a small distance penalty, so parallel
   * sections inside the search radius cannot cause a jump. Wraparound is handled on index.
   */
  project(x: number, y: number, out: TrackProjection, slot = -1): TrackProjection {
    const c = Math.floor((x - this.gx0) / this.cell), r = Math.floor((y - this.gy0) / this.cell);
    let best = Infinity, bestSeg = -1;
    const hint = slot >= 0 ? this.hints[slot] : -1;
    const n = this.path.count;
    const segLen = this.length / n;
    // Candidates are compared by distance only; the full projection is computed once, for the winner.
    if (c >= 0 && r >= 0 && c < this.gw && r < this.gh) {
      const items = this.cellItems, start = this.cellStart, half = n / 2, cell = this.cell;
      const r0 = Math.max(0, r - 1), r1 = Math.min(this.gh - 1, r + 1);
      const c0 = Math.max(0, c - 1), c1 = Math.min(this.gw - 1, c + 1);
      const seen = this.seen, at = slot * 5;
      if (hint >= 0 && seen[at + 4] > 0) {
        const mx = x - seen[at], my = y - seen[at + 1], mid = seen[at + 3];
        let dh = Math.abs(hint - seen[at + 2]);
        if (dh > half) dh = n - dh;
        const others = seen[at + 4] - Math.sqrt(mx * mx + my * my) - dh * segLen * 0.01 - 1e-6;
        if (others > 0) {
          let near = Infinity, nearSeg = -1, tie = false;
          for (let o = -NEAR; o <= NEAR; o++) {
            const seg = (mid + o + n) % n, base = seg * 4, bounds = this.segmentCells;
            if (bounds[base + 1] < c0 || bounds[base] > c1 || bounds[base + 3] < r0 || bounds[base + 2] > r1) continue;
            let di = Math.abs(seg - hint);
            if (di > half) di = n - di;
            let d = Math.sqrt(this.segDist2(seg, x, y));
            d += di * segLen * 0.01;
            if (d < near) { near = d; nearSeg = seg; tie = false; } else if (d === near) tie = true;
          }
          // An exact tie is settled by cell order, which only the full search knows.
          if (near < others && !tie) {
            this.projectOnSegment(nearSeg, x, y, out);
            this.hints[slot] = nearSeg;
            return out;
          }
        }
      }
      // Upper bound on the answer from the segments around the hint that are among the candidates.
      // A cell whose every segment must be farther than that cannot hold the answer and is skipped.
      // The winner and the tie order (first in cell order) are the same as scanning every cell.
      let bound = Infinity;
      if (hint >= 0) {
        for (let o = -2; o <= 2; o++) {
          const seg = (hint + o + n) % n, base = seg*4, bounds = this.segmentCells;
          if (bounds[base+1] < c0 || bounds[base] > c1 || bounds[base+3] < r0 || bounds[base+2] > r1) continue;
          let di = Math.abs(seg - hint);
          if (di > half) di = n - di;
          const d = Math.sqrt(this.segDist2(seg, x, y)) + di * segLen * 0.01;
          if (d < bound) bound = d;
        }
        bound += 1e-6;
      }
      // Look a little wider than the answer needs, so that the result stays usable while the car moves on.
      const wide = bound + NEAR * segLen;
      // Everything outside the cells searched is at least this far away.
      let others = cell;
      const reach = this.maxSegLen;
      for (let rr = r0; rr <= r1; rr++) {
        for (let cc = c0; cc <= c1; cc++) {
          if (bound < Infinity) {
            // Every segment in this cell's bucket lies within `reach` of the cell's box.
            const bx0 = this.gx0 + cc * cell - reach, bx1 = bx0 + cell + 2 * reach;
            const by0 = this.gy0 + rr * cell - reach, by1 = by0 + cell + 2 * reach;
            const ox = x < bx0 ? bx0 - x : x > bx1 ? x - bx1 : 0, oy = y < by0 ? by0 - y : y > by1 ? y - by1 : 0;
            if (ox * ox + oy * oy > wide * wide) { others = Math.min(others, wide); continue; }
          }
          const b = rr * this.gw + cc;
          for (let k = start[b], kEnd = start[b + 1]; k < kEnd; k++) {
            const seg = items[k];
            let d = Math.sqrt(this.segDist2(seg, x, y));
            if (hint >= 0) {
              let di = Math.abs(seg - hint);
              if (di > half) di = n - di;
              d += di * segLen * 0.01; // 1 m penalty per 100 m of arc-length jump
            }
            if (d < best) { best = d; bestSeg = seg; }
            if (hint >= 0 && d < others) {
              let off = Math.abs(seg - hint);
              if (off > half) off = n - off;
              if (off > NEAR) others = d;
            }
          }
        }
      }
      if (hint >= 0) { seen[at] = x; seen[at + 1] = y; seen[at + 2] = hint; seen[at + 3] = hint; seen[at + 4] = others; }
    }
    if (bestSeg < 0) {
      // Outside the indexed area (e.g. a probe thrown far off the map): brute force.
      for (let i = 0; i < n; i++) {
        const d = this.segDist2(i, x, y);
        if (d < best) { best = d; bestSeg = i; }
      }
    }
    this.projectOnSegment(bestSeg, x, y, out);
    if (slot >= 0) this.hints[slot] = bestSeg;
    return out;
  }

  /** Surface classification for a projection. */
  surfaceAt(segment: number, lateral: number): SurfaceId {
    const half = this.def.width / 2;
    const a = Math.abs(lateral);
    if (a <= half) return SurfaceId.Asphalt;
    const bit = lateral > 0 ? 1 : 2;
    if (a <= half + this.def.kerb.width && (this.kerbMask[segment] & bit)) return SurfaceId.Kerb;
    if (a <= half + 0.4) return SurfaceId.Asphalt; // painted edge band / tarmac lip
    if (a <= this.runoffEdge[bit - 1][segment] && (this.runoffMask[segment] & bit)) return SurfaceId.Runoff;
    if (this.gravelMask[segment] & bit) return SurfaceId.Gravel;
    return this.def.runoffSurface === 'gravel' ? SurfaceId.Gravel : this.def.runoffSurface === 'asphalt' ? SurfaceId.Asphalt : SurfaceId.Grass;
  }

  sample(x: number, y: number, slot: number, out: SurfaceSample): void {
    const pr = this.project(x, y, this.proj, slot);
    const pitPavement = this.pit !== null && pr.lateral < -this.def.width / 2 && this.pit.paved(this.pit.rel(pr.s), -pr.lateral);
    const id = pitPavement ? SurfaceId.Asphalt : this.surfaceAt(pr.segment, pr.lateral);
    const props = SURFACES[id];
    out.surface = id;
    out.grip = props.grip;
    out.rollingResistance = props.rollingResistance;
    out.s = pr.s;
    out.lateral = pr.lateral;
    // Road-height input: kerbs are a 0.5 m pitch ridge pattern; loose surfaces use deterministic hash noise.
    let h = 0;
    if (props.roughness > 0) {
      if (id === SurfaceId.Kerb) {
        const ph = (pr.s / 0.5) % 1;
        h = props.roughness * (ph < 0.5 ? ph * 2 : 2 - ph * 2);
      } else {
        h = props.roughness * 0.5 * (1 + hashNoise(Math.floor(pr.s * 3) * 7919 + Math.floor(pr.lateral * 3)));
      }
    }
    out.height = h;
  }

  /** World pose at arc length s (from the start/finish line), offset laterally (+ = left). */
  poseAt(s: number, lateral = 0): Pose2D {
    const p = this.path, n = p.count;
    const raw = this.wrapS(s + this.def.startFinishS);
    const f = (raw / this.length) * n;
    const i = Math.floor(f) % n, j = (i + 1) % n, u = f - Math.floor(f);
    const x = p.x[i] + (p.x[j] - p.x[i]) * u, y = p.y[i] + (p.y[j] - p.y[i]) * u;
    let tx = p.tx[i] + (p.tx[j] - p.tx[i]) * u, ty = p.ty[i] + (p.ty[j] - p.ty[i]) * u;
    const l = Math.hypot(tx, ty) || 1;
    tx /= l; ty /= l;
    return { x: x - ty * lateral, y: y + tx * lateral, heading: Math.atan2(ty, tx) };
  }
}

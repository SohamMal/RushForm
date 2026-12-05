import * as THREE from 'three';
import { createProjection, type TrackModel } from '../../sim/track/trackModel';

/** A point of a cross-section profile: distance from the centreline on one side (m, outward), height (m), texture v. */
export interface ProfilePt { lat: number; y: number; v: number }

/**
 * Builds geometry by sweeping a cross-section profile along the track centreline, so walls, fences,
 * stands and buildings follow the circuit exactly (including curves) and line up with the physics
 * barrier offset. Every quad gets its own vertices, so normals are flat per face, and every face is
 * wound to point towards the track or upwards. Text textures read correctly from the track side.
 */
export class SweepBuilder {
  private readonly pos: number[] = [];
  private readonly uv: number[] = [];
  private readonly idx: number[] = [];

  constructor(private readonly track: TrackModel) {}

  get empty(): boolean { return this.idx.length === 0; }

  /**
   * Sweep `prof` from arc length s0 to s1 on `side` (+1 = left, -1 = right).
   * u = ±s / uLen (sign chosen so text reads left-to-right when seen from the track).
   */
  add(s0: number, s1: number, side: 1 | -1, prof: ProfilePt[], uLen: number, step = 2, clip = false): this {
    const t = this.track;
    const steps = Math.max(1, Math.ceil((s1 - s0) / step));
    const keep = clip ? this.validSteps(s0, s1, steps, side, Math.max(...prof.map((q) => q.lat))) : null;
    for (let a = 0; a < prof.length - 1; a++) {
      const pa = prof[a], pb = prof[a + 1];
      const dl = pb.lat - pa.lat, dy = pb.y - pa.y;
      for (let k = 0; k < steps; k++) {
        if (keep && !keep[k]) continue;
        const sa = s0 + ((s1 - s0) * k) / steps, sb = s0 + ((s1 - s0) * (k + 1)) / steps;
        const A0 = t.poseAt(sa, side * pa.lat), A1 = t.poseAt(sb, side * pa.lat);
        const B0 = t.poseAt(sa, side * pb.lat), B1 = t.poseAt(sb, side * pb.lat);
        const base = this.pos.length / 3;
        this.pos.push(A0.x, pa.y, -A0.y, A1.x, pa.y, -A1.y, B0.x, pb.y, -B0.y, B1.x, pb.y, -B1.y);
        const ua = (side * sa) / uLen, ub = (side * sb) / uLen;
        this.uv.push(ua, pa.v, ub, pa.v, ua, pb.v, ub, pb.v);
        this.pushQuad(base, A0, A1, B0, pa.y, pb.y, dl, dy, side);
      }
    }
    return this;
  }

  /**
   * On the inside of a corner tighter than the offset, the offset curve folds back over itself.
   * A step is valid when both ends really lie `lat` from the nearest part of the circuit.
   */
  private validSteps(s0: number, s1: number, steps: number, side: 1 | -1, lat: number): Uint8Array {
    const ok = new Uint8Array(steps + 1), pr = createProjection();
    for (let k = 0; k <= steps; k++) {
      const p = this.track.poseAt(s0 + ((s1 - s0) * k) / steps, side * lat);
      this.track.project(p.x, p.y, pr);
      ok[k] = Math.abs(pr.lateral) > lat - 0.75 ? 1 : 0;
    }
    const keep = new Uint8Array(steps);
    for (let k = 0; k < steps; k++) keep[k] = ok[k] & ok[k + 1];
    return keep;
  }

  /** Flat end cap: the closed profile polygon at arc length s, fanned from point `fan` (must see the whole polygon). */
  cap(s: number, side: 1 | -1, poly: [number, number][], fan: [number, number]): this {
    const t = this.track;
    const base = this.pos.length / 3;
    const f = t.poseAt(s, side * fan[0]);
    this.pos.push(f.x, fan[1], -f.y); this.uv.push(0, 0);
    for (const [lat, y] of poly) {
      const p = t.poseAt(s, side * lat);
      this.pos.push(p.x, y, -p.y); this.uv.push(lat * 0.1, y * 0.1);
    }
    for (let i = 0; i < poly.length - 1; i++) this.idx.push(base, base + 1 + i, base + 2 + i);
    return this;
  }

  private pushQuad(base: number, A0: { x: number; y: number; heading: number }, A1: { x: number; y: number }, B0: { x: number; y: number },
    ya: number, yb: number, dl: number, dy: number, side: number): void {
    // Wanted normal: towards the track (or up) — horizontal part -dy along the outward normal, vertical part +dl.
    const nx = -Math.sin(A0.heading) * side, nz = -Math.cos(A0.heading) * side; // outward normal in three.js coords
    const wx = -dy * nx, wy = dl, wz = -dy * nz;
    // Normal of triangle (A0, B0, A1) in three.js coords (x, y, -trackY).
    const e1x = B0.x - A0.x, e1y = yb - ya, e1z = -(B0.y - A0.y);
    const e2x = A1.x - A0.x, e2y = 0, e2z = -(A1.y - A0.y);
    const cx = e1y * e2z - e1z * e2y, cy = e1z * e2x - e1x * e2z, cz = e1x * e2y - e1y * e2x;
    if (cx * wx + cy * wy + cz * wz >= 0) this.idx.push(base, base + 2, base + 1, base + 1, base + 2, base + 3);
    else this.idx.push(base, base + 1, base + 2, base + 1, base + 3, base + 2);
  }

  build(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setIndex(this.idx);
    g.computeVertexNormals();
    g.computeBoundingSphere();
    return g;
  }
}

/** Contiguous [s0, s1] runs (s from the start line, s1 may exceed the lap length) where mask[i] & bit. */
export function maskRuns(track: TrackModel, mask: Uint8Array, bit: number): [number, number][] {
  const n = mask.length, seg = track.segmentLength;
  let start = -1;
  for (let i = 0; i < n; i++) if (!(mask[i] & bit)) { start = i; break; }
  if (start < 0) return [[0, track.length]];
  const runs: [number, number][] = [];
  let runStart = -1;
  for (let k = 1; k <= n; k++) {
    const i = (start + k) % n, on = (mask[i] & bit) !== 0;
    if (on && runStart < 0) runStart = i;
    if (!on && runStart >= 0) {
      const len = ((i - runStart + n) % n) * seg, s0 = track.sampleS(runStart);
      runs.push([s0, s0 + len]);
      runStart = -1;
    }
  }
  return runs;
}

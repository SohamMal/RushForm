import * as THREE from 'three';
import type { TrackModel } from '../../sim/track/trackModel';
import { PIT_WALL_THICKNESS, type PitLane } from '../../sim/track/pitLane';
import { SweepBuilder } from './sweep';
import { garageTexture, wallTexture } from './trackTextures';
import type { Footprint } from './scenery';
import type { AoRun } from './groundAO';

/** Wall heights (m): the pit wall and the outer wall along the entry and exit roads. */
const PIT_WALL_H = 1.1, OUTER_WALL_H = 1.25;
/** Garage building: front height, overhang over the working lane, and depth behind the front. */
const GARAGE_H = 7.5, GARAGE_DEPTH = 18;

/** Flat or vertical strips whose lateral position changes along the track (the entry and exit roads). */
class Strips {
  private readonly pos: number[] = [];
  private readonly uv: number[] = [];
  private readonly idx: number[] = [];
  constructor(private readonly track: TrackModel) {}

  private point(d: number, right: number, y: number, u: number, v: number): number {
    const L = this.track.length, p = this.track.poseAt(((d % L) + L) % L, -right);
    this.pos.push(p.x, y, -p.y); this.uv.push(u, v);
    return this.pos.length / 3 - 1;
  }

  /** A strip lying on the ground between two lateral functions. */
  flat(d0: number, d1: number, inner: (d: number) => number, outer: (d: number) => number, y: number, uLen: number, step = 2): this {
    const steps = Math.max(1, Math.ceil((d1 - d0) / step));
    for (let k = 0; k < steps; k++) {
      const a = d0 + ((d1 - d0) * k) / steps, b = d0 + ((d1 - d0) * (k + 1)) / steps;
      const i0 = this.point(a, inner(a), y, -a / uLen, 0), i1 = this.point(b, inner(b), y, -b / uLen, 0);
      const o0 = this.point(a, outer(a), y, -a / uLen, 1), o1 = this.point(b, outer(b), y, -b / uLen, 1);
      this.quad(i0, i1, o0, o1, true);
    }
    return this;
  }

  /** A vertical strip (wall face) from the ground to `h`, following the lateral function. */
  wall(d0: number, d1: number, right: (d: number) => number, h: number, uLen: number, step = 2): this {
    const steps = Math.max(1, Math.ceil((d1 - d0) / step));
    for (let k = 0; k < steps; k++) {
      const a = d0 + ((d1 - d0) * k) / steps, b = d0 + ((d1 - d0) * (k + 1)) / steps;
      const i0 = this.point(a, right(a), 0, -a / uLen, 0), i1 = this.point(b, right(b), 0, -b / uLen, 0);
      const o0 = this.point(a, right(a), h, -a / uLen, 1), o1 = this.point(b, right(b), h, -b / uLen, 1);
      this.quad(i0, i1, o0, o1, false);
    }
    return this;
  }

  private quad(a0: number, a1: number, b0: number, b1: number, up: boolean): void {
    if (!up) { this.idx.push(a0, a1, b0, a1, b1, b0); return; }
    // Wind so the face points up.
    const P = this.pos, at = (i: number) => [P[i * 3], P[i * 3 + 1], P[i * 3 + 2]];
    const A0 = at(a0), A1 = at(a1), B0 = at(b0);
    const ny = (A1[2] - A0[2]) * (B0[0] - A0[0]) - (A1[0] - A0[0]) * (B0[2] - A0[2]);
    if (ny >= 0) this.idx.push(a0, a1, b0, a1, b1, b0); else this.idx.push(a0, b0, a1, a1, b0, b1);
  }

  get empty(): boolean { return this.idx.length === 0; }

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

function speedLimitTexture(kph: number): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const x = c.getContext('2d', { willReadFrequently: true });
  if (x) {
    x.clearRect(0, 0, 256, 256);
    x.lineWidth = 18; x.strokeStyle = '#f4f4ee'; x.beginPath(); x.arc(128, 128, 104, 0, Math.PI * 2); x.stroke();
    x.fillStyle = '#f4f4ee'; x.font = '900 110px Arial Black, Arial, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle';
    x.fillText(String(Math.round(kph)), 128, 136);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}

/**
 * The pit lane as geometry: entry and exit roads, asphalt, pit wall, outer walls, garages aligned to
 * the team boxes, box markings and the speed-limit lines. Built from the same PitLane data the
 * simulation uses for surfaces and walls, so what you see is what the car hits.
 */
export function buildPitLane(track: TrackModel, roadMat: THREE.Material, aniso: number, footprints: Footprint[], ao: AoRun[]): THREE.Group | null {
  const pit: PitLane | null = track.pit;
  if (!pit) return null;
  const { entryS, exitS, wallRight } = pit.def;
  const half = PIT_WALL_THICKNESS / 2;
  const grp = new THREE.Group();
  grp.name = 'pit-lane';
  const add = (geo: THREE.BufferGeometry, mat: THREE.Material, cast = false, name?: string) => {
    const m = new THREE.Mesh(geo, mat);
    m.castShadow = cast; m.receiveShadow = true;
    if (name) m.name = name;
    grp.add(m);
    return m;
  };
  const range = (d: number) => pit.roadRange(d) ?? [0, 0];

  // Asphalt (entry road, lane, exit road) in one strip, swept along the lane's real extents.
  add(new Strips(track).flat(entryS, exitS, (d) => range(d)[0], (d) => range(d)[1], 0.004, 14, 2).build(), roadMat, false, 'pit-asphalt');

  // Paint: box outlines, lane lines, speed limit and entry/exit lines.
  const paint = new Strips(track);
  const lineWidth = 0.16;
  const inner = wallRight + half, boundary = inner + pit.def.fastLane;
  const stripe = (d0: number, d1: number, right: number, w = lineWidth) =>
    paint.flat(d0, d1, () => right - w / 2, () => right + w / 2, 0.012, 100, 3);
  stripe(pit.wallS0 + 6, pit.wallS1 - 6, inner + 0.25);          // white line along the wall
  stripe(pit.wallS0 + 6, pit.wallS1 - 6, boundary);               // fast lane | working lane
  const boxLen = 7.2, boxWide = 3.4;
  for (let k = 0; k < pit.def.boxCount; k++) {
    const c = pit.boxS(k);
    for (const side of [-1, 1]) stripe(c - boxLen / 2, c + boxLen / 2, pit.workRight + side * boxWide / 2, 0.14);
    for (const end of [-1, 1]) paint.flat(c + end * boxLen / 2 - 0.07, c + end * boxLen / 2 + 0.07, () => pit.workRight - boxWide / 2, () => pit.workRight + boxWide / 2, 0.012, 100, 3);
  }
  for (const d of [pit.limiterS0, pit.limiterS1]) {
    paint.flat(d - 0.3, d + 0.3, (x) => range(x)[0], (x) => range(x)[1], 0.013, 100, 1);
  }
  add(paint.build(), new THREE.MeshStandardMaterial({ color: 0xf0f0e8, roughness: 0.65 }), false, 'pit-paint');

  // Speed-limit roundels on the road just after each limiter line.
  const roundel = speedLimitTexture(pit.def.speedKph);
  const decalMat = new THREE.MeshStandardMaterial({ map: roundel, transparent: true, roughness: 0.7, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
  for (const d of [pit.limiterS0 + 14, pit.limiterS1 - 24]) {
    const pose = track.poseAt(((d % track.length) + track.length) % track.length, -pit.pathRight(d));
    const fx = Math.cos(pose.heading), fy = Math.sin(pose.heading), nx = -fy, ny = fx, L = 5, W = 5;
    const corner = (f: number, n: number) => [pose.x + fx * f + nx * n, 0.014, -(pose.y + fy * f + ny * n)];
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([...corner(-L / 2, W / 2), ...corner(-L / 2, -W / 2), ...corner(L / 2, W / 2), ...corner(L / 2, -W / 2)], 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1, 1, 1], 2));
    g.setIndex([0, 2, 1, 1, 2, 3]);
    g.computeVertexNormals();
    // Make sure the face points up whatever the heading.
    if (g.getAttribute('normal').getY(0) < 0) g.setIndex([0, 1, 2, 1, 3, 2]);
    g.computeVertexNormals();
    add(g, decalMat);
  }

  // Pit wall: a concrete wall with rounded noses, between the track and the fast lane.
  const concrete = new THREE.MeshStandardMaterial({ map: wallTexture(aniso), roughness: 0.8, side: THREE.DoubleSide });
  const plain = new THREE.MeshStandardMaterial({ color: 0xb9bdc1, roughness: 0.85, side: THREE.DoubleSide });
  const wallSweep = new SweepBuilder(track)
    .add(pit.wallS0, pit.wallS1, -1, [{ lat: wallRight - half, y: 0, v: 0 }, { lat: wallRight - half, y: PIT_WALL_H, v: 1 }, { lat: wallRight + half, y: PIT_WALL_H, v: 1 }, { lat: wallRight + half, y: 0, v: 0 }], 22.5, 2);
  const poly: [number, number][] = [[wallRight - half, 0], [wallRight - half, PIT_WALL_H], [wallRight + half, PIT_WALL_H], [wallRight + half, 0]];
  for (const d of [pit.wallS0, pit.wallS1]) wallSweep.cap(d, -1, poly, [wallRight, PIT_WALL_H / 2]);
  add(wallSweep.build(), plain, true, 'pit-wall');

  // Outer walls where there are no garages: the entry and exit roads and the ends of the lane.
  const g0 = pit.boxS(0) - pit.def.boxSpacing / 2, g1 = pit.boxS(pit.def.boxCount - 1) + pit.def.boxSpacing / 2;
  const outer = new Strips(track);
  for (const [a, b] of [[entryS, g0], [g1, exitS]] as const) outer.wall(a, b, (d) => pit.outerRight(d), OUTER_WALL_H, 22.5, 2);
  add(outer.build(), concrete, true, 'pit-outer-wall');

  // Garages, one per team box: the façade texture holds ten garages per repeat.
  const f = pit.garageRight, n = pit.def.boxCount, span = g1 - g0;
  const front = new SweepBuilder(track).add(g0, g1, -1, [{ lat: f, y: 0, v: 0 }, { lat: f, y: GARAGE_H, v: 1 }], span * 10 / n, 3);
  const shell = new SweepBuilder(track)
    .add(g0, g1, -1, [{ lat: f - 2.5, y: GARAGE_H, v: 0 }, { lat: f + 3, y: GARAGE_H, v: 1 }], 8, 3)
    .add(g0, g1, -1, [{ lat: f + 3, y: 12.5, v: 0 }, { lat: f + GARAGE_DEPTH, y: 12.5, v: 1 }, { lat: f + GARAGE_DEPTH, y: 0, v: 0 }], 8, 3);
  const shellPoly: [number, number][] = [[f, 0], [f, GARAGE_H], [f + 3, GARAGE_H], [f + 3, 12.5], [f + GARAGE_DEPTH, 12.5], [f + GARAGE_DEPTH, 0]];
  for (const d of [g0, g1]) shell.cap(d, -1, shellPoly, [f + GARAGE_DEPTH, 0]);
  const glass = new SweepBuilder(track).add(g0, g1, -1, [{ lat: f + 3, y: GARAGE_H, v: 0 }, { lat: f + 3, y: 12.5, v: 1 }], 8, 3);
  const facade = garageTexture(aniso);
  // The sweep starts half a garage into a texture slot; shift it so garage walls fall on the slot edges.
  facade.offset.x = 0.05;
  add(front.build(), new THREE.MeshStandardMaterial({ map: facade, roughness: 0.6 }), true, 'pit-garages');
  add(shell.build(), new THREE.MeshStandardMaterial({ color: 0xe4e7ea, roughness: 0.7, side: THREE.DoubleSide }), true, 'pit-garage-shell');
  add(glass.build(), new THREE.MeshStandardMaterial({ color: 0x1d3446, roughness: 0.08, metalness: 0.85 }), true, 'pit-garage-glass');

  // Keep trees and stands off the pit area, and darken the wall and building feet.
  footprints.push({ s0: entryS - 20, s1: exitS + 20, side: -1, latMax: f + GARAGE_DEPTH + 4 });
  ao.push(
    { s0: g0, s1: g1, side: -1, latAt: f, latFar: f - 2 },
    { s0: g0, s1: g1, side: -1, latAt: f + GARAGE_DEPTH, latFar: f + GARAGE_DEPTH + 2.5 },
    { s0: pit.wallS0, s1: pit.wallS1, side: -1, latAt: wallRight - half, latFar: wallRight - half - 2 },
  );
  return grp;
}

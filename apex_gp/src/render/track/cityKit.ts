import * as THREE from 'three';
import { Rng } from '../../sim/math/rng';
import { createProjection, type TrackModel } from '../../sim/track/trackModel';
import type { Footprint } from './scenery';

/**
 * Building blocks for street circuits (visual only): façades, rows of buildings, water with a shoreline,
 * trains and street furniture. Each city file (mumbai.ts, ...) places them and adds its own landmarks.
 *
 * Everything static is collected per material and merged by `finish()`, in tiles along the lap, so a whole
 * city costs a few draw calls per tile and streets behind the camera are not drawn.
 */

/** A place to stand things: local +x runs along the road, +z points towards it, +y is up. */
export type Frame = THREE.Matrix4;

/** Ground kept free of buildings: a thick line from (x0, z0) to (x1, z1), three.js coordinates. */
export interface Keepout { x0: number; z0: number; x1: number; z1: number; r: number }

const TILE = 300;

export class CityKit {
  readonly group = new THREE.Group();
  readonly rng: Rng;
  readonly B: number;
  readonly keepouts: Keepout[] = [];
  /** Material for the shared hills terrain (world space, vertex colours); the plain grain when unset. */
  hillMaterial?: THREE.Material;
  private readonly batches = new Map<string, { mat: THREE.Material; cast: boolean; geos: Piece[]; near: boolean }>();
  private readonly base = new Map<string, THREE.Material>();
  /** While true, what is put down is small detail, drawn only near the camera. */
  detail = false;
  /** Size of the squares pieces are merged in, and (if set) how far away the shadowless small parts of a square stop being drawn. */
  tile = TILE;
  fine = 0;
  /** Let haze swallow distant lamp halos (foggy venues). */
  hazyLights = false;
  /** Size (m) and strength of lamp halos. */
  halo = { size: 7, opacity: 0.85, colour: 0xffd08a };
  /** Reach (m) of lamp light baked into nearby painted and stone surfaces; 0 = none. Costs nothing while driving. */
  bakeReach = 0;
  nightHalos = false;
  /** Lifelike finish: applied to the shared stone and plaster material. */
  finishPaint?: (m: THREE.Material) => void;
  private readonly mats = new Map<string, THREE.MeshStandardMaterial>();
  readonly lights: number[] = [];
  private readonly pr = createProjection();

  constructor(readonly track: TrackModel, readonly footprints: Footprint[], readonly aniso: number, seed: number) {
    this.rng = new Rng(seed);
    this.B = track.def.barrierOffset;
  }

  /** Plain colour material, shared by value. `glow` > 0 makes it light up in its own colour. */
  paint(color: number, rough = 0.8, metal = 0, glow = 0): THREE.MeshStandardMaterial {
    if (!metal && !glow) rough = Math.max(rough, 0.82); // stone, plaster and cloth do not shine
    const key = `${color},${rough},${metal},${glow}`;
    let m = this.mats.get(key);
    if (!m) {
      m = new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal, side: THREE.DoubleSide });
      if (glow) { m.emissive.set(color); m.emissiveIntensity = glow; }
      this.mats.set(key, m);
      // Plain paints share a few materials and carry their colour per vertex, so a street merges into few draws.
      const kind = glow >= 0.5 ? 'glow' : metal > 0.3 ? 'metal' : 'matte', tint = new THREE.Color(color);
      let b = this.base.get(kind);
      if (!b) {
        b = kind === 'glow' ? new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide }) : new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: kind === 'metal' ? 0.42 : 0.9, metalness: kind === 'metal' ? 0.7 : 0 });
        if (kind === 'matte') this.finishPaint?.(b);
        this.base.set(kind, b);
      }
      if (kind === 'glow') tint.multiplyScalar(0.6 + glow * 0.6);
      m.userData.tint = { mat: b, color: tint };
    }
    return m;
  }

  /** Frame beside the road at arc length `s`, `lat` metres from the centreline on `side`, facing the road. */
  frame(s: number, side: 1 | -1, lat: number): Frame {
    const p = this.track.poseAt(s, side * lat);
    return new THREE.Matrix4().makeRotationY(p.heading + (side > 0 ? 0 : Math.PI)).setPosition(p.x, 0, -p.y);
  }

  /** Frame at a world point, local +x along `angle` (rad, counter-clockwise from +x seen from above). */
  at(x: number, z: number, angle = 0): Frame {
    return new THREE.Matrix4().makeRotationY(angle).setPosition(x, 0, z);
  }

  /** Add a piece: geometry at (x, y, z) in the frame. */
  put(mat: THREE.Material, geo: THREE.BufferGeometry, f: Frame, x = 0, y = 0, z = 0, ry = 0, cast = true): void {
    // One pass straight into plain arrays: big circuits add tens of thousands of pieces.
    const m4 = this.m4.makeRotationY(ry).setPosition(x, y, z).premultiply(f), e = m4.elements, n3 = this.n3.getNormalMatrix(m4).elements;
    const P = geo.getAttribute('position'), N = geo.getAttribute('normal'), U = geo.getAttribute('uv'), n = P.count, pos = new Float32Array(n * 3), nor = new Int16Array(n * 4), uv = new Float32Array(n * 2);
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    for (let i = 0; i < n; i++) {
      const a = P.getX(i), b = P.getY(i), c = P.getZ(i), X = e[0] * a + e[4] * b + e[8] * c + e[12], Z = e[2] * a + e[6] * b + e[10] * c + e[14];
      pos[i * 3] = X; pos[i * 3 + 1] = e[1] * a + e[5] * b + e[9] * c + e[13]; pos[i * 3 + 2] = Z;
      if (X < x0) x0 = X; if (X > x1) x1 = X; if (Z < z0) z0 = Z; if (Z > z1) z1 = Z;
      if (N) {
        const p = N.getX(i), q = N.getY(i), r = N.getZ(i), u = n3[0] * p + n3[3] * q + n3[6] * r, v = n3[1] * p + n3[4] * q + n3[7] * r, w = n3[2] * p + n3[5] * q + n3[8] * r, l = 32767 / (Math.sqrt(u * u + v * v + w * w) || 1);
        nor[i * 4] = u * l; nor[i * 4 + 1] = v * l; nor[i * 4 + 2] = w * l;
      }
      if (U) { uv[i * 2] = U.getX(i); uv[i * 2 + 1] = U.getY(i); }
    }
    const tint = mat.userData.tint as { mat: THREE.Material; color: THREE.Color } | undefined;
    if (tint) mat = tint.mat;
    if (this.detail) cast = false;
    const small = this.detail || (this.fine > 0 && !cast), key = `${mat.uuid}|${cast}|${small}|${Math.floor((x0 + x1) / 2 / this.tile)}|${Math.floor((z0 + z1) / 2 / this.tile)}`;
    let b = this.batches.get(key);
    if (!b) { b = { mat, cast, geos: [], near: small }; this.batches.set(key, b); }
    b.geos.push({ n, pos, nor, uv, idx: geo.index ? geo.index.array : null, tint: tint ? tint.color : null });
  }

  /** A straight bar between two points of the frame. */
  rod(mat: THREE.Material, f: Frame, a: THREE.Vector3, b: THREE.Vector3, r: number, sides = 5, cast = true): void {
    const d = b.clone().sub(a), g = new THREE.CylinderGeometry(r, r, d.length(), sides, 1, true);
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.clone().normalize()));
    const m = a.clone().add(b).multiplyScalar(0.5);
    this.put(mat, g, f, m.x, m.y, m.z, 0, cast);
  }

  /** A soft light halo at a point of the frame. */
  light(f: Frame, x: number, y: number, z: number): void {
    const p = new THREE.Vector3(x, y, z).applyMatrix4(f);
    this.lights.push(p.x, p.y, p.z);
  }

  /** Set for big scenery: distances come from points every 4 m along the road (a few centimetres off), many times quicker. */
  fast = false;
  private last = 0; private readonly m4 = new THREE.Matrix4(); private readonly n3 = new THREE.Matrix3();
  private static roads = new WeakMap<TrackModel, Float32Array>();
  /** Distance from (x, z) to the centreline and the arc length there, from points every 4 m. */
  nearest(x: number, z: number): [number, number] {
    let r = CityKit.roads.get(this.track);
    if (!r) { const n = Math.ceil(this.track.length / 4); r = new Float32Array(n * 2); for (let i = 0; i < n; i++) { const p = this.track.poseAt(i * 4, 0); r[i * 2] = p.x; r[i * 2 + 1] = -p.y; } CityKit.roads.set(this.track, r); }
    let at = this.last < r.length ? this.last : 0, best = (r[at] - x) ** 2 + (r[at + 1] - z) ** 2; // start from the last answer: the next question is usually close by
    for (let i = 0; i < r.length;) { const dx = r[i] - x, dz = r[i + 1] - z, d = dx * dx + dz * dz; if (d < best) { best = d; at = i; } i += 2 * Math.max(1, Math.floor((Math.sqrt(d) - Math.sqrt(best)) / 4)); } // the road cannot come closer sooner than that
    this.last = at; return [Math.sqrt(best), at * 2];
  }

  /** Work to run first when `finish()` is called (e.g. building one terrain from everything added). */
  readonly beforeFinish: (() => void)[] = [];

  /** Distance of a world point from the nearest part of the circuit's centreline. */
  distance(x: number, z: number): number {
    if (this.fast) return this.nearest(x, z)[0];
    this.track.project(x, -z, this.pr);
    return Math.abs(this.pr.lateral);
  }

  /** Whether a disc at (x, z) is clear of the barriers and of everything reserved. */
  free(x: number, z: number, r: number): boolean {
    if (this.distance(x, z) < this.B + r) return false;
    return !this.keepouts.some((k) => {
      const dx = k.x1 - k.x0, dz = k.z1 - k.z0, l2 = dx * dx + dz * dz;
      const t = l2 ? THREE.MathUtils.clamp(((x - k.x0) * dx + (z - k.z0) * dz) / l2, 0, 1) : 0;
      return Math.hypot(x - k.x0 - dx * t, z - k.z0 - dz * t) < k.r + r;
    });
  }

  keep(f: Frame, halfLength: number, r: number): void {
    const a = new THREE.Vector3(-halfLength, 0, 0).applyMatrix4(f), b = new THREE.Vector3(halfLength, 0, 0).applyMatrix4(f);
    this.keepouts.push({ x0: a.x, z0: a.z, x1: b.x, z1: b.z, r });
  }

  /** Nearest clear distance behind stands, garages and marshal posts already standing at `s`. */
  front(s: number, side: 1 | -1, half: number): number {
    let lat = this.B;
    for (const f of this.footprints) {
      if (f.side !== side) continue;
      const a = this.track.wrapS(s + half - f.s0), span = f.s1 - f.s0 + 2 * half;
      if (a <= span) lat = Math.max(lat, f.latMax);
    }
    return lat;
  }

  /**
   * A row of buildings along the road from s0 to s1, shoulder to shoulder, facing it.
   * `styles` are picked at random; heights in metres. A building that does not fit is left out.
   */
  street(s0: number, s1: number, side: 1 | -1, o: { gap: number; height: [number, number]; styles: Facade[]; width?: [number, number]; depth?: number; shops?: Facade[]; leave?: number }): void {
    const [w0, w1] = o.width ?? [14, 24], depth = o.depth ?? 15;
    for (let s = s0; s < s1;) {
      const w = w0 + this.rng.next() * (w1 - w0), mid = s + w / 2, h = o.height[0] + this.rng.next() * (o.height[1] - o.height[0]);
      const style = o.styles[Math.floor(this.rng.next() * o.styles.length)], skip = this.rng.next() < (o.leave ?? 0);
      s += w + 0.6;
      if (mid > s1 || skip) continue;
      const lat = this.front(mid, side, w / 2) + o.gap + depth / 2, f = this.frame(mid, side, lat);
      const corners = [[-w / 2, -depth / 2], [w / 2, -depth / 2], [-w / 2, depth / 2], [w / 2, depth / 2], [0, 0]];
      if (!corners.every(([x, z]) => { const p = new THREE.Vector3(x, 0, z).applyMatrix4(f); return this.free(p.x, p.z, 1.5); })) continue;
      this.building(f, w, h, depth, style, o.shops);
    }
  }

  building(f: Frame, w: number, h: number, d: number, style: Facade, shops?: Facade[]): void {
    const base = shops ? 4.2 : 0;
    if (shops) {
      const shop = shops[Math.floor(this.rng.next() * shops.length)];
      this.put(shop.mat, facadeBox(w, base, d, shop), f, 0, base / 2, 0);
      // Awning over the pavement.
      const awning = new THREE.BoxGeometry(w * 0.92, 0.12, 2.2).rotateX(0.2);
      this.put(this.paint([0xb8452f, 0x2f7f6d, 0xd99a2b, 0x35598f][Math.floor(this.rng.next() * 4)], 0.9), awning, f, 0, base - 0.5, d / 2 + 1, 0, false);
    }
    const tint = style.mats[Math.floor(this.rng.next() * style.mats.length)];
    this.put(tint, facadeBox(w, h, d, style), f, 0, base + h / 2, 0);
    this.relief(f, w, h, d, base, style);
    this.detail = false;
  }

  /** What keeps a wall from looking like a plain block: floor ledges, balconies, piers, a cornice and a busy roof. */
  private relief(f: Frame, w: number, h: number, d: number, base: number, style: Facade): void {
    const r = () => this.rng.next(), stone = this.paint([0xb7aa92, 0xa89a84, 0xc2b59c][Math.floor(r() * 3)], 0.95), dark = this.paint(0x4d463e, 0.95), floors = Math.max(1, Math.round(h / style.h)) * style.floors, fh = h / floors;
    const bar = (x: number, y: number, z: number, a: number, b: number, c: number, m = stone) => this.put(m, new THREE.BoxGeometry(a, b, c), f, x, base + y, z, 0, false);
    const tall = !style.floors || h >= 34;
    this.detail = !tall;
    if (!tall) {
      for (let i = 1; i < floors; i++) bar(0, i * fh, 0, w + 0.36, 0.16, d + 0.36);
      for (const x of [-w / 2 + 0.3, w / 2 - 0.3]) bar(x, h / 2, d / 2 + 0.08, 0.6, h, 0.3);
      // Balconies on some bays, with a slab, a rail and the shadow they throw.
      const bays = Math.max(2, Math.round(w / 6));
      for (let b = 0; b < bays; b++) if (r() < 0.6) for (let i = 0; i < floors; i++) {
        const x = (b + 0.5) / bays * w - w / 2, W = w / bays * 0.62, y = i * fh + 0.12;
        this.put(stone, new THREE.BoxGeometry(W, 0.16, 1.1), f, x, base + y, d / 2 + 0.55); bar(x, y + 0.95, d / 2 + 1.06, W, 0.08, 0.07, dark);
        for (let j = 0; j <= 4; j++) bar(x - W / 2 + j * W / 4, y + 0.5, d / 2 + 1.06, 0.06, 0.9, 0.06, dark);
      }
      if (this.finishPaint) {
        // Sun shades over the bays, box grilles hung outside windows, a sagging sheet, black pipes and a dish.
        for (let b = 0; b < bays; b++) for (let i = 0; i < floors; i++) {
          const x = (b + 0.5) / bays * w - w / 2, W = w / bays, y = i * fh, q = r();
          if (q < 0.22) { bar(x, y + fh * 0.78, d / 2 + 0.4, W * 0.5, 0.07, 0.75); for (const e of [-1, -0.33, 0.33, 1]) bar(x + e * W * 0.22, y + fh * 0.5, d / 2 + 0.72, 0.04, fh * 0.42, 0.04, dark); for (const t of [0.3, 0.5, 0.7]) bar(x, y + fh * t, d / 2 + 0.72, W * 0.46, 0.04, 0.04, dark); }
          else if (q < 0.3) this.put(this.paint([0x2b5b86, 0x3f6f9c, 0x9a958a][Math.floor(r() * 3)], 0.95), new THREE.PlaneGeometry(W * 0.8, 1.5).rotateX(-1.05), f, x, base + y + fh * 0.86, d / 2 + 0.65, 0, false);
        }
        for (let i = 0; i < 2; i++) bar((r() - 0.5) * w * 0.9, h / 2, d / 2 + 0.24, 0.11, h, 0.11, dark);
        this.put(this.paint(0x8f9190, 0.9), new THREE.SphereGeometry(0.6, 10, 5, 0, 6.3, 0, 0.9).rotateX(1.1), f, (r() - 0.5) * w * 0.7, base + h + 1.9, d * 0.3, 0, false);
      }
      // Rainwater pipe and air-conditioner boxes.
      bar((r() - 0.5) * w * 0.8, h / 2, d / 2 + 0.2, 0.14, h, 0.14, dark);
      for (let i = 0; i < 3; i++) bar((r() - 0.5) * w * 0.8, (Math.floor(r() * floors) + 0.25) * fh, d / 2 + 0.3, 0.9, 0.6, 0.55, this.paint(0xb9b6ac, 0.9));
    }
    this.detail = false;
    if (tall) {
      // High-rise: a podium, stacks of balconies running the full height, corner piers, floor lines, and a stepped crown.
      const bays = Math.max(2, Math.round(w / 7));
      bar(0, 3, 0, w + 3, 6, d + 3); bar(0, 6.1, 0, w + 3.6, 0.4, d + 3.6);
      for (const x of [-1, 1]) for (const z of [-1, 1]) bar(x * w / 2, h / 2, z * d / 2, 1.3, h, 1.3);
      const pale = this.paint(0xd6cebf, 0.95);
      for (let b = 0; b < bays; b += 2) for (const z of [-1, 1]) {
        const x = (b + 0.5) / bays * w - w / 2, W = w / bays * 0.8;
        for (let y = 9; y < h - 3; y += 3.4) { bar(x, y, z * (d / 2 + 0.7), W, 0.22, 1.5); bar(x, y + 0.6, z * (d / 2 + 1.4), W, 0.95, 0.08, pale); }
        for (const e of [-1, 1]) bar(x + e * W / 2, h / 2 + 3, z * (d / 2 + 0.7), 0.25, h - 8, 1.5, pale);
      }
      for (let y = 9; y < h; y += 10.2) bar(0, y, 0, w + 0.4, 0.3, d + 0.4);
      bar(0, h + 2.4, 0, w * 0.72, 4.6, d * 0.7, pale); bar(0, h + 4.9, 0, w * 0.78, 0.4, d * 0.76); bar(w * 0.12, h + 6.6, 0, w * 0.3, 3.2, d * 0.35);
      bar(-w * 0.2, h + 9, 0, 0.18, 8, 0.18, dark);
      return;
    }
    // Stepped cornice, parapet wall, stair head and tanks.
    bar(0, h - 0.25, 0, w + 0.7, 0.3, d + 0.7); bar(0, h + 0.05, 0, w + 1.1, 0.3, d + 1.1);
    for (const z of [-1, 1]) bar(0, h + 0.65, z * d / 2, w, 0.95, 0.25);
    for (const x of [-1, 1]) bar(x * w / 2, h + 0.65, 0, 0.25, 0.95, d);
    bar((r() - 0.5) * w * 0.5, h + 1.5, -d * 0.15, 3.6, 2.9, 3.2);
    for (let i = 0; i < 2; i++) if (r() < 0.65) this.put(this.paint(0x23262b, 0.9), new THREE.CylinderGeometry(0.85, 0.85, 1.6, 10), f, (r() - 0.5) * w * 0.7, base + h + 1.5, (r() - 0.3) * d * 0.5, 0, false);
  }

  /** Warm light of every lamp on the vertices round it, as brighter vertex colours. */
  private bake(): void {
    const R = this.bakeReach, cells = new Map<string, number[]>(), L = this.lights, key = (x: number, z: number) => `${Math.floor(x / R)},${Math.floor(z / R)}`;
    for (let i = 0; i < L.length; i += 3) { const c = key(L[i], L[i + 2]); (cells.get(c) ?? cells.set(c, []).get(c)!).push(i); }
    let near: number[] = [], ncx = NaN, ncz = NaN; // the lamps round the cell of the last vertex
    for (const { geos } of this.batches.values()) for (const g of geos) {
      if (!g.tint) continue; const { pos, nor } = g;
      for (let i = 0; i < g.n; i++) {
        const x = pos[i * 3], y = pos[i * 3 + 1], z = pos[i * 3 + 2], cx = Math.floor(x / R), cz = Math.floor(z / R); let e = 0;
        if (cx !== ncx || cz !== ncz) { ncx = cx; ncz = cz; near = []; for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) near.push(...(cells.get(`${cx + a},${cz + b}`) ?? [])); }
        for (const l of near) {
          const dx = L[l] - x, dy = L[l + 1] - y, dz = L[l + 2] - z, d = Math.hypot(dx, dy, dz) + 0.01; if (d > R) continue;
          e += (1 - d / R) ** 2 * Math.max(0.15, (dx * nor[i * 4] + dy * nor[i * 4 + 1] + dz * nor[i * 4 + 2]) / 32767 / d) / (1 + d * d * 0.03);
        }
        if (e) { e = 7 * e / (1 + e * 0.8); const lit = g.lit ??= new Float32Array(g.n * 3).fill(1); lit[i * 3] = 1 + e; lit[i * 3 + 1] = 1 + e * 0.52; lit[i * 3 + 2] = 1 + e * 0.17; }
      }
    }
  }

  /** Merge everything collected so far into the group. */
  finish(): THREE.Group {
    for (const f of this.beforeFinish.splice(0)) f();
    if (this.bakeReach) this.bake();
    for (const { mat, cast, geos, near } of this.batches.values()) {
      const m = new THREE.Mesh(join(geos), mat);
      m.castShadow = cast; m.receiveShadow = true;
      if (near) {
        const at = m.geometry.boundingSphere ?? (m.geometry.computeBoundingSphere(), m.geometry.boundingSphere!), lod = new THREE.LOD();
        lod.position.copy(at.center); m.position.copy(at.center).negate();
        lod.addLevel(m, 0); lod.addLevel(new THREE.Object3D(), at.radius + (this.fine || 160));
        this.group.add(once(lod));
      } else this.group.add(once(m));
    }
    this.batches.clear();
    if (this.lights.length) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(this.lights, 3));
      const night = this.nightHalos, own = !!this.finishPaint;
      const halo = new THREE.Points(g, new THREE.PointsMaterial({ map: haloTexture(own), color: own ? 0xffc27a : this.halo.colour, size: night ? 7.5 : this.halo.size, transparent: true, opacity: night ? 0.42 : this.halo.opacity, blending: THREE.AdditiveBlending, depthWrite: false, fog: this.hazyLights }));
      halo.name = 'lamp halos';
      this.group.add(halo);
    }
    return this.group;
  }
}

/** Merged scenery never moves: place it once, not every frame. */
function once<T extends THREE.Object3D>(o: T): T { const place = o.updateMatrixWorld.bind(o); let done = false; o.updateMatrixWorld = () => { if (!done) { done = true; place(true); } }; return o; }

/** A piece of scenery, already in its place in the world. */
interface Piece { n: number; pos: Float32Array; nor: Int16Array; uv: Float32Array; idx: ArrayLike<number> | null; tint: THREE.Color | null; /** Baked lamp light per vertex, multiplying the tint. */ lit?: Float32Array }
function join(ps: Piece[]): THREE.BufferGeometry {
  let n = 0, k = 0; for (const p of ps) { n += p.n; k += p.idx ? p.idx.length : p.n; }
  const pos = new Float32Array(n * 3), nor = new Int16Array(n * 4), uv = new Float32Array(n * 2), col = ps[0].tint ? new Float32Array(n * 3) : null, idx = n > 65535 ? new Uint32Array(k) : new Uint16Array(k);
  let v = 0, o = 0;
  for (const p of ps) {
    pos.set(p.pos, v * 3); nor.set(p.nor, v * 4); uv.set(p.uv, v * 2);
    if (col) { const c = p.tint ?? new THREE.Color(1, 1, 1); for (let i = v * 3; i < (v + p.n) * 3; i += 3) { col[i] = c.r; col[i + 1] = c.g; col[i + 2] = c.b; } if (p.lit) for (let i = 0; i < p.n * 3; i++) col[v * 3 + i] *= p.lit[i]; }
    const m = p.idx ? p.idx.length : p.n; for (let i = 0; i < m; i++) idx[o + i] = v + (p.idx ? p.idx[i] : i);
    v += p.n; o += m;
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 4, true)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  if (col) g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.setIndex(new THREE.BufferAttribute(idx, 1)); return g;
}

function haloTexture(tight = false): THREE.CanvasTexture {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const x = c.getContext('2d', { willReadFrequently: true });
  if (x) {
    const g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
    g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(tight ? 0.12 : 0.2, 'rgba(255,255,255,0.5)'); if (tight) g.addColorStop(0.35, 'rgba(255,255,255,0.13)'); g.addColorStop(1, 'rgba(255,255,255,0)');
    x.fillStyle = g; x.fillRect(0, 0, 64, 64);
  }
  return new THREE.CanvasTexture(c);
}

/* ---------------------------------------------------------------- façades */

/** A repeating wall picture: `w` x `h` metres per tile, with one material per wall colour. */
export interface Facade { w: number; h: number; /** Storeys in one tile. */ floors: number; mat: THREE.MeshStandardMaterial; mats: THREE.MeshStandardMaterial[] }

type Draw = (wall: CanvasRenderingContext2D, lit: CanvasRenderingContext2D, rng: Rng, W: number, H: number) => void;

/**
 * Draw a façade tile. `lit` is the picture of what glows (black = nothing), so windows light up at dusk
 * without any lamps. `tints` recolours the same picture for variety.
 */
export function facade(aniso: number, seed: number, w: number, h: number, tints: number[], glow: number, draw: Draw, px = 512, floors = 2): Facade {
  const a = document.createElement('canvas'), b = document.createElement('canvas');
  a.width = b.width = px; a.height = b.height = Math.max(64, Math.round(px * h / w / 64) * 64);
  const ca = a.getContext('2d', { willReadFrequently: true }), cb = b.getContext('2d', { willReadFrequently: true });
  let bump: THREE.DataTexture | null = null;
  if (ca && cb) {
    cb.fillStyle = '#000'; cb.fillRect(0, 0, b.width, b.height);
    // Drawn at the original 256-wide scale, so line widths keep their size in metres.
    const s = px === 512 ? 2 : 1;
    ca.scale(s, s); cb.scale(s, s); draw(ca, cb, new Rng(seed), a.width / s, a.height / s); ca.setTransform(1, 0, 0, 1, 0, 0);
    weather(ca, new Rng(seed + 50), a.width, a.height);
    bump = reliefMap(ca, a.width, a.height);
  }
  const tex = (c: HTMLCanvasElement) => {
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = aniso;
    return t;
  };
  const map = tex(a), emissiveMap = tex(b);
  const mats = tints.map((color) => new THREE.MeshStandardMaterial({ map, color, emissive: 0xffffff, emissiveMap, emissiveIntensity: glow * 0.6, roughness: 0.97, envMapIntensity: 0.45, ...(bump ? { normalMap: bump, normalScale: new THREE.Vector2(0.9, 0.9) } : {}) }));
  const shared = mats[0].clone(); shared.color.set(0xffffff); shared.vertexColors = true;
  mats.forEach((m, i) => { m.userData.tint = { mat: shared, color: new THREE.Color(tints[i]) }; });
  return { w, h, floors, mat: mats[0], mats };
}

/** Years of monsoon on a wall: blotchy plaster, damp rising from ledges, streaks and fine grain. */
function weather(c: CanvasRenderingContext2D, r: Rng, W: number, H: number): void {
  for (let i = 0; i < 60; i++) {
    const x = r.next() * W, y = r.next() * H, R = 20 + r.next() * 70, g = c.createRadialGradient(x, y, 0, x, y, R), dark = r.next() < 0.6;
    g.addColorStop(0, dark ? 'rgba(70,58,44,0.16)' : 'rgba(255,246,225,0.13)'); g.addColorStop(1, 'rgba(0,0,0,0)');
    c.fillStyle = g; c.fillRect(x - R, y - R, 2 * R, 2 * R);
  }
  for (let i = 0; i < 70; i++) {
    const x = r.next() * W, y = r.next() * H, L = 25 + r.next() * 110, g = c.createLinearGradient(0, y, 0, y + L);
    g.addColorStop(0, `rgba(48,40,32,${0.1 + r.next() * 0.2})`); g.addColorStop(1, 'rgba(48,40,32,0)');
    c.fillStyle = g; c.fillRect(x, y, 1.5 + r.next() * 5, L);
  }
  const d = c.getImageData(0, 0, W, H);
  for (let i = 0; i < d.data.length; i += 4) { const n = (r.next() - 0.5) * 20; d.data[i] += n; d.data[i + 1] += n; d.data[i + 2] += n; }
  c.putImageData(d, 0, 0);
}

/** Normal map from a drawn wall: dark openings sit back, pale trim stands out. */
function reliefMap(c: CanvasRenderingContext2D, W: number, H: number): THREE.DataTexture {
  const src = c.getImageData(0, 0, W, H).data, L = new Float32Array(W * H), out = new Uint8Array(W * H * 4);
  for (let i = 0; i < W * H; i++) L[i] = (src[i * 4] * 0.3 + src[i * 4 + 1] * 0.6 + src[i * 4 + 2] * 0.1) / 255;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const at = (a: number, b: number) => L[((y + b + H) % H) * W + ((x + a + W) % W)];
    const dx = (at(1, 0) - at(-1, 0)) * 1.6, dy = (at(0, 1) - at(0, -1)) * 1.6, n = 1 / Math.hypot(dx, dy, 1), o = ((H - 1 - y) * W + x) * 4;
    out[o] = 127.5 - dx * n * 127; out[o + 1] = 127.5 + dy * n * 127; out[o + 2] = 127.5 + n * 127; out[o + 3] = 255;
  }
  const t = new THREE.DataTexture(out, W, H);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true;
  return t;
}

/** Box whose walls repeat whole façade tiles; the roof takes the tile's corner colour. */
export function facadeBox(w: number, h: number, d: number, f: Facade): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(w, h, d), uv = g.getAttribute('uv');
  const rep = (len: number, tile: number) => Math.max(1, Math.round(len / tile));
  for (let i = 0; i < uv.count; i++) {
    const face = Math.floor(i / 4);
    if (face === 2 || face === 3) uv.setXY(i, 0.004, 0.004);
    else uv.setXY(i, uv.getX(i) * rep(face < 2 ? d : w, f.w), uv.getY(i) * rep(h, f.h));
  }
  return g;
}

/* ---------------------------------------------------------------- water */

/** Sea surface material with slow ripples. */
export function seaMaterial(color: number): THREE.MeshStandardMaterial {
  const n = 128, data = new Uint8Array(n * n * 4), rng = new Rng(77);
  const waves = Array.from({ length: 26 }, () => { const k = 1 + Math.floor(rng.next() * 9), l = Math.floor(rng.next() * 15) - 7; return { k, l, p: rng.next() * 6.28, a: 1 / Math.hypot(k, l) ** 0.7 }; });
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    let dx = 0, dy = 0;
    for (const w of waves) { const c = Math.cos((w.k * i + w.l * j) / n * 2 * Math.PI + w.p) * w.a; dx += c * w.k; dy += c * w.l; }
    const o = (j * n + i) * 4;
    data[o] = THREE.MathUtils.clamp(128 + dx * 5, 0, 255); data[o + 1] = THREE.MathUtils.clamp(128 + dy * 5, 0, 255); data[o + 2] = 235; data[o + 3] = 255;
  }
  const t = new THREE.DataTexture(data, n, n);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true; t.needsUpdate = true;
  return new THREE.MeshStandardMaterial({ color, roughness: 0.34, metalness: 0.12, emissive: 0x0d3a46, emissiveIntensity: 0.5, normalMap: t, normalScale: new THREE.Vector2(0.55, 0.55), polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4, side: THREE.DoubleSide });
}

/** Flat water over a polygon of [x, z] points, with optional holes (islands). */
export function waterSheet(mat: THREE.MeshStandardMaterial, outer: [number, number][], holes: [number, number][][] = []): THREE.Mesh {
  // Shape y = -z, so turning the shape flat (-90 degrees about x) puts z back.
  const path = (p: [number, number][]) => p.map(([x, z]) => new THREE.Vector2(x, -z));
  const shape = new THREE.Shape(path(outer));
  for (const h of holes) shape.holes.push(new THREE.Path(path(h)));
  const g = new THREE.ShapeGeometry(shape).rotateX(-Math.PI / 2), uv = g.getAttribute('uv');
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) / 46, uv.getY(i) / 46);
  const m = new THREE.Mesh(g, mat);
  m.position.y = 0.07; m.name = 'water'; m.receiveShadow = true;
  const t = mat.normalMap;
  if (t) m.onBeforeRender = () => { const s = performance.now() / 1000; t.offset.set(s * 0.008, s * 0.005); };
  return m;
}

/* ---------------------------------------------------------------- moving things */

/**
 * A train running back and forth along a line of world points. Cars are separate meshes that follow the
 * line; they move with the clock, so a paused or replayed race does not matter (visual only).
 * With `loop` the trains always run from the first point to the last, one every `loop` metres.
 */
export function train(points: THREE.Vector3[], car: THREE.Group, cars: number, spacing: number, speed: number, phase = 0, loop = 0): THREE.Group {
  const g = new THREE.Group(), line = new THREE.CatmullRomCurve3(points, false, 'centripetal'), length = line.getLength();
  line.arcLengthDivisions = 400; line.updateArcLengths();
  const trains = loop ? Math.ceil((length + cars * spacing) / loop) : 1, cycle = trains * loop;
  const all = Array.from({ length: cars * trains }, () => { const c = car.clone(); g.add(c); return c; });
  const run = Math.max(1, length - cars * spacing), p = new THREE.Vector3(), t = new THREE.Vector3();
  // One invisible-cost hook: the first mesh drawn each frame moves the whole train.
  let last = -1;
  const move = () => {
    const now = performance.now() / 1000;
    if (now === last) return;
    last = now;
    const u = ((now * speed) / run + phase) % 2, head = (u < 1 ? u : 2 - u) * run;
    all.forEach((c, i) => {
      if (loop) {
        const d = (now * speed + phase * loop + Math.floor(i / cars) * loop) % cycle - (i % cars + 0.5) * spacing;
        c.visible = d > 0 && d < length;
        if (!c.visible) return;
        line.getPointAt(d / length, p); line.getTangentAt(d / length, t);
        c.position.copy(p); c.rotation.y = Math.atan2(-t.z, t.x); c.updateMatrixWorld(true);
        return;
      }
      const k = THREE.MathUtils.clamp((head + (i + 0.5) * spacing) / length, 0, 1);
      line.getPointAt(k, p); line.getTangentAt(k, t);
      c.position.copy(p); c.rotation.y = Math.atan2(-t.z, t.x);
      c.updateMatrixWorld(true);
    });
  };
  move();
  g.traverse((o) => { if (o instanceof THREE.Mesh) o.castShadow = true; });
  // A speck that is always drawn, so hidden or distant cars keep moving.
  const clock = new THREE.Mesh(new THREE.BoxGeometry(0.01, 0.01, 0.01), new THREE.MeshBasicMaterial());
  clock.position.copy(points[0]); clock.frustumCulled = false; clock.onBeforeRender = move;
  g.add(clock);
  return g;
}

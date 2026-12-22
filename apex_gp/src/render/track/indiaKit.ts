import * as THREE from 'three';
import type { CityKit, Frame } from './cityKit';
import { broadleafCrown, treeMaterials } from './trees';

/**
 * Parts shared by the India universe circuits after Mumbai (visual only): Rajput and Mughal pieces
 * (onion domes, chhatris, bay windows, gates with pointed arches, battlements), hills with walls along
 * their crests, and instanced planting.
 */

export const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
export const box = (w: number, h: number, d: number) => new THREE.BoxGeometry(w, h, d);
export const cyl = (r0: number, r1: number, h: number, n = 16) => new THREE.CylinderGeometry(r0, r1, h, n);

/** Onion dome of radius r standing on y = 0: bulb, neck and a finial; `n` sides. */
export function onion(r: number, tall = 1.25, n = 20, finial = 0.55): THREE.BufferGeometry {
  const pts: THREE.Vector2[] = [];
  const prof: [number, number][] = [[0.82, 0], [0.9, 0.08], [1.0, 0.3], [1.02, 0.5], [0.96, 0.72], [0.8, 0.92], [0.56, 1.1], [0.3, 1.26], [0.12, 1.38], [0.06, 1.46], [0.05, 1.5]];
  for (const [x, y] of prof) pts.push(new THREE.Vector2(x * r, y * r * tall / 1.25));
  const g = new THREE.LatheGeometry(pts, n);
  const top = r * tall * 1.5 / 1.25;
  const tip = new THREE.CylinderGeometry(0.02 * r, 0.05 * r, finial * r, 6).translate(0, top + finial * r / 2, 0);
  const knob = new THREE.SphereGeometry(0.1 * r, 8, 6).translate(0, top + finial * r * 0.4, 0);
  return mergeAll([g, tip, knob]);
}

/** Bangla-style ridge roof: a curved vault along x, `w` long and `d` deep. */
export function vault(w: number, d: number, h: number): THREE.BufferGeometry {
  const s = new THREE.Shape();
  s.moveTo(-d / 2, 0); s.quadraticCurveTo(-d / 2, h * 0.9, 0, h); s.quadraticCurveTo(d / 2, h * 0.9, d / 2, 0); s.closePath();
  return new THREE.ExtrudeGeometry(s, { depth: w, bevelEnabled: false, curveSegments: 8 }).rotateY(Math.PI / 2).translate(-w / 2, 0, 0);
}

function mergeAll(gs: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const parts = gs.map((g) => { const n = g.index ? g.toNonIndexed() : g; for (const a of Object.keys(n.attributes)) if (a !== 'position' && a !== 'normal') n.deleteAttribute(a); return n; });
  let count = 0; for (const p of parts) count += p.getAttribute('position').count;
  const pos = new Float32Array(count * 3), nor = new Float32Array(count * 3);
  let o = 0;
  for (const p of parts) { pos.set(p.getAttribute('position').array as Float32Array, o * 3); nor.set(p.getAttribute('normal').array as Float32Array, o * 3); o += p.getAttribute('position').count; }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(count * 2), 2));
  return g;
}

/** A chhatri: open pavilion of four (or six/eight) pillars under an eave, a drum and a dome. Base at y. */
export function chhatri(k: CityKit, f: Frame, x: number, y: number, z: number, r: number, stone: THREE.Material, domeMat: THREE.Material, sides = 4, bulb = false): void {
  const R = r * 0.8;
  k.put(stone, cyl(r * 1.05, r * 1.1, r * 0.25, sides * 2), f, x, y + r * 0.12, z);
  for (let i = 0; i < sides; i++) {
    const a = (i + 0.5) / sides * Math.PI * 2;
    k.put(stone, cyl(r * 0.09, r * 0.11, r * 1.25, 6), f, x + Math.cos(a) * R, y + r * 0.85, z + Math.sin(a) * R);
  }
  k.put(stone, cyl(r * 1.25, r * 1.0, r * 0.18, sides * 2), f, x, y + r * 1.55, z); // the eave
  k.put(stone, cyl(r * 0.8, r * 0.85, r * 0.25, sides * 2), f, x, y + r * 1.75, z);
  if (bulb) k.put(domeMat, onion(r * 0.82, 1.2, 14), f, x, y + r * 1.86, z);
  else k.put(domeMat, new THREE.SphereGeometry(r * 0.82, 14, 7, 0, Math.PI * 2, 0, Math.PI / 2), f, x, y + r * 1.86, z);
  k.put(domeMat, cyl(0.02 * r, 0.05 * r, r * 0.5, 5), f, x, y + r * 2.9, z);
}

/** Pointed arch outline (for holes in walls). */
export function archPath(x: number, w: number, h: number, y0 = 0.01): THREE.Path {
  const p = new THREE.Path(); p.moveTo(x - w / 2, y0); p.lineTo(x - w / 2, y0 + h * 0.62);
  p.quadraticCurveTo(x - w / 2, y0 + h * 0.9, x, y0 + h); p.quadraticCurveTo(x + w / 2, y0 + h * 0.9, x + w / 2, y0 + h * 0.62);
  p.lineTo(x + w / 2, y0); p.closePath();
  return p;
}

/** Slab W wide, H tall and d deep (centred on z) with arch-shaped holes, standing on y. */
export function pierced(W: number, H: number, d: number, holes: THREE.Path[]): THREE.BufferGeometry {
  const sh = new THREE.Shape([V(-W / 2, 0, 0), V(W / 2, 0, 0), V(W / 2, H, 0), V(-W / 2, H, 0)].map((v) => new THREE.Vector2(v.x, v.y)));
  sh.holes.push(...holes);
  return new THREE.ExtrudeGeometry(sh, { depth: d, bevelEnabled: false, curveSegments: 10 }).translate(0, 0, -d / 2);
}

/** Battlements along x on top of a wall of thickness d: merlons every `step`. */
export function battlements(k: CityKit, m: THREE.Material, f: Frame, x0: number, x1: number, y: number, z: number, d: number, step = 2.4, h = 1.3): void {
  for (let x = x0 + step / 4; x < x1; x += step) k.put(m, box(step * 0.55, h, d), f, x + step * 0.27, y + h / 2, z, 0, false);
}

/** Projecting bay window (jharokha) on a wall at z = 0 facing +z: bracket, half-octagon box, eave, small dome. */
export function jharokha(k: CityKit, f: Frame, x: number, y: number, w: number, wall: THREE.Material, trim: THREE.Material, dark: THREE.Material, domed = true): void {
  const h = w * 1.25, d = w * 0.55;
  k.put(trim, new THREE.CylinderGeometry(w * 0.5, w * 0.2, w * 0.35, 8, 1, false, 0, Math.PI).rotateY(-Math.PI / 2), f, x, y - w * 0.18, 0.02, 0, false);
  k.put(wall, new THREE.CylinderGeometry(w * 0.55, w * 0.55, h, 8, 1, false, 0, Math.PI).rotateY(-Math.PI / 2).scale(1, 1, d / (w * 0.55)), f, x, y + h / 2, 0.02, 0, false);
  k.put(dark, box(w * 0.5, h * 0.62, 0.05), f, x, y + h * 0.46, d + 0.04, 0, false);
  k.put(trim, new THREE.CylinderGeometry(w * 0.66, w * 0.7, w * 0.12, 8, 1, false, 0, Math.PI).rotateY(-Math.PI / 2).scale(1, 1, 1.1), f, x, y + h + 0.06, 0.02, 0, false);
  if (domed) k.put(trim, new THREE.SphereGeometry(w * 0.42, 8, 4, 0, Math.PI, 0, Math.PI / 2).rotateY(-Math.PI / 2), f, x, y + h + 0.1, 0.02, 0, false);
}

/** Rugged hills (noisy half-ellipsoids) with rock, dust and scrub coloured in, and the ground height on them. */
export class Hills {
  readonly list: { x: number; z: number; r: number; h: number }[] = [];
  private readonly mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, flatShading: false });
  constructor(private readonly k: CityKit, private readonly rock = new THREE.Color(0x8c6c4a), private readonly scrub = new THREE.Color(0x6f7a3e), private readonly dust = new THREE.Color(0xc9a878)) {}
  private noise(a: number, b: number): number {
    return Math.sin(a * 0.021 + b * 0.013) * Math.cos(a * 0.017 - b * 0.026) + 0.5 * Math.sin(a * 0.061 - b * 0.047) * Math.cos(b * 0.055 + a * 0.012) + 0.25 * Math.sin(a * 0.13 + b * 0.11);
  }
  add(x: number, z: number, r: number, h: number): void {
    this.list.push({ x, z, r, h });
    const g = new THREE.SphereGeometry(r, 72, 22, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, h / r, 1), p = g.getAttribute('position');
    const col = new Float32Array(p.count * 3), c = new THREE.Color();
    for (let i = 0; i < p.count; i++) {
      const px = p.getX(i) + x, pz = p.getZ(i) + z, y = p.getY(i), nz = this.noise(px, pz);
      if (y > 0.5) p.setY(i, y * (1 + 0.17 * nz));
      const fine = this.noise(px * 3.1 + 17, pz * 2.7 - 9), t = y / h;
      c.copy(this.rock).lerp(this.scrub, THREE.MathUtils.clamp(0.55 + fine * 0.6 - t * 0.5, 0, 1)).lerp(this.dust, THREE.MathUtils.clamp(0.3 - t + nz * 0.2, 0, 0.7));
      c.multiplyScalar(0.85 + 0.3 * THREE.MathUtils.clamp(fine * 0.5 + 0.5, 0, 1));
      c.toArray(col, i * 3);
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.computeVertexNormals();
    const m = new THREE.Mesh(g, this.mat);
    m.position.set(x, -0.5, z); m.receiveShadow = true;
    this.k.group.add(m);
  }
  height(x: number, z: number): number {
    let y = 0;
    for (const h of this.list) { const d = Math.hypot(x - h.x, z - h.z); if (d < h.r) y = Math.max(y, h.h * Math.sqrt(1 - (d / h.r) ** 2) * (1 + 0.17 * this.noise(x, z)) - 0.5); }
    return y;
  }
  /** Crenellated wall following points across the hills, `t` thick and `H` tall, with round bastions. */
  wall(points: [number, number][], m: THREE.Material, H = 7, t = 3, bastion = 120): void {
    let run = 0;
    for (let i = 0; i + 1 < points.length; i++) {
      const [x0, z0] = points[i], [x1, z1] = points[i + 1], L = Math.hypot(x1 - x0, z1 - z0), n = Math.max(1, Math.ceil(L / 14));
      for (let j = 0; j < n; j++) {
        const xa = x0 + (x1 - x0) * j / n, za = z0 + (z1 - z0) * j / n, xb = x0 + (x1 - x0) * (j + 1) / n, zb = z0 + (z1 - z0) * (j + 1) / n;
        const ya = this.height(xa, za), yb = this.height(xb, zb), l = Math.hypot(xb - xa, zb - za), a = Math.atan2(-(zb - za), xb - xa);
        const f = this.k.at((xa + xb) / 2, (za + zb) / 2, a), lo = Math.min(ya, yb) - 2;
        this.k.put(m, box(l + 0.6, H + Math.abs(yb - ya) + 2, t), f, 0, lo + (H + Math.abs(yb - ya) + 2) / 2, 0, 0, false);
        const top = Math.max(ya, yb) + H;
        for (let x = -l / 2 + 0.7; x < l / 2; x += 2.6) this.k.put(m, box(1.3, 1.4, t), f, x, top + 0.7, 0, 0, false);
        run += l;
        if (run > bastion) { run = 0; this.k.put(m, cyl(t * 1.6, t * 1.9, H + 5, 12), this.k.at(xb, zb), 0, yb - 2 + (H + 5) / 2, 0, 0, false); }
      }
    }
  }
}

/** Instanced trees: palms and leafy shade trees, placed as matrices. */
export function plant(k: CityKit, palms: { trunk: THREE.BufferGeometry; crown: THREE.BufferGeometry }, palmAt: THREE.Matrix4[], leafAt: THREE.Matrix4[], hue = 0.25): void {
  const instance = (geo: THREE.BufferGeometry, mat: THREE.Material, list: THREE.Matrix4[], local?: THREE.Matrix4, tint?: () => THREE.Color) => {
    if (!list.length) return;
    const m = new THREE.InstancedMesh(geo, mat, list.length), t = new THREE.Matrix4();
    list.forEach((x, i) => { m.setMatrixAt(i, local ? t.multiplyMatrices(x, local) : x); if (tint) m.setColorAt(i, tint()); });
    m.castShadow = true; m.receiveShadow = true;
    k.group.add(m);
  };
  instance(palms.trunk, k.paint(0x8a6b48, 1), palmAt); instance(palms.crown, k.paint(0x4c8238, 0.8), palmAt);
  const leaf = treeMaterials(k.aniso).leaf, col = new THREE.Color();
  instance(new THREE.CylinderGeometry(0.2, 0.34, 6, 6).translate(0, 3, 0), k.paint(0x55432f, 1), leafAt);
  instance(broadleafCrown(13), leaf, leafAt, new THREE.Matrix4().compose(V(0, 4.4, 0), new THREE.Quaternion(), V(4, 4, 4)), () => col.setHSL(hue + k.rng.next() * 0.06, 0.45, 0.36 + k.rng.next() * 0.1).clone());
}

/** A tree placed beside the road at s, if it is clear of the barrier. */
export function treeAt(k: CityKit, list: THREE.Matrix4[], s: number, side: 1 | -1, lat: number, lo: number, hi: number): void {
  const p = k.track.poseAt(s, side * lat);
  if (k.distance(p.x, -p.y) < k.B + 1.2) return;
  const h = lo + k.rng.next() * (hi - lo);
  list.push(new THREE.Matrix4().compose(V(p.x, 0, -p.y), new THREE.Quaternion().setFromAxisAngle(V(0, 1, 0), k.rng.next() * 6.28), V(h, h, h)));
}

/** A tree at a world point. */
export function treeXZ(list: THREE.Matrix4[], x: number, z: number, h: number, y = 0): void {
  list.push(new THREE.Matrix4().compose(V(x, y, z), new THREE.Quaternion().setFromAxisAngle(V(0, 1, 0), (x * 7.31 + z) % 6.28), V(h, h, h)));
}

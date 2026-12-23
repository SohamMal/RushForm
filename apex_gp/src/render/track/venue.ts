import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { Rng } from '../../sim/math/rng';
import { createProjection, type TrackModel } from '../../sim/track/trackModel';
import type { Footprint } from './scenery';
import { broadleafCrown, coniferCrown, treeMaterials } from './trees';
import type { VenueTheme } from './themes';
import { buildMonzaScenery } from './monza';
import { SweepBuilder } from './sweep';
import { buildMumbai } from './mumbai';
import { buildSahyadri } from './sahyadri';
import { buildJaipur } from './jaipur';
import { buildTaj } from './taj';
import { buildWonders } from './wonders';
import { buildDelhi } from './delhi';

/**
 * Per-circuit landmarks and vegetation (visual only). Everything keeps clear of the whole circuit;
 * nothing changes the physics. Original structures inspired by each venue, without real brands.
 * Distances are metres; `s` is arc length, `side` +1 left / -1 right of the racing direction.
 */

interface Ctx {
  track: TrackModel; aniso: number; out: Footprint[]; g: THREE.Group; rng: Rng;
  /** Circuit bounding box in three.js x/z, its centre and the radius that contains it. */
  box: THREE.Box2; cx: number; cz: number; reach: number;
}

const proj = createProjection();
const mats = new Map<string, THREE.MeshStandardMaterial>();
function mat(color: number, rough = 0.7, metal = 0, emissive = 0, glow = 1): THREE.MeshStandardMaterial {
  const key = `${color},${rough},${metal},${emissive},${glow}`;
  let m = mats.get(key);
  if (!m) { m = new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal, emissive, emissiveIntensity: glow, side: THREE.DoubleSide }); mats.set(key, m); }
  return m;
}

function mesh(parent: THREE.Object3D, geo: THREE.BufferGeometry, m: THREE.Material, x = 0, y = 0, z = 0, cast = true): THREE.Mesh {
  const o = new THREE.Mesh(geo, m);
  o.position.set(x, y, z); o.castShadow = cast; o.receiveShadow = true;
  parent.add(o);
  return o;
}
const boxGeo = (w: number, h: number, d: number) => new THREE.BoxGeometry(w, h, d);
const cyl = (r0: number, r1: number, h: number, n = 20, open = false) => new THREE.CylinderGeometry(r0, r1, h, n, 1, open);
const dome = (r: number, part = 0.5) => new THREE.SphereGeometry(r, 28, 14, 0, Math.PI * 2, 0, Math.PI * part);

/** A rod from a to b. */
function rod(parent: THREE.Object3D, a: THREE.Vector3, b: THREE.Vector3, r: number, m: THREE.Material): void {
  const d = b.clone().sub(a);
  const o = mesh(parent, cyl(r, r, d.length(), 6), m);
  o.position.copy(a).add(b).multiplyScalar(0.5);
  o.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize());
}

/** Group standing at (s, lat), local +x along the track, local +z to the right. */
function frame(c: Ctx, s: number, lat: number): THREE.Group {
  const p = c.track.poseAt(s, lat), g = new THREE.Group();
  g.position.set(p.x, 0, -p.y);
  g.rotation.y = c.track.poseAt(s, 0).heading;
  c.g.add(g);
  return g;
}

/** Nearest place beside `s` where a structure of radius `r` is clear of every part of the circuit. */
function spot(c: Ctx, s: number, side: 1 | -1, from: number, r: number): THREE.Group | null {
  const B = c.track.def.barrierOffset;
  for (let lat = B + from + r; lat < B + from + r + 260; lat += 8) {
    const p = c.track.poseAt(s, side * lat);
    c.track.project(p.x, p.y, proj);
    if (Math.abs(proj.lateral) >= B + r + 4) {
      // Reserve the ground for trees and stands.
      c.out.push({ s0: s - r, s1: s + r, side, latMax: lat + r });
      const g = frame(c, s, side * lat);
      // Turn to face the track: local +z points towards it.
      if (side > 0) return g;
      g.rotation.y += Math.PI;
      return g;
    }
  }
  return null;
}

/** Whether (x, z) is at least `d` metres from the track. */
function clearOf(c: Ctx, x: number, z: number, d: number): boolean {
  c.track.project(x, -z, proj);
  return Math.abs(proj.lateral) >= d;
}

/** Point outside the circuit on compass bearing `deg` (0 = +x), `beyond` metres past its reach. */
const bearing = (c: Ctx, deg: number, beyond: number): [number, number] =>
  [c.cx + Math.cos(deg * Math.PI / 180) * (c.reach + beyond), c.cz + Math.sin(deg * Math.PI / 180) * (c.reach + beyond)];

/* ---------------------------------------------------------------- water and horizon */

const waterMat = () => mat(0x1d5f86, 0.08, 0.85);

/** Lake, river or basin: ground cells inside an ellipse that are far enough from the track. */
function water(c: Ctx, x: number, z: number, rx: number, rz: number, clear = 14, colour = waterMat()): void {
  const B = c.track.def.barrierOffset, cell = 9, pos: number[] = [], idx: number[] = [];
  for (let i = -Math.ceil(rx / cell); i < rx / cell; i++) for (let j = -Math.ceil(rz / cell); j < rz / cell; j++) {
    const px = x + i * cell, pz = z + j * cell, mx = px + cell / 2, mz = pz + cell / 2;
    if (((mx - x) / rx) ** 2 + ((mz - z) / rz) ** 2 > 1 || !clearOf(c, mx, mz, B + clear)) continue;
    const k = pos.length / 3;
    pos.push(px, 0.03, pz, px + cell, 0.03, pz, px, 0.03, pz + cell, px + cell, 0.03, pz + cell);
    idx.push(k, k + 2, k + 1, k + 1, k + 2, k + 3);
  }
  if (!idx.length) return;
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  mesh(c.g, g, colour, 0, 0, 0, false).name = 'water';
}

/** Open sea: a half-plane beyond the circuit on bearing `deg`. */
function sea(c: Ctx, deg: number): void {
  const a = deg * Math.PI / 180, dist = c.reach + 120;
  const o = mesh(c.g, new THREE.PlaneGeometry(9000, 3000).rotateX(-Math.PI / 2), waterMat(), 0, 0.05, 0, false);
  o.position.set(c.cx + Math.cos(a) * (dist + 1500), 0.05, c.cz + Math.sin(a) * (dist + 1500));
  o.rotation.y = -a + Math.PI / 2;
  // A strip of beach at the water's edge.
  const beach = mesh(c.g, new THREE.PlaneGeometry(9000, 45).rotateX(-Math.PI / 2), mat(0xd9c594, 1), 0, 0.06, 0, false);
  beach.position.set(c.cx + Math.cos(a) * dist, 0.06, c.cz + Math.sin(a) * dist);
  beach.rotation.y = -a + Math.PI / 2;
}

/** Sailing boats and motor yachts scattered on water around (x, z). */
function boats(c: Ctx, x: number, z: number, spread: number, n: number, moored = false): void {
  const hull = mat(0xf4f4f0, 0.35), sail = mat(0xffffff, 0.8), deck = mat(0x2b4764, 0.2, 0.6);
  for (let i = 0; i < n; i++) {
    const px = x + (c.rng.next() - 0.5) * spread, pz = z + (c.rng.next() - 0.5) * spread;
    if (!clearOf(c, px, pz, c.track.def.barrierOffset + 30)) continue;
    const g = new THREE.Group(); g.position.set(px, 0, pz); g.rotation.y = c.rng.next() * 6.28; c.g.add(g);
    mesh(g, cyl(1, 0.6, 12, 8).rotateZ(Math.PI / 2), hull, 0, 0.8, 0).scale.set(1, 1.2, 2.2);
    if (moored || c.rng.next() < 0.4) { mesh(g, boxGeo(5, 1.4, 3), hull, -0.5, 2.3, 0); mesh(g, boxGeo(3, 0.9, 2.6), deck, 0, 3.3, 0); }
    else { mesh(g, cyl(0.09, 0.12, 13, 5), hull, 0, 8, 0); mesh(g, new THREE.ConeGeometry(2.6, 11, 3), sail, 1.2, 8, 0).scale.z = 0.08; }
  }
}

/** City skyline on an arc of bearings: instanced towers with lit windows. */
function city(c: Ctx, from: number, to: number, n: number, beyond: number, height: number, night = false): void {
  const cv = document.createElement('canvas'); cv.width = 64; cv.height = 128;
  const ctx = cv.getContext('2d', { willReadFrequently: true });
  if (!ctx) return;
  ctx.fillStyle = night ? '#141a2a' : '#8e9aab'; ctx.fillRect(0, 0, 64, 128);
  for (let x = 3; x < 64; x += 8) for (let y = 3; y < 128; y += 7) {
    ctx.fillStyle = night ? (c.rng.next() < 0.45 ? (c.rng.next() < 0.7 ? '#ffd98a' : '#9fd4ff') : '#1c2436') : (c.rng.next() < 0.5 ? '#3d5874' : '#c4d4e4');
    ctx.fillRect(x, y, 5, 4);
  }
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace;
  const m = new THREE.MeshStandardMaterial({ map: t, roughness: 0.35, metalness: 0.35 });
  if (night) { m.emissive.set(0xffffff); m.emissiveMap = t; m.emissiveIntensity = 0.9; }
  const towers = new THREE.InstancedMesh(boxGeo(1, 1, 1), m, n), m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), col = new THREE.Color();
  let k = 0;
  for (let i = 0; i < n; i++) {
    const [x, z] = bearing(c, from + c.rng.next() * (to - from), beyond + c.rng.next() * 260);
    const h = height * (0.35 + c.rng.next() ** 2), w = 18 + c.rng.next() * 30;
    towers.setMatrixAt(k, m4.compose(new THREE.Vector3(x, h / 2, z), q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), c.rng.next()), new THREE.Vector3(w, h, w)));
    towers.setColorAt(k++, col.setHSL(0.55 + c.rng.next() * 0.1, 0.15, 0.7 + c.rng.next() * 0.3));
  }
  towers.count = k; towers.name = 'city';
  c.g.add(towers);
}

/** A far mountain range on an arc: jagged ridge, optional snow. Drawn outside the fog, pre-hazed. */
function mountains(c: Ctx, from: number, to: number, height: number, colour: number, snow = false, jag = 1): void {
  const R = 2500, seg = 90, pos: number[] = [], col: number[] = [], idx: number[] = [];
  const base = new THREE.Color(colour), white = new THREE.Color(0xeef3fb), tmp = new THREE.Color();
  let ridge = height * 0.5;
  for (let i = 0; i <= seg; i++) {
    const a = (from + (to - from) * i / seg) * Math.PI / 180;
    ridge = THREE.MathUtils.clamp(ridge + (c.rng.next() - 0.5) * height * 0.34 * jag, height * 0.3, height);
    const h = ridge * Math.min(1, Math.min(i, seg - i) / 8);
    for (const [y, f] of [[-5, 0], [h * 0.68, 0], [h, 1]] as const) {
      pos.push(Math.cos(a) * R, y, Math.sin(a) * R);
      tmp.copy(base);
      if (snow && f && h > height * 0.55) tmp.copy(white);
      col.push(tmp.r, tmp.g, tmp.b);
    }
    if (i) for (let j = 0; j < 2; j++) { const a0 = (i - 1) * 3 + j, a1 = i * 3 + j; idx.push(a0, a1, a0 + 1, a0 + 1, a1, a1 + 1); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  const o = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, fog: false }));
  o.name = 'mountains';
  // The range is always the same distance away, like the sky.
  o.frustumCulled = false;
  o.onBeforeRender = (_r, _s, cam) => { o.position.set(cam.position.x, 0, cam.position.z); o.updateMatrixWorld(); };
  c.g.add(o);
}

/* ---------------------------------------------------------------- reusable landmarks */

/** Footbridge or gantry building across the road. */
function overpass(c: Ctx, s: number, body: THREE.Material, deckH = 3, depth = 6, towers = false, clearH = 8.6): THREE.Group {
  const B = c.track.def.barrierOffset, g = frame(c, s, 0), w = 2 * B + 4;
  mesh(g, boxGeo(depth, deckH, w), body, 0, clearH + deckH / 2, 0);
  for (const z of [-w / 2, w / 2]) {
    mesh(g, boxGeo(depth * 0.7, clearH, 2), body, 0, clearH / 2, z);
    if (towers) { mesh(g, boxGeo(depth * 1.4, 34, 7), body, 0, 17, z * 1.07); mesh(g, boxGeo(depth * 1.9, 4, 11), mat(0xb4232e, 0.5), 0, 36, z * 1.07); }
  }
  mesh(g, boxGeo(depth + 0.2, deckH * 0.45, w * 0.96), mat(0x24435e, 0.12, 0.8), 0, clearH + deckH * 0.6, 0);
  c.out.push({ s0: s - 14, s1: s + 14, side: 1, latMax: B + 14 }, { s0: s - 14, s1: s + 14, side: -1, latMax: B + 14 });
  return g;
}

function ferrisWheel(c: Ctx, s: number, side: 1 | -1, r = 34): void {
  const g = spot(c, s, side, 14, r);
  if (!g) return;
  const steel = mat(0xe8ecf0, 0.4, 0.5), hub = new THREE.Vector3(0, r + 5, 0);
  mesh(g, new THREE.TorusGeometry(r, 0.45, 8, 56), steel, 0, hub.y, 0);
  const cabins = [0xd83a3a, 0x2f6fd0, 0xf2c230, 0x2fa56a].map((h) => mat(h, 0.5, 0, h, 0.35));
  for (let i = 0; i < 24; i++) {
    const a = i / 24 * Math.PI * 2, p = new THREE.Vector3(Math.cos(a) * r, hub.y + Math.sin(a) * r, 0);
    rod(g, hub, p, 0.14, steel);
    mesh(g, boxGeo(3, 2.6, 2.6), cabins[i % 4], p.x, p.y - 1.6, 0);
  }
  for (const x of [-r * 0.55, r * 0.55]) for (const z of [-3, 3]) rod(g, new THREE.Vector3(x, 0, z), new THREE.Vector3(0, hub.y, z * 0.3), 0.6, steel);
}

function balloons(c: Ctx, n: number): void {
  const colours = [0xd8423a, 0xf0b428, 0x2f78c8, 0x8a4ac0, 0x2f9a68, 0xee6f2a];
  for (let i = 0; i < n; i++) {
    const [x, z] = bearing(c, c.rng.next() * 360, -150 + c.rng.next() * 400);
    const g = new THREE.Group(); g.position.set(x, 75 + c.rng.next() * 90, z); c.g.add(g);
    const col = colours[i % colours.length];
    mesh(g, new THREE.SphereGeometry(9, 20, 14), mat(col, 0.6), 0, 0, 0, false).scale.y = 1.15;
    mesh(g, new THREE.TorusGeometry(8.4, 1.3, 8, 28).rotateX(Math.PI / 2), mat(0xf6f2e6, 0.6), 0, -1.5, 0, false);
    mesh(g, cyl(5.5, 1.6, 6, 14, true), mat(col, 0.6), 0, -11, 0, false);
    mesh(g, boxGeo(2.4, 2, 2.4), mat(0x6b4a2c, 1), 0, -17, 0, false);
  }
}

function fireworks(c: Ctx, n: number): void {
  for (const colour of [0xff6a5a, 0x7ad0ff, 0xffe07a, 0xc890ff]) {
    const pos: number[] = [];
    for (let i = 0; i < n; i++) {
      const [x, z] = bearing(c, c.rng.next() * 360, -100 + c.rng.next() * 260), y = 90 + c.rng.next() * 90;
      for (let k = 0; k < 90; k++) {
        const u = c.rng.next() * 2 - 1, a = c.rng.next() * 6.28, r = 16 + c.rng.next() * 3, q = Math.sqrt(1 - u * u);
        for (const f of [1, 0.82, 0.62]) pos.push(x + q * Math.cos(a) * r * f, y + u * r * f, z + q * Math.sin(a) * r * f);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    c.g.add(new THREE.Points(g, new THREE.PointsMaterial({ color: colour, size: 2.2, fog: false })));
  }
}

/** Soft round light texture (white centre fading out) for halos and pools. */
function glowTexture(): THREE.CanvasTexture {
  const cv = document.createElement('canvas'); cv.width = cv.height = 128;
  const ctx = cv.getContext('2d', { willReadFrequently: true });
  if (ctx) {
    const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
    g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.18, 'rgba(255,255,255,0.55)'); g.addColorStop(0.5, 'rgba(255,255,255,0.12)'); g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, 128, 128);
  }
  return new THREE.CanvasTexture(cv);
}

/** Floodlight masts around the whole lap, for night circuits: lit heads, glow halos and pools of light on the ground. */
function floodlights(c: Ctx, spacing = 110): void {
  const B = c.track.def.barrierOffset, pole = mat(0x8a93a0, 0.4, 0.7), lamp = mat(0xffffff, 0.3, 0, 0xfff4da, 2.6);
  const poles: THREE.BufferGeometry[] = [], heads: THREE.BufferGeometry[] = [], halos: number[] = [], pools: THREE.BufferGeometry[] = [];
  for (let s = 0, i = 0; s < c.track.length; s += spacing, i++) {
    const side = i % 2 ? 1 : -1, p = c.track.poseAt(s, side * (B + 6));
    if (!clearOf(c, p.x, -p.y, B + 3)) continue;
    const h = c.track.poseAt(s, 0).heading, t = c.track.poseAt(s, side * (B - 14));
    poles.push(cyl(0.2, 0.34, 26, 6).translate(p.x, 13, -p.y));
    heads.push(boxGeo(5, 1.8, 0.6).rotateY(h).translate(p.x, 26.5, -p.y));
    halos.push(p.x, 26.5, -p.y);
    // The pool lands on the track side of the mast, where the lamp points.
    pools.push(new THREE.PlaneGeometry(64, 64).rotateX(-Math.PI / 2).translate(t.x, 0.09, -t.y));
  }
  if (!poles.length) return;
  mesh(c.g, mergeGeometries(poles)!, pole, 0, 0, 0, false);
  mesh(c.g, mergeGeometries(heads)!, lamp, 0, 0, 0, false);
  const tex = glowTexture();
  const pg = new THREE.BufferGeometry();
  pg.setAttribute('position', new THREE.Float32BufferAttribute(halos, 3));
  c.g.add(new THREE.Points(pg, new THREE.PointsMaterial({ map: tex, color: 0xfff0d0, size: 30, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false })));
  const pool = new THREE.Mesh(mergeGeometries(pools)!, new THREE.MeshBasicMaterial({ map: tex, color: 0xffe8c0, transparent: true, opacity: 0.2, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
  pool.renderOrder = 2;
  c.g.add(pool);
}

/** Rows of garages' roof replaced by a signature roof over the pit building. */
function pitRoof(c: Ctx, m: THREE.Material, profile: [number, number][], s0 = -130, s1 = 110): void {
  const f = c.track.pit ? c.track.pit.garageRight : c.track.def.barrierOffset + 13;
  const b = new SweepBuilder(c.track).add(s0, s1, -1, profile.map(([lat, y], i) => ({ lat: f + lat, y, v: i })), 12, 4);
  mesh(c.g, b.build(), m);
}

function tower(c: Ctx, s: number, side: 1 | -1, h: number, body: THREE.Material, top: THREE.Material, topR = 9): THREE.Group | null {
  const g = spot(c, s, side, 8, topR);
  if (!g) return null;
  mesh(g, cyl(topR * 0.28, topR * 0.42, h, 16), body, 0, h / 2, 0);
  mesh(g, cyl(topR, topR * 0.7, h * 0.14, 28), top, 0, h, 0);
  mesh(g, cyl(topR * 1.04, topR * 1.04, h * 0.045, 28, true), mat(0x1f3c58, 0.1, 0.85), 0, h, 0);
  mesh(g, cyl(0.2, 0.3, h * 0.22, 6), body, 0, h * 1.18, 0);
  return g;
}

function sphereLandmark(g: THREE.Object3D, r: number): void {
  const geo = new THREE.IcosahedronGeometry(r, 3);
  const o = new THREE.LineSegments(new THREE.WireframeGeometry(geo), new THREE.LineBasicMaterial({ color: 0xdfe6ee }));
  o.position.y = r * 0.72;
  g.add(o);
  mesh(g, new THREE.IcosahedronGeometry(r * 0.985, 3), new THREE.MeshStandardMaterial({ color: 0x9fc0da, transparent: true, opacity: 0.28, roughness: 0.1, metalness: 0.7 }), 0, r * 0.72, 0, false);
}

/** Cluster of houses with pitched or flat roofs. */
function houses(c: Ctx, s: number, side: 1 | -1, n: number, walls: number[], roof: number | null, spread = 70): void {
  const g = spot(c, s, side, 12, spread * 0.75); // the square cluster's corners
  if (!g) return;
  for (let i = 0; i < n; i++) {
    const x = (c.rng.next() - 0.5) * spread, z = (c.rng.next() - 0.5) * spread, w = 6 + c.rng.next() * 5, h = 4 + c.rng.next() * 6;
    mesh(g, boxGeo(w, h, w * 0.8), mat(walls[i % walls.length], 0.9), x, h / 2, z);
    if (roof !== null) mesh(g, new THREE.ConeGeometry(w * 0.72, 3.6, 4).rotateY(Math.PI / 4), mat(roof, 0.85), x, h + 1.8, z);
    else mesh(g, boxGeo(w + 0.4, 0.3, w * 0.8 + 0.4), mat(0xd8d2c4, 0.9), x, h + 0.15, z);
  }
}

/* ---------------------------------------------------------------- vegetation */

/** Palm: curved trunk and drooping fronds, merged into two geometries for instancing. */
function palmGeometry(): { trunk: THREE.BufferGeometry; crown: THREE.BufferGeometry } {
  const parts: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 6; i++) parts.push(cyl(0.2 - i * 0.012, 0.23 - i * 0.012, 1.6, 7).translate(0.045 * i * i, 0.8 + i * 1.55, 0));
  const fronds: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 9; i++) {
    const f = new THREE.PlaneGeometry(4.6, 1.3, 8, 1), p = f.getAttribute('position');
    for (let k = 0; k < p.count; k++) {
      const t = (p.getX(k) + 2.3) / 4.6;
      p.setXYZ(k, t * 4.6, 1.2 * t - 3 * t * t, p.getY(k) * Math.sin(Math.PI * Math.min(0.94, t + 0.06)));
    }
    f.computeVertexNormals();
    fronds.push(f.rotateY(i / 9 * Math.PI * 2 + (i % 2) * 0.2).translate(1.6, 9.4, 0));
  }
  return { trunk: mergeGeometries(parts)!, crown: mergeGeometries(fronds)! };
}

/** Woodland behind the barriers in 16 lap sectors (out-of-view sectors are not drawn). */
function woodland(c: Ctx, v: VenueTheme): void {
  const { perSector, broad, pine, palm, bush, depth } = v.trees;
  const g = new THREE.Group();
  g.name = 'woodland';
  c.g.add(g);
  const track = c.track, B = track.def.barrierOffset, L = track.length, rng = new Rng(1922);
  const tm = treeMaterials(c.aniso), palms = palmGeometry();
  const kinds: { geo: THREE.BufferGeometry; mat: THREE.Material; share: number }[] = [
    { geo: broadleafCrown(13), mat: tm.leaf, share: broad / 2 }, { geo: broadleafCrown(29), mat: tm.leaf, share: broad / 2 },
    { geo: coniferCrown(9), mat: tm.needle, share: pine },
    { geo: palms.crown, mat: mat(0x3f7a34, 0.8), share: palm },
    { geo: broadleafCrown(3), mat: tm.leaf, share: bush },
  ];
  const trunkGeo = new THREE.CylinderGeometry(0.2, 0.34, 1, 6).translate(0, 0.5, 0);
  const trunkMat = mat(0x55432f, 1), palmTrunk = mat(0x8a6b48, 1);
  const blocked = (s: number, lat: number) => c.out.some((f) => (lat > 0 ? 1 : -1) === f.side && Math.abs(lat) < f.latMax + 5 && track.wrapS(s - f.s0) <= f.s1 - f.s0);
  const SECTORS = 16, m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), col = new THREE.Color();
  const water = c.g.children.filter((o) => o.name === 'water'), ray = new THREE.Raycaster(new THREE.Vector3(), new THREE.Vector3(0, -1, 0));
  const wet = (x: number, z: number) => { if (!water.length) return false; ray.ray.origin.set(x, 5, z); return ray.intersectObjects(water, false).length > 0; };
  for (let sector = 0; sector < SECTORS && perSector; sector++) {
    const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, perSector), trunksP = new THREE.InstancedMesh(palms.trunk, palmTrunk, perSector);
    const crowns = kinds.map((k) => new THREE.InstancedMesh(k.geo, k.mat, k.share > 0 ? perSector : 0));
    const used = kinds.map(() => 0);
    let n = 0, nt = 0, np = 0;
    for (let tries = 0; tries < perSector * 6 && n < perSector; tries++) {
      const s = ((sector + rng.next()) / SECTORS) * L, side = rng.next() < 0.5 ? 1 : -1;
      // Keep the start straight open for the stands and the pit complex.
      if (s < 420 || s > L - 420) continue;
      const p = track.poseAt(s, side * (B + 3.5 + Math.pow(rng.next(), 1.6) * depth));
      track.project(p.x, p.y, proj);
      if (Math.abs(proj.lateral) < B + 3 || blocked(proj.s, proj.lateral) || wet(p.x, -p.y)) continue;
      let r = rng.next(), kind = 0;
      while (kind < kinds.length - 1 && (r -= kinds[kind].share) > 0) kind++;
      const h = 0.8 + rng.next() * 0.55;
      q.setFromAxisAngle(up, rng.next() * 6.28);
      n++;
      if (kind === 3) {
        m4.compose(new THREE.Vector3(p.x, 0, -p.y), q, new THREE.Vector3(h, h, h));
        trunksP.setMatrixAt(np++, m4);
        col.setRGB(0.8 + rng.next() * 0.2, 1, 0.75);
      } else if (kind === 2) {
        trunks.setMatrixAt(nt++, m4.compose(new THREE.Vector3(p.x, 0, -p.y), q, new THREE.Vector3(h, 6 * h, h)));
        m4.compose(new THREE.Vector3(p.x, 3 * h, -p.y), q, new THREE.Vector3(3.6 * h, 16 * h, 3.6 * h));
        col.setHSL(0.33 + rng.next() * 0.05, 0.38, 0.22 + rng.next() * 0.07);
      } else if (kind === 4) {
        m4.compose(new THREE.Vector3(p.x, -0.4, -p.y), q, new THREE.Vector3(1.7 * h, 0.9 * h, 1.7 * h));
        col.setHSL(0.19 + rng.next() * 0.08, 0.35, 0.34 + rng.next() * 0.14);
      } else {
        trunks.setMatrixAt(nt++, m4.compose(new THREE.Vector3(p.x, 0, -p.y), q, new THREE.Vector3(h, 6 * h, h)));
        const rad = 4.6 * h;
        m4.compose(new THREE.Vector3(p.x, 3.2 * h, -p.y), q, new THREE.Vector3(rad, rad * (1.15 + rng.next() * 0.4), rad));
        col.setHSL(0.23 + rng.next() * 0.08, 0.4 + rng.next() * 0.15, 0.34 + rng.next() * 0.12);
      }
      crowns[kind].setMatrixAt(used[kind], m4);
      crowns[kind].setColorAt(used[kind]++, col);
    }
    trunks.count = nt; trunksP.count = np;
    crowns.forEach((mm, k) => { mm.count = used[k]; });
    for (const o of [trunks, trunksP, ...crowns]) {
      if (!o.count) continue;
      o.receiveShadow = true;
      o.computeBoundingSphere();
      g.add(o);
    }
  }
}

/** Rolling sand dunes with marram tufts, for the seaside circuit. */
function dunes(c: Ctx, n: number): void {
  const sand = mat(0xd8c08a, 1), grass = mat(0x9a9a5a, 1);
  const B = c.track.def.barrierOffset;
  for (let i = 0; i < n; i++) {
    const s = c.rng.next() * c.track.length, side = c.rng.next() < 0.5 ? 1 : -1, r = 10 + c.rng.next() * 16;
    const p = c.track.poseAt(s, side * (B + r + 5 + c.rng.next() * 60));
    if (!clearOf(c, p.x, -p.y, B + r + 10) || c.out.some((f) => f.side === side && c.track.wrapS(s - f.s0 + r) <= f.s1 - f.s0 + 2 * r)) continue;
    const g = new THREE.Group(); g.position.set(p.x, -1, -p.y); g.rotation.y = c.rng.next() * 6.28; c.g.add(g);
    const h = 0.3 + c.rng.next() * 0.3;
    mesh(g, dome(r), sand, 0, 0, 0, false).scale.set(1, h, 0.7);
    mesh(g, dome(r * 0.6), grass, r * 0.1, r * h * 0.55, 0, false).scale.set(1, h * 0.55, 0.6);
  }
}

/* ---------------------------------------------------------------- circuits */

const white = () => mat(0xeef0f2, 0.45, 0.15), steel = () => mat(0x9aa2ab, 0.35, 0.7), concrete = () => mat(0xbab4a8, 0.9);

const LANDMARKS: Record<string, (c: Ctx) => void> = {
  mexico(c) {
    // Stadium section: a tall bowl of colourful tiers around the slow final sector.
    const s0 = c.track.length * 0.78;
    for (let i = 0; i < 9; i++) for (const side of [1, -1] as const) {
      const g = spot(c, s0 + i * 37, side, 10, 17);
      if (!g) continue;
      [0x1f8a52, 0xf1efe8, 0xc8303a, 0xe67a22].forEach((h, k) => mesh(g, boxGeo(34, 4.5, 7), mat(h, 0.8), 0, 4 + k * 4.5, -k * 6));
      mesh(g, boxGeo(36, 1.2, 30), white(), 0, 27, -12).rotation.x = -0.12;
    }
    overpass(c, c.track.length * 0.82, mat(0xd6417f, 0.6), 2.6, 5);
    city(c, 180, 360, 150, 420, 90);
    mountains(c, 0, 360, 260, 0x8f93ab, false, 0.8);
    balloons(c, 6);
  },
  silverstone(c) {
    // The sweeping winged pit roof, airfield hangars and runway, windsocks and a big wheel.
    pitRoof(c, white(), [[-6, 13], [3, 19], [12, 14.5], [24, 17]]);
    for (const [s, side] of [[900, 1], [1800, -1], [3000, 1], [4200, -1]] as const) {
      const g = spot(c, s, side, 40, 26);
      if (!g) continue;
      mesh(g, new THREE.CylinderGeometry(14, 14, 40, 20, 1, false, -Math.PI / 2, Math.PI).rotateZ(Math.PI / 2), mat(0x8b96a0, 0.5, 0.5));
      mesh(g, boxGeo(40, 0.1, 70), mat(0x54575b, 0.95), 0, 0.05, 55, false);
    }
    ferrisWheel(c, 2500, 1, 26);
    tower(c, 120, 1, 30, white(), white(), 7);
    balloons(c, 3);
  },
  sakhir(c) {
    // Desert night: floodlights, the round VIP tower, tented roofs, dunes and fireworks.
    floodlights(c, 90);
    const t = tower(c, 330, 1, 46, mat(0xd9b98a, 0.7, 0, 0x8a5a22, 0.5), mat(0xf2e3c4, 0.5, 0, 0xffc477, 0.8), 13);
    if (t) for (let k = 1; k < 7; k++) mesh(t, new THREE.TorusGeometry(5.6, 0.35, 8, 32).rotateX(Math.PI / 2), mat(0xffffff, 0.4, 0, 0xffd28a, 1.6), 0, k * 6, 0);
    for (let i = 0; i < 6; i++) {
      const g = spot(c, -220 + i * 75, 1, 30, 14);
      if (g) { mesh(g, new THREE.ConeGeometry(15, 8, 8), mat(0xf4efe2, 0.6, 0, 0x6a5a3a, 0.6), 0, 20, 0); mesh(g, cyl(0.4, 0.4, 16, 6), steel(), 0, 8, 0); }
    }
    dunes(c, 90);
    mountains(c, 190, 330, 90, 0x2a2433, false, 0.5);
    fireworks(c, 3);
  },
  melbourne(c) {
    // Park lake in the middle of the lap, city towers behind, sailing boats.
    water(c, c.cx, c.cz, c.reach * 0.55, c.reach * 0.3, 18);
    boats(c, c.cx, c.cz, c.reach * 0.7, 26);
    city(c, 200, 300, 110, 260, 190);
    ferrisWheel(c, 1900, 1, 24);
    balloons(c, 7);
  },
  montreal(c) {
    // Island in the river: water all round the far side, city across it, the geodesic sphere and casino.
    sea(c, 90); sea(c, 270);
    water(c, c.cx, c.cz, c.reach * 0.9, c.reach * 0.22, 20);
    const g = spot(c, 700, 1, 24, 36);
    if (g) sphereLandmark(g, 34);
    const k = spot(c, 2600, -1, 20, 30);
    if (k) for (let i = 0; i < 5; i++) { mesh(k, boxGeo(10, 16 + (i % 3) * 7, 14), mat(i % 2 ? 0xd9a441 : 0xf0ede4, 0.35, 0.4), -22 + i * 11, 8 + (i % 3) * 3.5, 0); }
    city(c, 60, 130, 120, 520, 150);
    boats(c, c.cx, c.cz + c.reach + 320, 700, 30);
  },
  yasmarina(c) {
    // Marina full of yachts, the lit hotel shell over the road, floodlights, city and fireworks.
    floodlights(c, 120);
    const s = c.track.length * 0.66;
    water(c, c.track.poseAt(s, 0).x, -c.track.poseAt(s, 0).y, 330, 260, 12, mat(0x123a66, 0.06, 0.9));
    boats(c, c.track.poseAt(s, 0).x, -c.track.poseAt(s, 0).y, 560, 90, true);
    const B = c.track.def.barrierOffset;
    // The hotel's light shell over the road: thin ribs whose colour drifts slowly between teal, violet and rose.
    const ribMat = new THREE.MeshStandardMaterial({ color: 0x111111, emissive: 0x22d3ee, emissiveIntensity: 1.1, roughness: 0.4 });
    for (let i = 0; i <= 9; i++) {
      const g = frame(c, s - 45 + i * 10, 0);
      const rib = mesh(g, new THREE.TorusGeometry(B + 7, 0.22, 6, 44, Math.PI).rotateY(Math.PI / 2), ribMat, 0, 0.4, 0, false);
      if (i === 0) rib.onBeforeRender = () => { ribMat.emissive.setHSL((0.5 + 0.22 * Math.sin(performance.now() / 5000)) % 1, 1, 0.5); };
    }
    for (const side of [1, -1] as const) {
      const g = frame(c, s, side * (B + 24));
      c.out.push({ s0: s - 70, s1: s + 70, side, latMax: B + 40 });
      mesh(g, boxGeo(100, 24, 14), mat(0x9fb2cc, 0.25, 0.6, 0x2a3f66, 0.8), 0, 12, 0);
      for (let k = 1; k < 6; k++) mesh(g, boxGeo(101, 0.5, 14.4), mat(0xffffff, 0.3, 0, 0xffd9a0, 1.4), 0, k * 4, 0, false);
    }
    ferrisWheel(c, 600, 1, 30);
    city(c, 130, 230, 90, 420, 170, true);
    fireworks(c, 4);
  },
  shanghai(c) {
    // The two red-capped towers with the media bridge over the main straight, lotus roofs, skyline.
    overpass(c, 150, white(), 6, 10, true, 12);
    for (let i = 0; i < 9; i++) {
      const g = spot(c, 1500 + (i % 3) * 60, -1, 20 + Math.floor(i / 3) * 34, 13);
      if (g) { mesh(g, cyl(0.6, 0.9, 13, 8), steel(), 0, 6.5, 0); mesh(g, dome(14, 0.32), white(), 0, 4, 0); }
    }
    water(c, c.cx, c.cz, c.reach * 0.4, c.reach * 0.25, 22, mat(0x3f6d70, 0.12, 0.7));
    city(c, 20, 160, 200, 360, 210);
  },
  sepang(c) {
    // Big leaf-shaped canopies over the grandstands and the lotus tower; jungle all round.
    for (let i = 0; i < 8; i++) {
      const g = frame(c, -240 + i * 68, c.track.def.barrierOffset + 24);
      const geo = new THREE.SphereGeometry(30, 24, 8, -0.55, 1.1, Math.PI * 0.3, Math.PI * 0.4);
      const leaf = mesh(g, geo, white(), 0, 20, 0);
      leaf.scale.set(1.2, 0.35, 0.9); leaf.rotation.set(-0.25, Math.PI / 2, 0);
      mesh(g, cyl(0.6, 1, 22, 8), steel(), 0, 11, -8);
    }
    const t = tower(c, 420, -1, 38, white(), mat(0xf4efe4, 0.4), 8);
    if (t) for (let k = 0; k < 8; k++) mesh(t, new THREE.ConeGeometry(3.4, 11, 6), mat(0xe8e2d0, 0.5), Math.cos(k * 0.785) * 8, 42, Math.sin(k * 0.785) * 8).rotation.set(Math.sin(k * 0.785) * 0.7, 0, -Math.cos(k * 0.785) * 0.7);
    mountains(c, 0, 360, 150, 0x6f8f86, false, 0.6);
    balloons(c, 4);
  },
  hockenheim(c) {
    // Huge stadium stands around the arena section and a ring of tall floodlights in the pine forest.
    for (let i = 0; i < 8; i++) {
      const g = spot(c, c.track.length - 620 + i * 62, 1, 26, 16);
      if (!g) continue;
      for (let k = 0; k < 6; k++) mesh(g, boxGeo(56, 3.2, 6), mat(k % 2 ? 0x9aa0a8 : 0xc4c9d0, 0.8), 0, 3 + k * 3.2, -k * 4.6);
      mesh(g, boxGeo(58, 0.8, 34), mat(0x2c3138, 0.5, 0.4), 0, 27, -14).rotation.x = -0.1;
      for (const x of [-24, 24]) mesh(g, cyl(0.35, 0.45, 27, 8), steel(), x, 13.5, -30);
    }
    tower(c, 150, -1, 26, white(), mat(0xc8303a, 0.5), 6);
    balloons(c, 3);
  },
  sochi(c) {
    // Olympic park beside the sea: domed arenas, the torch tower, mountains behind.
    sea(c, 90);
    for (const [s, side, r, h] of [[500, 1, 46, 0x9fc4e0], [1500, -1, 34, 0xd9dde2], [2500, 1, 30, 0xc9a35a], [3600, -1, 42, 0xe8ecf0]] as const) {
      const g = spot(c, s, side, 18, r);
      if (!g) continue;
      mesh(g, cyl(r, r, r * 0.22, 40), white(), 0, r * 0.11, 0);
      mesh(g, dome(r), mat(h, 0.25, 0.55), 0, r * 0.22, 0).scale.y = 0.45;
    }
    const t = spot(c, 250, 1, 30, 12);
    if (t) {
      mesh(t, cyl(1.2, 6, 62, 12), mat(0xc9d4de, 0.3, 0.6), 0, 31, 0);
      mesh(t, new THREE.ConeGeometry(4.5, 12, 12), mat(0xff8a2a, 0.5, 0, 0xff6a10, 2.4), 0, 68, 0);
    }
    mountains(c, 200, 340, 330, 0x7a7a9c, true);
    boats(c, c.cx, c.cz + c.reach + 340, 700, 24);
    fireworks(c, 2);
  },
  budapest(c) {
    // A natural bowl in the hills: red-roofed villages, water park slides and vineyards' poplars.
    for (const [s, side] of [[700, 1], [1600, -1], [2700, 1], [3500, -1]] as const) houses(c, s, side, 16, [0xf2ead8, 0xe8c98a, 0xd9e0d0], 0xb4482e);
    const g = spot(c, 2100, 1, 20, 26);
    if (g) {
      water(c, g.position.x, g.position.z, 30, 24, 4, mat(0x2fb6d4, 0.08, 0.6));
      [0xe8423a, 0xf2b428, 0x2f78c8].forEach((h, i) => {
        const pts = Array.from({ length: 24 }, (_, k) => new THREE.Vector3(-18 + i * 14 + Math.sin(k / 3) * 7, 20 - k * 0.83, -16 + k * 1.3));
        mesh(g, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 48, 1.2, 8), mat(h, 0.3));
        mesh(g, cyl(0.6, 0.6, 20, 8), steel(), pts[0].x, 10, pts[0].z);
      });
    }
    city(c, 250, 310, 50, 700, 70);
    balloons(c, 5);
  },
  catalunya(c) {
    // Saw-tooth mountain, the tall timing tower, farmhouses and tiled roofs.
    mountains(c, 20, 160, 330, 0x9a8a92, false, 1.9);
    mountains(c, 180, 360, 140, 0x8d97ac, false, 0.7);
    tower(c, 100, -1, 46, concrete(), mat(0x2a3038, 0.4, 0.6), 6);
    for (const [s, side] of [[1000, 1], [2400, -1], [3600, 1]] as const) houses(c, s, side, 7, [0xe9d3a8, 0xdcb98a], 0xb45a34, 44);
    balloons(c, 5);
  },
  zandvoort(c) {
    // North Sea, dunes on every side, beach houses, a lighthouse, a water tower and wind turbines.
    sea(c, 180);
    dunes(c, 260);
    houses(c, 500, 1, 14, [0x3f7fc0, 0xf2efe6, 0xd8583a, 0xf2c230], 0x3a3f48);
    const l = spot(c, 1500, 1, 30, 8);
    if (l) {
      for (let k = 0; k < 6; k++) mesh(l, cyl(4.2 - k * 0.35 - 0.35, 4.2 - k * 0.35, 6, 16), mat(k % 2 ? 0xf2f0ea : 0xc8303a, 0.6), 0, 3 + k * 6, 0);
      mesh(l, cyl(2.6, 2.6, 3.6, 12), mat(0xfff0b0, 0.2, 0, 0xffd870, 2), 0, 38, 0);
      mesh(l, new THREE.ConeGeometry(3.2, 3, 12), mat(0x2a3038, 0.5), 0, 41.3, 0);
    }
    for (let i = 0; i < 9; i++) {
      const [x, z] = bearing(c, 145 + i * 9, 520 + (i % 3) * 80);
      const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = Math.PI / 2; c.g.add(g);
      mesh(g, cyl(1.2, 2.4, 80, 10), white(), 0, 40, 0, false);
      for (let k = 0; k < 3; k++) { const b = new THREE.Group(); b.position.set(0, 80, 2); b.rotation.z = k * 2.094 + i; g.add(b); mesh(b, boxGeo(1.8, 34, 0.4), white(), 0, 17, 0, false); }
    }
  },
  austin(c) {
    // The tall curving observation tower with red ribs, the amphitheatre, ranches and hot-air balloons.
    const g = spot(c, c.track.length * 0.62, 1, 24, 18);
    if (g) {
      mesh(g, cyl(2.2, 2.2, 76, 12), white(), 0, 38, 0);
      const red = mat(0xc8262e, 0.45, 0.2);
      for (let k = -5; k <= 5; k++) {
        const curve = new THREE.CatmullRomCurve3([new THREE.Vector3(k * 1.1, 80, -2), new THREE.Vector3(k * 0.7, 55, -5), new THREE.Vector3(k * 0.9, 30, 3), new THREE.Vector3(k * 2.6, 0, 16)]);
        mesh(g, new THREE.TubeGeometry(curve, 40, 0.32, 6), red);
      }
      mesh(g, boxGeo(16, 1.2, 11), white(), 0, 77, 0);
      mesh(g, cyl(14, 14, 3, 24), mat(0x24282e, 0.8), 0, 1.5, 34);
    }
    for (const [s, side] of [[900, -1], [3200, 1]] as const) houses(c, s, side, 6, [0x9a4a34, 0xd8cbb0], 0x6a6e74, 40);
    city(c, 250, 290, 30, 800, 130);
    mountains(c, 0, 360, 70, 0xb08a86, false, 0.3);
    balloons(c, 9);
    fireworks(c, 1);
  },
  saopaulo(c) {
    // Lakes, the crowded coloured hillside houses and the city skyline all around.
    water(c, c.cx, c.cz, c.reach * 0.5, c.reach * 0.24, 20, mat(0x3a6a78, 0.1, 0.75));
    for (let i = 0; i < 9; i++) houses(c, 500 + i * 410, i % 2 ? 1 : -1, 34, [0xe8a13a, 0x4a9ac8, 0xd8584a, 0xf0e6d0, 0x5ab080, 0xe87aa0], null, 76);
    city(c, 0, 360, 260, 340, 140);
    balloons(c, 3);
  },
  spielberg(c) {
    // The Alps with snow, chalets, a church spire, and a great steel arch sculpture above the infield.
    mountains(c, 0, 360, 430, 0x67799c, true, 1.2);
    for (const [s, side] of [[600, 1], [1500, -1], [2600, 1], [3500, -1]] as const) houses(c, s, side, 8, [0xf4efe2, 0xb98a5a], 0x5a3a2a, 46);
    const ch = spot(c, 2000, 1, 40, 12);
    if (ch) { mesh(ch, boxGeo(9, 26, 9), mat(0xf4f1e8, 0.9), 0, 13, 0); mesh(ch, new THREE.ConeGeometry(7, 18, 8), mat(0x3f6a5a, 0.6), 0, 35, 0); }
    const g = spot(c, 900, 1, 14, 26);
    if (g) {
      mesh(g, new THREE.TorusGeometry(22, 1.6, 12, 60, Math.PI), mat(0xc87a32, 0.35, 0.9), 0, 1, 0);
      mesh(g, new THREE.TorusGeometry(15, 1, 10, 48, Math.PI), mat(0x8a9098, 0.3, 0.9), 0, 1, 2);
    }
    balloons(c, 6);
  },
  spa(c) {
    // Ardennes forest: village roofs, a stone abbey tower, chalets, hill ridges and mist over the trees.
    mountains(c, 0, 360, 150, 0x5f7474, false, 0.6);
    for (const [s, side] of [[900, 1], [2600, -1], [4400, 1], [5800, -1]] as const) houses(c, s, side, 9, [0xa59a8a, 0xd8cdb8, 0x8a4a3a], 0x3a3e46, 50);
    const a = spot(c, 250, 1, 46, 16);
    if (a) {
      mesh(a, boxGeo(24, 14, 12), mat(0x9a9086, 0.95), 0, 7, 0);
      mesh(a, boxGeo(8, 32, 8), mat(0x8a8076, 0.95), -14, 16, 0);
      mesh(a, new THREE.ConeGeometry(6.4, 13, 4).rotateY(Math.PI / 4), mat(0x33384a, 0.6), -14, 38.5, 0);
    }
    // Signature kerb-side footbridge before the long climb.
    overpass(c, 700, concrete(), 2.4, 4);
    balloons(c, 2);
  },
};

export function buildVenue(track: TrackModel, v: VenueTheme, footprints: Footprint[], aniso: number): THREE.Group {
  const g = new THREE.Group();
  g.name = 'venue';
  const pts = Array.from({ length: track.path.count }, (_, i) => new THREE.Vector2(track.path.x[i], -track.path.y[i]));
  const box = new THREE.Box2().setFromPoints(pts), centre = box.getCenter(new THREE.Vector2());
  const reach = Math.max(...pts.map((p) => p.distanceTo(centre)));
  const c: Ctx = { track, aniso, out: footprints, g, rng: new Rng(2026), box, cx: centre.x, cz: centre.y, reach };
  const id = track.def.id;
  if (id === 'monza') g.add(buildMonzaScenery(track, footprints, aniso));
  else if (id === 'mumbai') g.add(buildMumbai(track, footprints, aniso, palmGeometry()));
  else if (id === 'sahyadri') g.add(buildSahyadri(track, footprints, aniso));
  else if (id === 'jaipur') g.add(buildJaipur(track, footprints, aniso, palmGeometry()));
  else if (id === 'taj') g.add(buildTaj(track, footprints, aniso, palmGeometry()));
  else if (id === 'wonders') g.add(buildWonders(track, footprints, aniso));
  else if (id === 'delhi') g.add(buildDelhi(track, footprints, aniso));
  else LANDMARKS[id]?.(c);
  woodland(c, v); // last: it avoids every footprint and the water
  return g;
}

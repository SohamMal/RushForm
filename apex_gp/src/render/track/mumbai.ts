import * as THREE from 'three';
import type { TrackModel } from '../../sim/track/trackModel';
import type { Rng } from '../../sim/math/rng';
import { lalbaugchaRaja } from './lalbaugRaja';
import { afloat, cruiseShip, mirrorSky, runningSea, spray, swell } from './seaside';
import { chainShaderPatch } from './shaderPatch';
import { createProjection } from '../../sim/track/trackModel';
import { CityKit, facadeBox, seaMaterial, train, waterSheet, type Facade, type Frame } from './cityKit';
import { buildCrowd, type Seat } from './crowd';
import type { Footprint } from './scenery';
import { jungle, setAir, still, vn, type Planting } from './realKit';
import { pavementLife, realTraffic, realWalls, weathered, wires } from './mumbaiReal';
import { MUMBAI_NIGHT, bulbs, lightCity, neon, type CityLight } from './mumbaiNight';
import { birds, coconuts, farShore, lampStreaks, wakingLamps } from './marineDrive';
import { vadaPavThela } from './thela';
import { lawns } from './lawns';
import { venueOf } from './themes';
import { gateway, mumbaAaiMandir, seaRocks, shivajiStatue, sign, vadaPavStall } from './mumbaiPlaces';

/**
 * Mumbai at dusk (visual only). One lap, in order:
 *   main straight beside the great Gothic station -> harbour front between the sea arch and the palace hotel ->
 *   old-town esses -> the point -> the long sea-front bay with its string of lamps -> the cable-stayed sea
 *   bridge -> local trains running beside the road -> under the metro -> under the rail bridge -> home.
 * Every structure is our own design inspired by the city: no real names, signs, logos or liveries.
 */

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const box = (w: number, h: number, d: number) => new THREE.BoxGeometry(w, h, d);
const cyl = (r0: number, r1: number, h: number, n = 16) => new THREE.CylinderGeometry(r0, r1, h, n);
/** Pointed or round dome standing on y = 0. */
const dome = (r: number, tall = 1, n = 24) => new THREE.SphereGeometry(r, n, 10, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, tall, 1);
const pick = <T>(rng: Rng, a: readonly T[]): T => a[Math.floor(rng.next() * a.length)];

/* Places along the lap (m after the start line). */
const HARBOUR = [640, 925] as const, BAY = [2095, 3300] as const, BRIDGE = [3395, 3815] as const;
const LOCAL = [3950, 4215] as const, METRO = [4425, 4715] as const, RAIL_BRIDGE = 4845;

interface Walls { deco: Facade; stone: Facade; chawl: Facade; glass: Facade; shops: Facade; gothic: Facade; hotel: Facade }

/* ---------------------------------------------------------------- landmarks */

/** The great railway terminus: long arcades, gabled wings, corner turrets, a ribbed dome and a clock tower. */
function station(k: CityKit, w: Walls, s: number): void {
  const D = 34, f = k.frame(s, 1, k.B + 12 + D / 2), [sand, rust] = w.gothic.mats;
  const trim = k.paint(0xf0dfba, 0.8), slate = k.paint(0x5e6f78, 0.55, 0.1), copper = k.paint(0xb9ac98, 0.7), gold = k.paint(0xe9b64a, 0.35, 0.7, 0.25);
  k.keep(f, 92, 30);
  k.footprints.push({ s0: s - 100, s1: s + 100, side: 1, latMax: k.B + 12 + D });
  const block = (x: number, z: number, W: number, H: number, d: number, m = sand) => {
    const g = box(W, H, d), uv = g.getAttribute('uv');
    for (let i = 0; i < uv.count; i++) { const n = Math.floor(i / 4); uv.setXY(i, uv.getX(i) * Math.max(1, Math.round((n < 2 ? d : W) / 9)), uv.getY(i) * Math.max(1, Math.round(H / 9))); }
    k.put(m, g, f, x, H / 2, z);
    k.put(trim, box(W + 1, 1, d + 1), f, x, H, z);
  };
  const turret = (x: number, z: number, H: number, r = 2) => {
    k.put(sand, cyl(r, r * 1.1, H, 8), f, x, H / 2, z);
    k.put(trim, cyl(r * 1.35, r * 1.1, 1, 8), f, x, H, z);
    k.put(slate, new THREE.ConeGeometry(r * 1.2, r * 4, 8), f, x, H + r * 2.4, z);
    k.put(gold, new THREE.SphereGeometry(r * 0.28, 8, 6), f, x, H + r * 4.6, z, 0, false);
  };
  const gable = (x: number, z: number, W: number, H: number, d: number) => {
    const t = new THREE.Shape([new THREE.Vector2(-W / 2, 0), new THREE.Vector2(W / 2, 0), new THREE.Vector2(0, W * 0.62)]);
    k.put(trim, new THREE.ExtrudeGeometry(t, { depth: 1, bevelEnabled: false }), f, x, H, z + d / 2 - 0.5);
    k.put(rust, new THREE.CircleGeometry(W * 0.17, 20), f, x, H + W * 0.2, z + d / 2 + 0.56, 0, false);
    const roof = new THREE.ExtrudeGeometry(t, { depth: d, bevelEnabled: false });
    k.put(slate, roof, f, x, H, z - d / 2);
  };
  // Long wings.
  for (const x of [-47, 47]) { block(x, 0, 56, 18, 22); block(x, 8.5, 56, 9, 12, rust); }
  for (let i = -4; i <= 4; i++) if (Math.abs(i) > 1) turret(i * 17.5, 12, 20, 1.1);
  // Projecting end pavilions.
  for (const x of [-80, 80]) { block(x, 3, 18, 24, 30); gable(x, 3, 18, 24, 30); for (const dx of [-9, 9]) turret(x + dx, 18, 27, 1.6); }
  // Central block with the big dome on an octagonal drum.
  block(0, 2, 36, 27, 30); gable(0, 3, 17, 27, 31);
  for (const x of [-18, 18]) for (const z of [16.5, -12]) turret(x, z, 34, 2.4);
  k.put(sand, cyl(11, 11.6, 10, 8), f, 0, 32, 0); k.put(trim, cyl(12.4, 12, 1.2, 8), f, 0, 37.5, 0);
  for (let i = 0; i < 8; i++) { const a = (i + 0.5) * Math.PI / 4; k.put(k.paint(0xffc877, 0.5, 0, 1.2), box(0.4, 5, 2.6), f, Math.cos(a) * 10.9, 32.5, Math.sin(a) * 10.9, -a, false); }
  k.put(copper, dome(11, 1.25), f, 0, 38, 0);
  for (let i = 0; i < 8; i++) { const rib = new THREE.TorusGeometry(11.1, 0.3, 5, 14, Math.PI / 2).scale(1, 1.25, 1); k.put(trim, rib, f, 0, 38, 0, i * Math.PI / 4, false); }
  k.put(trim, cyl(1.4, 1.8, 4, 8), f, 0, 53, 0); k.put(gold, new THREE.ConeGeometry(1.5, 5, 8), f, 0, 57.4, 0);
  // The figure of Progress on the dome, torch raised.
  k.put(trim, cyl(0.5, 1.1, 3.4, 10), f, 0, 61.4, 0); k.put(trim, new THREE.SphereGeometry(0.5, 10, 8), f, 0, 63.6, 0); k.rod(trim, f, V(0.3, 62.8, 0), V(1.5, 65, 0), 0.2); k.put(gold, new THREE.SphereGeometry(0.4, 8, 6), f, 1.6, 65.4, 0, 0, false);
  // Round windows at the foot of the dome, and a ring of pinnacles round the drum.
  for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4; k.put(slate, new THREE.TorusGeometry(1.1, 0.35, 6, 14), f, Math.sin(a) * 10.6, 42, Math.cos(a) * 10.6, a, false); k.put(trim, new THREE.ConeGeometry(0.7, 4.5, 6), f, Math.sin(a + 0.39) * 12, 40, Math.cos(a + 0.39) * 12, 0, false); }
  // Open arcade along the road: real columns and pointed arches standing in front of the wall.
  const arcade = (x0: number, x1: number, z: number, H: number) => {
    const n = Math.round((x1 - x0) / 5.2), w0 = (x1 - x0) / n;
    const sh = new THREE.Shape([new THREE.Vector2(x0, 0), new THREE.Vector2(x1, 0), new THREE.Vector2(x1, H), new THREE.Vector2(x0, H)]);
    for (let i = 0; i < n; i++) {
      const c = x0 + (i + 0.5) * w0, a = w0 * 0.36, p = new THREE.Path();
      p.moveTo(c - a, 0.1); p.lineTo(c - a, H * 0.5); p.quadraticCurveTo(c - a, H * 0.74, c, H * 0.86); p.quadraticCurveTo(c + a, H * 0.74, c + a, H * 0.5); p.lineTo(c + a, 0.1); p.closePath(); sh.holes.push(p);
      for (const e of [c - a - 0.1, c + a + 0.1]) { k.put(trim, cyl(0.3, 0.34, H * 0.48, 8), f, e, H * 0.24, z + 1.1, 0, false); k.put(rust, box(0.95, 0.4, 0.95), f, e, H * 0.5, z + 1.1, 0, false); }
      k.put(trim, new THREE.ConeGeometry(0.5, 2.4, 6), f, x0 + i * w0, H + 1.8, z + 0.5, 0, false);
    }
    k.put(k.paint(0xdcae74, 0.85), new THREE.ExtrudeGeometry(sh, { depth: 1, bevelEnabled: false, curveSegments: 8 }), f, 0, 0, z);
    k.put(trim, box(x1 - x0 + 0.6, 0.7, 1.9), f, (x0 + x1) / 2, H + 0.2, z + 0.5);
  };
  arcade(-71, -19, 17, 8.4); arcade(19, 71, 17, 8.4);
  // Small domed towers where the wings meet the centre and the pavilions.
  for (const x of [-70, -22, 22, 70]) { k.put(sand, box(5, 25, 5), f, x, 12.5, 10); k.put(trim, box(5.8, 0.8, 5.8), f, x, 25, 10); k.put(copper, dome(2.9, 1.3, 12), f, x, 25.4, 10); k.put(gold, new THREE.ConeGeometry(0.3, 2, 6), f, x, 30, 10, 0, false); }
  // Entrance porch, the great clock, and the name.
  k.put(trim, box(14, 1, 5), f, 0, 9.4, 19); for (const x of [-6.3, -2.1, 2.1, 6.3]) k.put(trim, cyl(0.5, 0.55, 9, 10), f, x, 4.5, 21);
  k.put(rust, cyl(3.9, 3.9, 0.5, 32).rotateX(Math.PI / 2), f, 0, 24, 17.5); k.put(k.paint(0xfff3d0, 0.5, 0, 0.6), new THREE.CircleGeometry(3.3, 32), f, 0, 24, 17.8, 0, false);
  for (let i = 0; i < 12; i++) k.put(slate, box(0.25, 0.7, 0.08).translate(0, 2.8, 0).rotateZ(i * Math.PI / 6), f, 0, 24, 17.86, 0, false);
  for (const [len, a] of [[2.5, 0.6], [1.7, 2.5]]) k.put(k.paint(0x201a16), box(0.3, len, 0.1).translate(0, len / 2, 0).rotateZ(a), f, 0, 24, 17.92, 0, false);
  sign(k, f, 'छत्रपती शिवाजी महाराज टर्मिनस', 18, 2, 0, 11.2, 21.6, '#1c2f52', '#ffe9b0', 0.5);
}

/** The palace hotel facing the harbour: seven floors, corner towers with onion domes and a tall central rotunda. */
function palaceHotel(k: CityKit, w: Walls, s: number): void {
  const D = 26, f = k.frame(s, -1, k.B + 9 + D / 2), [pale, warm] = w.hotel.mats;
  const trim = k.paint(0xfbf3e2, 0.7), tile = k.paint(0xa9503c, 0.6), gold = k.paint(0xe9b64a, 0.35, 0.7, 0.3);
  k.keep(f, 72, 24);
  k.footprints.push({ s0: s - 84, s1: s + 84, side: -1, latMax: k.B + 9 + D });
  const block = (x: number, z: number, W: number, H: number, d: number, m = pale) => {
    const g = box(W, H, d), uv = g.getAttribute('uv');
    for (let i = 0; i < uv.count; i++) { const n = Math.floor(i / 4); uv.setXY(i, uv.getX(i) * Math.max(1, Math.round((n < 2 ? d : W) / 11)), uv.getY(i) * Math.max(1, Math.round(H / 8))); }
    k.put(m, g, f, x, H / 2, z);
    k.put(trim, box(W + 1.4, 1, d + 1.4), f, x, H, z);
  };
  const onion = (x: number, y: number, z: number, r: number) => {
    const pts = [[0.72, 0], [1, 0.45], [1.02, 0.75], [0.8, 1.2], [0.42, 1.6], [0.12, 1.95], [0, 2.1]].map(([a, b]) => new THREE.Vector2(a * r, b * r));
    k.put(trim, cyl(r * 0.95, r, r * 0.9, 16), f, x, y + r * 0.45, z);
    k.put(tile, new THREE.LatheGeometry(pts, 20), f, x, y + r * 0.9, z);
    k.put(gold, new THREE.ConeGeometry(r * 0.1, r * 0.9, 8), f, x, y + r * 3.3, z, 0, false);
  };
  for (const x of [-36, 36]) { block(x, 0, 50, 28, D); for (let i = -2; i <= 2; i++) { k.put(i % 2 ? warm : pale, facadeBox(5.5, 24, 2.4, w.hotel), f, x + i * 10, 12.4, D / 2 + 1);
    for (let y = 4; y <= 24; y += 4) k.put(trim, box(6.1, 0.22, 2.9), f, x + i * 10, y, D / 2 + 1, 0, false);
    for (const e of [-2.75, 2.75]) k.put(trim, box(0.35, 24, 0.35), f, x + i * 10 + e, 12.4, D / 2 + 2.2, 0, false); k.put(tile, dome(2.6, 1.15, 14), f, x + i * 10, 24.8, D / 2 + 0.4); k.put(gold, new THREE.ConeGeometry(0.16, 1.4, 6), f, x + i * 10, 28.4, D / 2 + 0.4, 0, false); } }
  block(0, 1.5, 24, 34, D + 3, warm);
  k.put(pale, cyl(9, 9, 10, 20), f, 0, 39, 0); onion(0, 43, 0, 9.5);
  for (const x of [-63, 63]) { k.put(warm, cyl(7, 7.4, 36, 16), f, x, 18, 4); k.put(trim, cyl(7.8, 7.4, 1.2, 16), f, x, 36, 4); onion(x, 36, 4, 5.2); }
  for (const x of [-12.5, 12.5]) onion(x, 34, 14, 2.2);
  // Porch.
  k.put(trim, box(20, 0.8, 6), f, 0, 6, D / 2 + 4.5); for (const x of [-9, -3, 3, 9]) k.put(trim, cyl(0.45, 0.5, 6, 10), f, x, 3, D / 2 + 7);
}

/** Sea bridge: two needle towers straddling the road, each with fans of stay cables to both edges of the deck. */
function seaBridge(k: CityKit, s0: number, s1: number): void {
  const concrete = k.paint(0xe6e3da, 0.6), cable = k.paint(0xf2e6c4, 0.45, 0.2, 0.3), H = 98, edge = k.B + 1.6, L = s1 - s0;
  for (const s of [s0 + L * 0.3, s0 + L * 0.72]) {
    const p = k.track.poseAt(s, 0), f = k.at(p.x, -p.y, p.heading);
    for (const side of [-1, 1]) {
      const foot = V(0, 0, side * (edge + 3)), knee = V(0, 46, side * (edge - 5)), top = V(0, H * 0.82, side * 1.6);
      k.rod(concrete, f, foot, knee, 2.1, 6); k.rod(concrete, f, knee, top, 1.8, 6);
      k.put(k.paint(0xcfcabd, 0.9), box(12, 2.4, 8), f, 0, 0.6, side * (edge + 3.4));
      for (let i = 1; i <= 11; i++) for (const d of [-1, 1]) k.rod(cable, f, V(0, H * 0.5 + i * 3.6, side * 2.2), V(d * (10 + i * 7.2), 1.4, side * edge), 0.11, 4, false);
    }
    k.put(concrete, box(3.2, 22, 4.4), f, 0, H * 0.86, 0); k.put(concrete, box(2.6, 2.4, 2 * edge - 8), f, 0, 40, 0);
    k.put(k.paint(0xff3b2f, 0.4, 0, 2), new THREE.SphereGeometry(0.7, 8, 6), f, 0, H * 0.86 + 12, 0, 0, false);
    for (const z of [-10, 10]) k.light(f, 0, 40, z);
  }
  for (let s = s0; s <= s1; s += 26) for (const side of [1, -1] as const) lamp(k, k.frame(s, side, edge), 0, 0, 10);
}

/** Street lamp with a warm globe; `h` metres tall. */
const LAMPS: number[][] = [];
export function lamp(k: CityKit, f: Frame, x: number, z: number, h: number): void {
  k.put(k.paint(0x39424a, 0.5, 0.5), cyl(0.08, 0.14, h, 6), f, x, h / 2, z, 0, false);
  k.put(k.paint(0xffd79a, 0.4, 0, 2.4), new THREE.SphereGeometry(0.36, 8, 6), f, x, h + 0.2, z, 0, false);
  k.light(f, x, h + 0.2, z); const p = V(x, h + 0.2, z).applyMatrix4(f); LAMPS.push([p.x, p.y, p.z]);
}

/* ---------------------------------------------------------------- railways */

export function trainCar(body: number, band: number, roof: number, doors: number, L: number): THREE.Group {
  const c = document.createElement('canvas'), e = document.createElement('canvas');
  c.width = e.width = 512; c.height = e.height = 96;
  const x = c.getContext('2d'), l = e.getContext('2d'), hex = (n: number) => `#${n.toString(16).padStart(6, '0')}`;
  if (x && l) {
    x.fillStyle = hex(body); x.fillRect(0, 0, 512, 96); x.fillStyle = hex(band); x.fillRect(0, 60, 512, 14); x.fillRect(0, 4, 512, 8);
    l.fillStyle = '#000'; l.fillRect(0, 0, 512, 96);
    const cell = 512 / doors;
    for (let i = 0; i < doors; i++) {
      for (const [ctx, col] of [[x, '#1d2126'], [l, '#ffdf9f']] as const) {
        ctx.fillStyle = col; ctx.fillRect(i * cell + 6, 18, cell * 0.24, ctx === x ? 70 : 60);
        for (let j = 0; j < 3; j++) ctx.fillRect(i * cell + 10 + cell * (0.3 + j * 0.22), 22, cell * 0.17, 28);
      }
      // Riders standing in the open doorways.
      for (let j = 0; j < 3; j++) { x.fillStyle = ['#e7e2d6', '#4477aa', '#c8553f', '#e0a83c'][(i + j) % 4]; x.fillRect(i * cell + 9 + j * cell * 0.07, 44, cell * 0.055, 36); x.fillStyle = '#7a5138'; x.fillRect(i * cell + 9 + j * cell * 0.07, 36, cell * 0.05, 8); }
    }
  }
  const tex = (cv: HTMLCanvasElement) => { const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; return t; };
  const side = new THREE.MeshStandardMaterial({ map: tex(c), emissiveMap: tex(e), emissive: 0xffffff, emissiveIntensity: 0.5, roughness: 0.5, metalness: 0.2 });
  const top = new THREE.MeshStandardMaterial({ color: roof, roughness: 0.7 });
  const end = new THREE.MeshStandardMaterial({ color: band, roughness: 0.6 });
  const g = new THREE.Group();
  const hull = new THREE.Mesh(box(L - 0.7, 3.2, 3.2), [end, end, top, top, side, side]); hull.position.y = 2.5;
  const cap = new THREE.Mesh(box(L - 1.6, 0.5, 2.4), top); cap.position.y = 4.3;
  const bogies = new THREE.Mesh(box(L - 5, 0.9, 2.4), new THREE.MeshStandardMaterial({ color: 0x23262a, roughness: 0.9 })); bogies.position.y = 0.6;
  g.add(hull, cap, bogies);
  return g;
}

/** Metro on a viaduct right above the road, with a station half-way, and a train gliding along it. */
function metro(k: CityKit, s0: number, s1: number): void {
  const mid = (s0 + s1) / 2, p = k.track.poseAt(mid, 0), f = k.at(p.x, -p.y, p.heading), half = (s1 - s0) / 2, ext = half + 105, Y = 12.4;
  const concrete = k.paint(0xc9c6be, 0.8), edge = k.paint(0xd9d6cd, 0.7), teal = k.paint(0x1f8f93, 0.5), white = k.paint(0xf1f1ec, 0.45, 0.2);
  for (let x = -ext; x <= ext; x += 25) {
    const w = V(x, 0, 0).applyMatrix4(f), over = k.distance(w.x, w.z) < k.B + 4;
    const clear = [-k.B - 2, k.B + 2].every((z) => { const q = V(x, 0, z).applyMatrix4(f); return k.distance(q.x, q.z) > k.B + 1.4; });
    if (over && !clear) continue; // the line has left the street here: span over it
    if (over) { for (const z of [-k.B - 2, k.B + 2]) k.put(concrete, box(2.2, Y - 1, 2.2), f, x, (Y - 1) / 2, z); k.put(concrete, box(2.6, 2, 2 * k.B + 6.4), f, x, Y - 1.6, 0); }
    else { k.put(concrete, cyl(1.2, 1.2, Y - 1, 12), f, x, (Y - 1) / 2, 0); k.put(concrete, box(2.4, 1.6, 9), f, x, Y - 1.4, 0); }
  }
  k.put(concrete, box(2 * ext, 1.2, 9.6), f, 0, Y, 0);
  // Precast box girder under the deck: a narrow trough in 3 m segments with open joints, drains and lamps.
  { const under = k.paint(0xaeb0ae, 0.9), joint = k.paint(0x3c3d3e, 0.95), pipe = k.paint(0x6f7476, 0.6, 0.4), glow = k.paint(0xfff1d0, 0.4, 0, 1.6);
    for (let x = -ext; x < ext; x += 25) { k.put(under, new THREE.CylinderGeometry(3.6, 2.6, 1.5, 4, 1).rotateY(Math.PI / 4).scale(24.4 / 5.1, 1, 1), f, x + 12.5, Y - 1.3, 0); for (const z of [-3.4, 3.4]) k.put(pipe, box(25, 0.16, 0.16), f, x + 12.5, Y - 0.8, z, 0, false); for (let i = 0; i < 8; i++) k.put(joint, box(0.05, 0.04, 9.5), f, x + i * 3.1 + 1, Y - 0.62, 0, 0, false); k.put(glow, box(1.6, 0.08, 0.3), f, x + 12.5, Y - 2.1, 0, 0, false); } }
  for (const z of [-4.8, 4.8]) { k.put(edge, box(2 * ext, 1.3, 0.3), f, 0, Y + 0.9, z); k.put(teal, box(2 * ext, 0.4, 0.34), f, 0, Y + 0.6, z, 0, false); }
  // Station: platforms either side of the track and a curved roof.
  for (const z of [-8, 8]) { k.put(concrete, box(84, 1, 6.4), f, 0, Y + 1.2, z); k.put(white, box(84, 2.4, 0.2), f, 0, Y + 2.9, z * 1.38); for (let x = -40; x <= 40; x += 10) k.put(white, cyl(0.2, 0.2, 7, 6), f, x, Y + 4.4, z * 1.3, 0, false); }
  k.put(white, new THREE.CylinderGeometry(14, 14, 88, 20, 1, true, -0.95, 1.9).rotateZ(Math.PI / 2).rotateX(Math.PI / 2 * 0).scale(1, 0.75, 1), f, 0, Y - 1.8, 0);
  for (let x = -36; x <= 36; x += 12) k.put(k.paint(0xfff0cc, 0.4, 0, 1.8), box(5, 0.12, 0.4), f, x, Y - 2.8, 6, 0, false);
  k.keep(f, ext, 15);
  const a = V(-ext, Y + 0.6, 0).applyMatrix4(f), b = V(ext, Y + 0.6, 0).applyMatrix4(f);
  k.group.add(train([a, a.clone().lerp(b, 0.5), b], trainCar(0xe9edf0, 0x1f8f93, 0xb9c1c7, 4, 21), 4, 21, 17));
}

/** Two ground-level tracks with overhead wires beside the road, and commuter trains racing the cars. */
function localLine(k: CityKit, s0: number, s1: number): void {
  const a = k.track.poseAt((s0 + s1) / 2, k.B + 13), f = k.at(a.x, -a.y, a.heading), ballast = k.paint(0x6f6459, 1), rail = k.paint(0xa9a39b, 0.3, 0.8), steel = k.paint(0x7d8890, 0.5, 0.6);
  const x0 = -190, x1 = 560, L = x1 - x0, c = (x0 + x1) / 2;
  k.put(ballast, box(L, 0.5, 13), f, c, 0.2, 0, 0, false);
  for (const z of [-3, 3]) for (const d of [-0.8, 0.8]) k.put(rail, box(L, 0.18, 0.12), f, c, 0.55, z + d, 0, false);
  for (let x = x0 + 10; x < x1; x += 32) { for (const z of [-6.6, 6.6]) k.put(steel, box(0.3, 8, 0.3), f, x, 4, z); k.put(steel, box(0.3, 0.5, 13.4), f, x, 7.8, 0); }
  for (const z of [-3, 3]) k.put(steel, box(L, 0.05, 0.05), f, c, 6.8, z, 0, false);
  k.keepouts.push(...[f].map(() => { const p = V(x0, 0, 0).applyMatrix4(f), q = V(x1, 0, 0).applyMatrix4(f); return { x0: p.x, z0: p.z, x1: q.x, z1: q.z, r: 9 }; }));
  const car = trainCar(0xf0ead8, 0x7b3f8c, 0xc9c4b8, 4, 21), red = trainCar(0xd9b24a, 0x8c3a2c, 0xb8b0a0, 4, 21);
  const line = (z: number) => [V(x0 + 4, 0.5, z), V(c, 0.5, z), V(x1 - 4, 0.5, z)].map((v) => v.applyMatrix4(f));
  k.group.add(train(line(3), car, 9, 21, 27), train(line(-3), red, 9, 21, 22, 1.1));
}

/**
 * Railway over the road on brick arches. The bridge has low plate girders, so the whole train shows as it
 * crosses from the driver's left to the right, one train close behind another.
 */
function railBridge(k: CityKit, s: number): void {
  // Local +x is the driver's left.
  const p = k.track.poseAt(s, 0), f = k.at(p.x, -p.y, p.heading + Math.PI / 2), brick = k.paint(0x9a5440, 0.95), pale = k.paint(0xd8c3a0, 0.9), steel = k.paint(0x35776b, 0.5, 0.35), rail = k.paint(0xb5aea4, 0.3, 0.8), yellow = k.paint(0xf0b51f, 0.6);
  const Y = 8, left = 270, right = 290, span = k.B + 3;
  for (const [side, half] of [[1, left], [-1, right]] as const) {
    for (let x = span + 7; x < half; x += 14) {
      const sh = new THREE.Shape([new THREE.Vector2(-7, 0), new THREE.Vector2(7, 0), new THREE.Vector2(7, Y), new THREE.Vector2(-7, Y)]), h = new THREE.Path();
      h.moveTo(-4.6, 0); h.lineTo(-4.6, 2.4); h.absarc(0, 2.4, 4.6, Math.PI, 0, true); h.lineTo(4.6, 0); h.closePath(); sh.holes.push(h);
      k.put(brick, new THREE.ExtrudeGeometry(sh, { depth: 7, bevelEnabled: false, curveSegments: 10 }), f, side * x, 0, -3.5);
    }
    k.put(pale, box(half - span, 0.5, 7.8), f, side * (half + span) / 2, Y, 0); k.put(pale, box(3, Y + 0.6, 8.6), f, side * (span + 0.6), (Y + 0.6) / 2, 0);
  }
  k.put(steel, box(2 * span + 2, 0.7, 7), f, 0, Y - 0.1, 0);
  for (const z of [-3.6, 3.6]) { k.put(steel, box(2 * span + 3, 1.5, 0.35), f, 0, Y, z); k.put(yellow, box(2 * span + 3, 0.2, 0.4), f, 0, Y + 0.7, z, 0, false); for (let x = -span; x <= span; x += 2.4) k.put(steel, box(0.2, 1.4, 0.6), f, x, Y, z, 0, false); }
  for (const z of [-0.8, 0.8]) k.put(rail, box(left + right, 0.2, 0.14), f, (left - right) / 2, Y + 0.4, z, 0, false);
  for (let x = -right + 15; x < left; x += 30) { if (Math.abs(x) < span) continue; k.put(steel, box(0.25, 7, 0.25), f, x, Y + 3.5, 3.5); k.put(steel, box(0.2, 0.2, 4), f, x, Y + 6.7, 1.8, 0, false); }
  k.put(steel, box(left + right, 0.06, 0.06), f, (left - right) / 2, Y + 6.3, 0, 0, false);
  for (const side of [-1, 1]) sign(k, f, 'मुंबई लोकल', 9, 1.2, 0, Y, side * 4, '#f2c53a', '#1a1a1a', 0.4, side > 0 ? 0 : Math.PI);
  const a = V(left, Y + 0.4, 0).applyMatrix4(f), b = V(-right, Y + 0.4, 0).applyMatrix4(f);
  k.keepouts.push({ x0: a.x, z0: a.z, x1: b.x, z1: b.z, r: 7 });
  k.group.add(train([a, a.clone().lerp(b, 0.5), b], trainCar(0xf0ead8, 0x7b3f8c, 0xc9c4b8, 4, 20), 9, 20, 17, 0.4, 235));
}

/* ---------------------------------------------------------------- street life */

/** Black-and-yellow taxis, red double-deckers and three-wheelers parked behind the barriers. */
export function traffic(k: CityKit, s0: number, s1: number, side: 1 | -1, gap: number, density = 0.6): void {
  k.detail = true;
  const glass = k.paint(0x22303a, 0.15, 0.6), tyre = k.paint(0x17181a, 0.9), black = k.paint(0x17191c, 0.35, 0.3), yellow = k.paint(0xf0b51f, 0.4, 0.1), red = k.paint(0xc3262b, 0.45, 0.1), green = k.paint(0x2c7a4b, 0.5), cream = k.paint(0xf2ead6, 0.6);
  for (let s = s0; s < s1; s += 7) {
    if (k.rng.next() > density) continue;
    const lat = k.front(s, side, 6) + gap, f = k.frame(s, side, lat), o = V(0, 0, 0).applyMatrix4(f);
    if (!k.free(o.x, o.z, 1.6)) continue;
    const r = k.rng.next();
    if (r < 0.62) {
      k.put(black, box(4.2, 0.75, 1.65), f, 0, 0.75, 0); k.put(glass, box(2.2, 0.6, 1.45), f, -0.15, 1.4, 0, 0, false); k.put(yellow, box(1.9, 0.14, 1.4), f, -0.15, 1.76, 0, 0, false); k.put(yellow, box(4.22, 0.16, 1.67), f, 0, 0.95, 0, 0, false);
      for (const x of [-1.3, 1.3]) k.put(tyre, cyl(0.32, 0.32, 1.7, 10).rotateX(Math.PI / 2), f, x, 0.32, 0, 0, false);
    } else if (r < 0.84) {
      k.put(yellow, box(2.4, 0.7, 1.3), f, 0, 0.75, 0); k.put(black, box(1.9, 0.75, 1.3), f, -0.2, 1.45, 0, 0, false); k.put(green, box(2.42, 0.16, 1.32), f, 0, 0.5, 0, 0, false);
      k.put(tyre, cyl(0.25, 0.25, 1.35, 8).rotateX(Math.PI / 2), f, -0.8, 0.25, 0, 0, false);
    } else {
      k.put(red, box(9.4, 3.9, 2.5), f, 0, 2.5, 0); k.put(glass, box(9.42, 0.85, 2.54), f, 0, 1.95, 0, 0, false); k.put(glass, box(9.42, 0.85, 2.54), f, 0, 3.75, 0, 0, false); k.put(cream, box(9.44, 0.24, 2.56), f, 0, 2.85, 0, 0, false);
      for (const x of [-3, 3]) k.put(tyre, cyl(0.5, 0.5, 2.55, 10).rotateX(Math.PI / 2), f, x, 0.5, 0, 0, false);
      s += 7;
    }
  }
  k.detail = false;
}

/** Hand-painted hoardings above the rooftops and pavements (our own words only). */
/** Painted hoardings [big line, small line, background, ink]. */
export type Art = [string, string, string, string][];
const MUMBAI_ART: Art = [['मुंबई', 'STREET GRAND PRIX', '#b3202c', '#ffd34d'], ['RUSHFORM', 'RACE THE CITY', '#12202b', '#d7ff3f'], ['जोरात!', 'FLAT OUT BY THE SEA', '#0f5f78', '#ffe9b8'], ['CUTTING CHAI', 'TWO MINUTE PIT STOP', '#d9861c', '#3a160c'], ['आमची मुंबई', 'OUR CITY, OUR RACE', '#f0b51f', '#8c1a1a'], ['गरम वडा पाव', 'FUEL FOR FAST PEOPLE', '#8c1f1a', '#ffd88a'], ['MONSOON GP', 'RAIN OR SHINE', '#173f63', '#a8e4ff'], ['चला!', 'LIGHTS OUT', '#1c1c20', '#ff5a3c'], ['LAST LOCAL', 'CATCH IT IF YOU CAN', '#5c2c70', '#ffe08a'], ['मरीन ड्राईव्ह', 'BRAKE LATE, LOOK LEFT', '#0d4f4a', '#ffe9b8'], ['FULL SPEED', 'फुल स्पीड', '#c9431c', '#fff1cf'], ['MALVADKAR', 'ENGINEERING FOR SPEED', '#14161a', '#e8e8e8']];
export function hoardings(k: CityKit, spots: [number, 1 | -1, number][], art: Art = MUMBAI_ART): void {
  const mats = art.map(([a, b, bg, fg]) => {
    const c = document.createElement('canvas'); c.width = 512; c.height = 256;
    const x = c.getContext('2d');
    if (x) {
      x.fillStyle = bg; x.fillRect(0, 0, 512, 256);
      x.save(); x.translate(256, 300); for (let r = 0; r < 24; r++) { x.rotate(Math.PI / 12); x.fillStyle = r % 2 ? 'rgba(255,255,255,0.07)' : 'rgba(0,0,0,0.1)'; x.beginPath(); x.moveTo(0, 0); x.lineTo(-60, -480); x.lineTo(60, -480); x.fill(); } x.restore();
      x.strokeStyle = fg; x.lineWidth = 8; x.strokeRect(10, 10, 492, 236);
      x.fillStyle = fg; x.textAlign = 'center'; x.textBaseline = 'middle';
      x.font = `bold ${a.length < 7 ? 112 : 76}px "Nirmala UI", "Noto Sans Devanagari", Impact, sans-serif`; x.fillText(a, 256, 112, 460);
      x.font = 'bold 34px sans-serif'; x.fillText(b, 256, 204, 450);
    }
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = k.aniso;
    return new THREE.MeshStandardMaterial({ map: t, emissive: 0xffffff, emissiveMap: t, emissiveIntensity: MUMBAI_NIGHT ? 0.3 : 0.45, roughness: 0.7 });
  });
  const steel = k.paint(0x4a535a, 0.6, 0.5);
  spots.forEach(([s, side, turn], i) => {
    // Turned to face the cars coming; one thick post behind the barrier, the board reaching out over it.
    const f = k.frame(s, side, k.front(s, side, 9) - 0.5), phi = -side * (turn + 0.35);
    f.multiply(new THREE.Matrix4().makeRotationY(phi));
    const post = 2 / Math.sin(phi);
    k.put(mats[i % mats.length], new THREE.PlaneGeometry(17, 8.5), f, 0, 11.5, 0.35, 0, false); k.put(steel, box(17.6, 9, 0.5), f, 0, 11.5, 0);
    k.put(steel, cyl(0.38, 0.5, 15.5, 10), f, post, 7.75, -0.7);
    for (const y of [8.4, 14.4]) k.put(steel, box(16, 0.3, 0.4), f, 0, y, -0.4, 0, false);
    for (const x of [-5, 0, 5]) { k.put(steel, box(0.1, 0.1, 1.6), f, x, 16.3, 0.9, 0, false); k.put(k.paint(0xffe2ae, 0.4, 0, 1.6), box(0.9, 0.16, 0.4), f, x, 16.2, 1.7, 0, false); }
  });
}

/** Open cricket ground with a ring of stands and four light towers. */
function stadium(k: CityKit, x: number, z: number): void {
  const f = k.at(x, z, 0.4), seats = [0x2f6db0, 0x3f86cc, 0xe68a2e], white = k.paint(0xf2f2ee, 0.4, 0.1), steel = k.paint(0xaab2b8, 0.4, 0.6);
  k.put(k.paint(0x4f8a3e, 0.95), cyl(44, 44, 0.3, 40), f, 0, 0.15, 0, 0, false); k.put(k.paint(0xc9ae78, 1), box(20, 0.1, 3), f, 0, 0.36, 0, 0, false);
  for (let t = 0; t < 3; t++) k.put(k.paint(seats[t], 0.8), new THREE.CylinderGeometry(56 + t * 8, 47 + t * 8, 8, 48, 1, true), f, 0, 4 + t * 7, 0);
  k.put(white, new THREE.CylinderGeometry(74, 74, 24, 48, 1, true), f, 0, 12, 0); k.put(white, new THREE.RingGeometry(56, 78, 48).rotateX(-Math.PI / 2), f, 0, 27, 0);
  for (let i = 0; i < 4; i++) {
    const a = i * Math.PI / 2 + 0.7, X = Math.cos(a) * 82, Z = Math.sin(a) * 82;
    k.put(steel, cyl(0.7, 1.3, 58, 8), f, X, 29, Z); k.put(k.paint(0xfff6e0, 0.3, 0, 2.6), box(13, 8, 0.8), f, X, 60, Z, -a + Math.PI / 2, false);
  }
  k.keepouts.push({ x0: x, z0: z, x1: x, z1: z, r: 86 });
}

/** Wooden boats and yachts riding at anchor. */
export function boats(k: CityKit, cx: number, cz: number, rx: number, rz: number, n: number, yachts: number): void {
  const P = (c: number, rough = 0.8) => (MUMBAI_NIGHT ? k.paint(c, rough) : afloat(k.paint(c, rough)));
  const hulls = [0x2f74b5, 0xd8552f, 0x2f8f6a, 0xe0a52c, 0xf2efe4], white = P(0xf6f3ea, 0.5), wood = P(0x6b452b, 0.9);
  const shape = new THREE.Shape([new THREE.Vector2(-5, 1.6), new THREE.Vector2(-4, 0), new THREE.Vector2(4, 0), new THREE.Vector2(6.4, 2.4), new THREE.Vector2(4, 1.5)]);
  const hull = new THREE.ExtrudeGeometry(shape, { depth: 2.8, bevelEnabled: false }).translate(0, 0, -1.4);
  for (let i = 0; i < n; i++) {
    const a = k.rng.next() * 6.28, r = Math.sqrt(k.rng.next()), x = cx + Math.cos(a) * r * rx, z = cz + Math.sin(a) * r * rz;
    if (k.distance(x, z) < k.B + 26) continue;
    const f = k.at(x, z, k.rng.next() * 6.28);
    if (i < yachts) { k.put(white, hull, f, 0, 0, 0, 0, false); k.put(wood, cyl(0.08, 0.1, 13, 5), f, 0, 7, 0, 0, false); k.put(white, new THREE.ConeGeometry(2.7, 11, 3).scale(1, 1, 0.06), f, 1.2, 8.3, 0, 0, false); }
    else { k.put(P(pick(k.rng, hulls), 0.7), hull, f, 0, 0, 0, 0, false); k.put(wood, box(3, 1.7, 2), f, -2.4, 2.4, 0, 0, false); k.put(wood, cyl(0.08, 0.1, 7, 5), f, 1.5, 4.5, 0, 0, false); k.put(P(pick(k.rng, [0xff8f2a, 0xf5f1e6, 0x2f9a5b]), 0.8), box(1.5, 0.8, 0.05), f, 2.2, 7.6, 0, 0, false); }
  }
}

/** The sea-front promenade: a stone seat wall, the string of lamps, palms, strollers and concrete tetrapods. */
function promenade(k: CityKit, s0: number, s1: number, palm: (s: number, side: 1 | -1, lat: number) => void, seats: Seat[]): void {
  const walk = k.paint(0xcfc0a6, 0.95), kerb = k.paint(0xe6dcc6, 0.9);
  for (let s = s0; s < s1; s += 10) {
    const f = k.frame(s + 5, 1, k.B + 3.2);
    k.put(walk, box(10.3, 0.24, 5.6), f, 0, 0.05, 0, 0, false); k.put(kerb, box(10.3, 0.5, 0.9), f, 0, 0.25, -2.9, 0, false);
    for (let i = 0; i < 2; i++) if (k.rng.next() < 0.5) {
      const p = V((k.rng.next() - 0.5) * 10, 0.95, -1.8 + k.rng.next() * 2.6).applyMatrix4(f);
      seats.push({ x: p.x, y: 0.2, z: p.z, facing: k.track.poseAt(s, 0).heading, light: 0.9 });
    }
  }
  seaRocks(k, s0 + 4, s1 - 6);
  for (let s = s0; s < s1; s += 36) {
    lamp(k, k.frame(s, 1, k.B + 2.2), 0, 0, 9); lamp(k, k.frame(s + 12, -1, k.B + 2.2), 0, 0, 9);
    if (k.rng.next() < 0.5) palm(s + 12, 1, k.B + 3.6); palm(s, -1, k.B + 3.2); palm(s + 6, -1, k.B + 3.4);
  }
}

/** Distant towers: one instanced draw for all of them. */
export function skyline(k: CityKit, f: Facade, towers: { x: number; z: number; h: number; w: number }[]): void {
  const g = box(1, 1, 1), uv = g.getAttribute('uv');
  for (let i = 0; i < uv.count; i++) if (Math.floor(i / 4) === 2 || Math.floor(i / 4) === 3) uv.setXY(i, 0.004, 0.004); else uv.setXY(i, uv.getX(i) * 2, uv.getY(i) * 5);
  const m = new THREE.InstancedMesh(g, f.mat, towers.length), m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), up = V(0, 1, 0), col = new THREE.Color();
  towers.forEach((t, i) => {
    m.setMatrixAt(i, m4.compose(V(t.x, t.h / 2, t.z), q.setFromAxisAngle(up, k.rng.next() * 1.5), V(t.w, t.h, t.w * (0.7 + k.rng.next() * 0.5))));
    m.setColorAt(i, col.setHSL(0.06 + k.rng.next() * 0.5, 0.12, 0.62 + k.rng.next() * 0.3));
  });
  m.name = 'skyline';
  k.group.add(m);
}

/* ---------------------------------------------------------------- the city */

const RAJA = 1690; // Lalbaugcha Raja's pandal, straight ahead at the end of the old-town straight

export function buildMumbai(track: TrackModel, footprints: Footprint[], aniso: number, palms: { trunk: THREE.BufferGeometry; crown: THREE.BufferGeometry }): THREE.Group {
  LAMPS.length = 0;
  const k = new CityKit(track, footprints, aniso, 1853), B = k.B, rng = k.rng;
  { const sky = venueOf('mumbai').sky; setAir(sky.sun, sky.haze, sky.fogNear, sky.fogFar); }
  k.finishPaint = (m) => weathered(m, 0.75); k.hazyLights = true;
  const w = realWalls(aniso);

  // Sea all round the peninsula: the shoreline follows the road on the harbour, the bay and the bridge.
  const edge = (s0: number, s1: number, lat: number, step = 12): [number, number][] => {
    const n = Math.ceil((s1 - s0) / step);
    return Array.from({ length: n + 1 }, (_, i) => { const p = track.poseAt(s0 + ((s1 - s0) * i) / n, lat); return [p.x, -p.y] as [number, number]; });
  };
  const sea = seaMaterial(0x1f3f42), FAR = 3600;
  const land: [number, number][] = [
    [760, -1900], [760, 300], ...edge(HARBOUR[0], HARBOUR[1], B + 9), [640, 930], [300, 960], [-440, 960], [-520, 840],
    ...edge(BAY[0], BAY[1], B + 7), ...edge(BAY[1] + 8, BRIDGE[0], B + 2, 6), ...edge(BRIDGE[0], BRIDGE[1], B + 1), [-860, -1040], [-960, -1200], [-960, -1900],
  ];
  if (!MUMBAI_NIGHT) { sea.normalScale.set(0.3, 0.3); sea.emissiveIntensity = 0.12; sea.roughness = 0.24; chainShaderPatch(sea, 'far-sea', (sh) => { runningSea(sh); mirrorSky(sh, 'horses'); }); }
  k.group.add(waterSheet(sea, [[-FAR, -FAR], [FAR, -FAR], [FAR, FAR], [-FAR, FAR]], [land]));
  // High tide: swell along the bay and under the bridge, spray on the rocks, and a ship standing off the shore.
  const shore = (s: number) => B + 0.9 + 5.8 * (1 - THREE.MathUtils.smoothstep(s, BAY[1] - 10, BRIDGE[0]));
  k.group.add(swell(k, BAY[0] + 4, BRIDGE[1] - 4, shore), spray(k, BAY[0] + 10, BAY[1], B + 10));
  if (!MUMBAI_NIGHT) k.group.add(spray(k, 2180, BAY[1], B + 12, 62, 2.1));
  // Splashes wherever the road meets the sea: both sides of the bridge, and the harbour.
  for (const lat of [B + 4, -(B + 4)]) k.group.add(spray(k, BRIDGE[0] + 8, BRIDGE[1] - 8, lat, 12));
  k.group.add(spray(k, HARBOUR[0] + 5, HARBOUR[1] - 5, B + 52, 11), spray(k, HARBOUR[0] + 2, 672, B + 11), spray(k, 862, HARBOUR[1] - 4, B + 11));
  k.group.add(swell(k, HARBOUR[0], HARBOUR[1], () => B + 46, 110));
  const ship = cruiseShip(), berth = track.poseAt(2960, 330); ship.position.set(berth.x, 0, -berth.y); ship.rotation.y = berth.heading + Math.PI + 0.12; k.group.add(ship);
  if (!MUMBAI_NIGHT) k.group.add(swell(k, BRIDGE[0] + 14, BRIDGE[1] - 14, () => B + 1, 70, -1));
  // Creek on the inland side of the bridge.
  const inner = edge(BRIDGE[0] + 4, BRIDGE[1] - 6, -(B + 1));
  k.group.add(waterSheet(sea, [...inner, [-560, -955], [-520, -860], [-540, -700], [-600, -560]]));

  // Headland across the bay, with its towers against the sunset.
  const hill = k.paint(0x3f5a3a, 1);
  for (const [x, z, r, h] of [[-1500, -560, 330, 0.16], [-1330, -380, 220, 0.15], [-1720, -760, 300, 0.12]]) k.put(hill, dome(r, h, 36), k.at(x, z), 0, -2, 0, 0, false);

  const seats: Seat[] = [], palmAt: THREE.Matrix4[] = [], leafAt: THREE.Matrix4[] = [];
  const stand = (list: THREE.Matrix4[], s: number, side: 1 | -1, lat: number, lo: number, hi: number) => {
    const p = track.poseAt(s, side * lat);
    if (k.distance(p.x, -p.y) < B + 1.2) return;
    const h = lo + rng.next() * (hi - lo);
    list.push(new THREE.Matrix4().compose(V(p.x, 0, -p.y), new THREE.Quaternion().setFromAxisAngle(V(0, 1, 0), rng.next() * 6.28), V(h, h, h)));
  };
  const palm = (s: number, side: 1 | -1, lat: number) => stand(palmAt, s, side, lat, 0.75, 1.05);

  // Landmarks first: the ordinary streets fill in around them.
  station(k, w, 150);
  gateway(k, 800);
  shivajiStatue(k, 705, 1);
  mumbaAaiMandir(k, 1200, 1);
  // Plain stone over the advertising wall in front of the statue and the temple.
  for (const [a, b] of [[1168, 1232], [RAJA - 34, RAJA + 24]]) for (let s = a; s < b; s += 2) { const f = k.frame(s + 1, 1, B - 0.02); k.put(k.paint(0xa89880, 0.95), box(s > 1300 ? 2.7 : 2.02, 1.16, 0.2), f, 0, 0.58, 0, 0, false); k.put(k.paint(0xcbb997, 0.95), box(s > 1300 ? 2.7 : 2.02, 0.14, 0.34), f, 0, 1.16, 0, 0, false); }
  if (MUMBAI_NIGHT) vadaPavStall(k, 1560, 1); else vadaPavThela(k, 1560, 1);
  lalbaugchaRaja(k, RAJA, 1, -0.42);
  palaceHotel(k, w, 785);
  stadium(k, -330, 470);
  seaBridge(k, BRIDGE[0], BRIDGE[1]);
  metro(k, METRO[0], METRO[1]);
  localLine(k, LOCAL[0], LOCAL[1]);
  railBridge(k, RAIL_BRIDGE);
  const lampsFrom = k.lights.length, streaksFrom = LAMPS.length; promenade(k, BAY[0], BAY[1], palm, seats);
  if (!MUMBAI_NIGHT) { const own = k.lights.splice(lampsFrom), list: [number, number, number, number][] = [], pr = createProjection(); for (let i = 0; i < own.length; i += 3) { track.project(own[i], -own[i + 2], pr); list.push([own[i], own[i + 1], own[i + 2], pr.s]); } const front = { value: -1e4 }; k.group.add(wakingLamps(k, list, BAY[0], BAY[1], front), birds(k, 780, 90, 14), birds(k, 1500, -90, 12), farShore(k, 2700), birds(k, 2560, 95));
    // The rest of the lap: a lamp every so often, alternating sides, clear of the pits, the metro and the railway bridge.
    const promenadeEnd = LAMPS.length; for (const [a, b] of [[430, 630], [940, 2080], [3830, 4410], [4730, 4810], [4885, track.length - 60]]) for (let s = a, i = 0; s < b; s += 38, i++) { const f = k.frame(s, i % 2 ? 1 : -1, B + 2.2), p = V(0, 0, 0).applyMatrix4(f); if (k.distance(p.x, p.z) > B + 1.4) lamp(k, f, 0, 0, 8.5); }
    // The Raja's own light, spilling down the wet straight.
    const raja: number[][] = []; for (const y of [6, 11, 16]) for (const x of [-7, 0, 7]) { const q = track.poseAt(RAJA, 28); raja.push([q.x + Math.cos(q.heading) * x, y, -(q.y + Math.sin(q.heading) * x)]); }
    k.group.add(lampStreaks([...LAMPS.map((l, i) => [l[0], l[1], l[2], i >= streaksFrom && i < promenadeEnd ? track.project(l[0], -l[2], pr).s : -1e6]), ...raja.map((l) => [l[0], l[1], l[2], -1e6])] as [number, number, number, number][], front)); }
  for (let s = HARBOUR[0]; s < HARBOUR[1]; s += 22) if (s < 685 || (s > 722 && s < 765) || s > 835) lamp(k, k.frame(s, 1, B + 2.4), 0, 0, 8);

  // Streets.
  const L = track.length, old = [w.stone, w.stone, w.chawl], shops = [w.shops];
  // An open city: one low row where a street needs its edge, and grass, trees and sky everywhere else.
  k.street(-300, 40, 1, { gap: 12, height: [12, 18], styles: old, leave: 0.3 });
  k.street(300, 400, -1, { gap: 9, height: [11, 15], styles: old, shops, leave: 0.3 });
  k.street(440, 575, -1, { gap: 8, height: [11, 15], styles: [w.stone], shops, leave: 0.3 });
  k.street(1250, 2000, 1, { gap: 9, height: [9, 14], styles: [w.stone, w.deco], shops, leave: 0.42 });
  k.street(BAY[0], BAY[1] + 20, -1, { gap: 13, height: [16, 18.5], styles: [w.deco], width: [20, 27], depth: 17, leave: 0.16 });
  k.street(LOCAL[0] - 20, LOCAL[1] + 20, -1, { gap: 10, height: [9, 13], styles: [w.chawl], leave: 0.5 });
  k.street(4235, 4425, 1, { gap: 9, height: [10, 14], styles: [w.stone], shops, leave: 0.35 });
  k.street(METRO[0] + 5, 5060, 1, { gap: 10, height: [11, 16], styles: [w.stone, w.deco], shops, leave: 0.42 });
  k.street(5060, L - 300, -1, { gap: 10, height: [11, 16], styles: old, shops, leave: 0.45 });
  // Far side of the maidan: a quiet line of old stone fronts.
  k.street(1080, 1960, -1, { gap: 118, height: [13, 19], styles: [w.stone], width: [22, 34], leave: 0.35 });

  // Traffic, trees and hoardings.
  for (const [a, b, side] of [[4960, 5030, 1]] as const) realTraffic(k, a, b, side, 2.6);
  realTraffic(k, BAY[0] + 10, BAY[1] - 10, -1, 9, 0.2);
  for (let s = 20; s < L; s += 17) for (const side of [1, -1] as const) {
    if ((s > HARBOUR[0] - 20 && s < HARBOUR[1]) || (s > BAY[0] - 20 && s < BRIDGE[1] + 10) || (s > METRO[0] && s < METRO[1]) || s > L - 320 || s < 300 || rng.next() < 0.22) continue;
    if (side > 0 && ((s > 1130 && s < 1250) || (s > 1500 && s < RAJA + 35))) continue; // keep the mandir, the stall and the Raja in view
    if (side > 0 && s > LOCAL[0] - 40 && s < LOCAL[1] + 30) continue;
    if (k.front(s, side, 4) === B) stand(leafAt, s, side, B + 4.6, 0.6, 0.95);
  }
  for (let s = HARBOUR[0] + 8; s < HARBOUR[1]; s += 15) palm(s, -1, B + 4);
  // Two only, on the street stretches: none along the sea or in front of the Gateway, the statue or the mandir.
  hoardings(k, [[285, -1, 0.4], [3880, -1, 0.4]]);
  boats(k, 760, 640, 110, 230, 34, 6);
  boats(k, -900, 120, 260, 420, 46, 24);
  boats(k, -940, -760, 110, 170, 12, 2);
  boats(k, -655, -800, 45, 110, 12, 0);

  // Far skyline: behind the bridge, on the headland, and the towers of the inner city.
  const towers: { x: number; z: number; h: number; w: number }[] = [];
  const add = (n: number, x0: number, x1: number, z0: number, z1: number, h0: number, h1: number) => {
    for (let i = 0; i < n; i++) {
      const x = x0 + rng.next() * (x1 - x0), z = z0 + rng.next() * (z1 - z0), W = 18 + rng.next() * 16;
      if (k.free(x, z, W + 16)) towers.push({ x, z, w: W, h: h0 + rng.next() ** 2 * (h1 - h0) });
    }
  };
  if (MUMBAI_NIGHT) add(64, -940, 740, -1880, -1180, 40, 230);
  if (MUMBAI_NIGHT) add(30, -1660, -1240, -760, -330, 50, 170);
  add(MUMBAI_NIGHT ? 7 : 3, -320, 300, -420, 620, 24, 60);
  skyline(k, w.glass, towers);

  // Planting: palms and rain trees, instanced.
  const instance = (geo: THREE.BufferGeometry, mat: THREE.Material, list: THREE.Matrix4[], local?: THREE.Matrix4, tint?: () => THREE.Color) => {
    if (!list.length) return;
    const m = new THREE.InstancedMesh(geo, mat, list.length), t = new THREE.Matrix4();
    list.forEach((x, i) => { m.setMatrixAt(i, local ? t.multiplyMatrices(x, local) : x); if (tint) m.setColorAt(i, tint()); });
    m.castShadow = true; m.receiveShadow = true;
    k.group.add(m);
  };
  void palms; void instance;
  // Lawns where the buildings were: the maidan beside the old town, and wide green verges on the way home.
  const greens: [number, number, 1 | -1, number, number][] = [[1040, 1990, -1, B + 6.5, B + 112], [450, 572, 1, B + 6, B + 40], [3950, 4220, 1, B + 6, B + 34], [4240, 4425, -1, B + 6, B + 44], [4440, 5055, -1, B + 6, B + 40], [5060, L - 300, 1, B + 6, B + 44]];
  const grove: Planting[] = []; k.group.add(lawns(k, greens));
  for (const [a, b, side, l0, l1] of greens) for (let s = a + 6; s < b; s += 9 + rng.next() * 9) { const deep = rng.next() ** 1.5, p = track.poseAt(s, side * (l0 + 4 + deep * (l1 - l0 - 8))); if (l1 > B + 100 && deep > 0.2 && deep < 0.82) continue; if (k.free(p.x, -p.y, 4)) grove.push({ x: p.x, z: -p.y, young: rng.next() < 0.18, kind: 'broad' }); }
  const planting: Planting[] = [], from = (l: THREE.Matrix4[], kind: 'palm' | 'broad') => { for (const m of l) planting.push({ x: m.elements[12], z: m.elements[14], young: kind === 'broad' && vn(m.elements[12] / 9, m.elements[14] / 9) < 0.3, kind }); };
  if (MUMBAI_NIGHT) from(palmAt, 'palm'); else k.group.add(coconuts(k, palmAt.map((m) => ({ x: m.elements[12], z: m.elements[14] })))); from(leafAt, 'broad');
  k.group.add(still(jungle(k, planting, [], () => 0, { tint: [1.25, 1.12, 0.95], height: 0.62, bark: 0xfff4e4, street: true })));
  k.group.add(still(jungle(k, grove, [], () => 0, { tint: [1.12, 1.08, 0.86], height: 0.86, bark: 0xe8dccb, street: true })));
  // People along the pavements and at the railings.
  for (const [a, b] of [[290, 400], [440, 575], [1030, 2000], [3950, 4420], [4440, 5290]] as const) for (const side of [1, -1] as const) { if (side > 0 && a === 3950) continue; for (let s = a; s < b; s += 4 + rng.next() * 12) { const lat = k.front(s, side, 2) + 1.2 + rng.next() ** 2 * 3.6, p = track.poseAt(s, side * lat); if (k.free(p.x, -p.y, 0.3)) seats.push({ x: p.x, y: 0.05, z: -p.y, facing: p.heading + (side > 0 ? 0 : Math.PI), light: 0.8 }); } }
  pavementLife(k, 1420, 1530, 1);
  if (MUMBAI_NIGHT) k.group.add(wires(k, [[1290, 1540]]));
  k.group.add(buildCrowd(seats, aniso, 11));

  if (MUMBAI_NIGHT) {
    k.nightHalos = true; k.hazyLights = false;
    const L0: CityLight[] = [], SODIUM = 0xffc48c, WHITE = 0xffe2b4, post = k.paint(0x4a5055, 0.6, 0.5), head = k.paint(0xffc27a, 0.4, 0, 3);
    // Street lamps on long arms over the road, both sides in turn, wherever there is not already a row of globes.
    for (let s = 12, n = 0; s < L; s += 27, n++) {
      if ((s > BAY[0] - 10 && s < BRIDGE[1]) || (s > METRO[0] && s < METRO[1]) || Math.abs(s - RAIL_BRIDGE) < 14) continue;
      const harbour = s > HARBOUR[0] - 10 && s < HARBOUR[1], side = (harbour || s < 260 || s > L - 330) ? (s < 260 || s > L - 330 ? 1 : -1) : n % 2 ? 1 : -1, f = k.frame(s, side, B + 1.1), v = V(0, 0, 3.4).applyMatrix4(f);
      k.put(post, cyl(0.09, 0.15, 10, 7), f, 0, 5, 0, 0, false); k.rod(post, f, V(0, 9.8, 0), V(0, 10.5, 3.2), 0.06, 5, false); k.put(head, box(0.34, 0.1, 0.9), f, 0, 10.45, 3.5, 0, false); k.light(f, 0, 10.4, 3.5);
      L0.push({ x: v.x, z: v.z, r: 31, c: SODIUM, a: 0.66, glint: true });
    }
    for (let i = 0; i < k.lights.length; i += 3) { const [x, y, z] = [k.lights[i], k.lights[i + 1], k.lights[i + 2]]; if (y < 10.3 && k.distance(x, z) < B + 3.6) L0.push({ x, z, r: 29, c: WHITE, a: 0.58, glint: true }); }
    // Pit wall and garages under white working lights.
    for (let s = -300; s < 250; s += 18) { const p = track.poseAt((s + L) % L, -(B - 1)); L0.push({ x: p.x, z: -p.y, r: 21, c: 0xeef2ff, a: 0.5, glint: s % 36 === 0 }); }
    // Light spilling from the shops, never quite the same colour twice.
    for (const [a, b] of [[262, 575], [1030, 2000], [3950, 5290]] as const) for (const side of [1, -1] as const) for (let s = a; s < b; s += 7) { if (side > 0 && ((s > 1160 && s < 1240) || Math.abs(s - RAJA) < 36)) continue; const p = track.poseAt(s, side * (k.front(s, side, 3) + 4)); L0.push({ x: p.x, z: -p.y, r: 9 + rng.next() * 4, c: pick(rng, [0xffc27a, 0xffcf96, 0xe6f0e0, 0xffd9a0]), a: 0.07 + rng.next() * 0.16, glint: rng.next() < 0.12 }); }
    for (let x = -36; x <= 36; x += 12) { const p = track.poseAt((METRO[0] + METRO[1]) / 2 + x, 5); L0.push({ x: p.x, z: -p.y, r: 20, c: 0xe8f0e8, a: 0.4, glint: true }); }
    for (let s = METRO[0]; s < METRO[1]; s += 25) { const p = track.poseAt(s, 0); L0.push({ x: p.x, z: -p.y, r: 17, c: 0xffe8c4, a: 0.42, glint: true }); }
    // Floodlit landmarks: the station in amber and violet, warm stone at the Gateway and the hotel, saffron for the statue.
    const wash = (s: number, side: 1 | -1, lat: number, half: number, step: number, r: number, c: (i: number) => number, a: number) => { for (let x = -half, i = 0; x <= half; x += step, i++) { const p = track.poseAt(s + x, side * lat); L0.push({ x: p.x, z: -p.y, r, c: c(i), a, flood: true }); } };
    wash(150, 1, B + 12, 92, 15, 26, (i) => [0xffbe7c, 0xffb468, 0xffc890][i % 3], 0.3); wash(800, 1, B + 14, 26, 13, 34, () => 0xffb45a, 0.33); wash(785, -1, B + 9, 80, 16, 24, () => 0xffcf90, 0.40);
    wash(705, 1, B + 16, 8, 8, 24, () => 0xffa84a, 0.42); wash(1200, 1, B + 12, 20, 10, 24, () => 0xffa050, 0.27); wash(RAJA, 1, B + 10, 16, 8, 30, () => 0xffb050, 0.13);
    for (let s = BAY[0]; s < BAY[1]; s += 24) wash(s, -1, B + 8, 0, 9, 18, (_) => 0xe8a860, 0.07);
    for (let s = BRIDGE[0] + 60; s < BRIDGE[1]; s += 60) for (const side of [1, -1] as const) wash(s, side, B, 0, 9, 48, () => 0x86a8ff, 0.6);
    neon(k, [[290, 400, -1], [445, 575, 1], [1040, 1165, 1], [1250, 1540, 1], [1040, 1990, -1], [1735, 1990, 1], [4240, 4420, 1], [4240, 4420, -1], [4730, 5280, 1], [4730, 5280, -1], [3960, 4210, -1]], L0);
    k.group.add(bulbs(k, [[1590, 1688, 24]], L0));
    // Red lamps on the tall towers.
    const red: number[] = []; for (const t of towers) if (t.h > 95) red.push(t.x, t.h + 2, t.z); const rg = new THREE.BufferGeometry(); rg.setAttribute('position', new THREE.Float32BufferAttribute(red, 3)); k.group.add(new THREE.Points(rg, new THREE.PointsMaterial({ color: 0xff3020, size: 3.2, sizeAttenuation: false })));
    lightCity(k, L0);
  }

  k.finish();
  return k.group;
}

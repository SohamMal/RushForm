import * as THREE from 'three';
import type { TrackModel } from '../../sim/track/trackModel';
import { CityKit, seaMaterial, waterSheet, type Frame } from './cityKit';
import type { Footprint } from './scenery';
import { boats, hoardings, lamp, traffic, type Art } from './mumbai';
import { oldCityWalls } from './jaipur';
import { V, archPath, battlements, box, chhatri, cyl, onion, pierced, plant, treeAt, treeXZ } from './indiaKit';

/**
 * The Taj Mahal at sunrise (visual only), the first of the 7 Wonders. One lap, in order:
 *   north past the red walls of the fort -> over the river -> along the far bank, the tomb across the water
 *   on the right -> back over the second bridge -> the old quarter -> along the garden wall past the great
 *   gate -> home.
 * Our own model of the monument, built from its published proportions; no names, signs or logos.
 */

const RIVER = [330, 590] as const; // track y of the south bank and of the north bank
const TOMB = { x: 0, y: 245 }; // centre of the tomb on its plinth (track x, y)

function stones(k: CityKit) {
  return {
    marble: k.paint(0xf5efe4, 0.6), shade: k.paint(0xe2d8c8, 0.85), inlay: k.paint(0x5a4a3e, 0.8), gold: k.paint(0xd9a640, 0.35, 0.75, 0.15),
    red: k.paint(0xa8553c, 0.9), redD: k.paint(0x86402e, 0.9), white: k.paint(0xf2e9da, 0.8), lawn: k.paint(0x5f9a48, 1), path: k.paint(0xd9c3a2, 0.95), cypress: k.paint(0x2f5a32, 1),
  };
}
type Stones = ReturnType<typeof stones>;

/** Where the Taj group stands: an offset (track x, y) and a height, so it can sit on a raised terrace (the Seven Wonders lap). */
let O = { x: 0, y: 0, h: 0 };
const at = (k: CityKit, x: number, z: number, a = 0): Frame => k.at(x + O.x, z - O.y, a).premultiply(new THREE.Matrix4().makeTranslation(0, O.h, 0));

/** Tomb, mosque and twin, garden and great gate with the tomb's centre `TOMB.y` north of (x, y), standing `h` up. */
export function tajComplex(k: CityKit, x: number, y: number, h: number, withTomb = true): void {
  O = { x, y, h };
  const s = stones(k);
  if (withTomb) { tomb(k, s); twin(k, s, -103); twin(k, s, 103); }
  garden(k, s); greatGate(k, s);
  O = { x: 0, y: 0, h: 0 };
}

/** The tomb alone on its plinth, centred on (x, y) and `h` up, in the given marble. */
export function tajTomb(k: CityKit, x: number, y: number, h: number, marble: THREE.Material, shade: THREE.Material, terrace = 116): void {
  O = { x: x - TOMB.x, y: y - TOMB.y, h };
  tomb(k, { ...stones(k), marble: marble as THREE.MeshStandardMaterial, shade: shade as THREE.MeshStandardMaterial }, terrace);
  O = { x: 0, y: 0, h: 0 };
}

/** One face of the tomb: a wall pierced by a tall central arch and two storeys of smaller arches, with a raised frame. */
function face(k: CityKit, f: Frame, s: Stones, W: number, H: number, big: boolean): void {
  const holes = big ? [archPath(0, 13, 25, 2.5), archPath(-W / 2 + 4.6, 5.2, 11, 2.5), archPath(W / 2 - 4.6, 5.2, 11, 2.5), archPath(-W / 2 + 4.6, 5.2, 10, 17), archPath(W / 2 - 4.6, 5.2, 10, 17)]
    : [archPath(0, 6, 11, 2.5), archPath(0, 6, 10, 17)];
  k.put(s.marble, pierced(W, H, 1.6, holes), f, 0, 0, 0);
  k.put(s.shade, box(W - 1, H - 1, 0.4), f, 0, H / 2, -3.2, 0, false); // recess backs, a shade darker
  if (big) {
    // The raised frame round the great arch and its band of lettering.
    for (const x of [-9.2, 9.2]) k.put(s.marble, box(1.4, H + 2.4, 2.2), f, x, (H + 2.4) / 2, 0.3);
    k.put(s.marble, box(19.8, 1.6, 2.2), f, 0, H + 1.6, 0.3);
    for (const x of [-8.1, 8.1]) k.put(s.inlay, box(0.35, 28, 0.1), f, x, 15.5, 1.45, 0, false);
    k.put(s.inlay, box(16.6, 0.35, 0.1), f, 0, 29.6, 1.45, 0, false);
    for (const x of [-9.2, 9.2]) k.put(s.marble, cyl(0.6, 0.6, 3.6, 8), f, x, H + 4.2, 0.3);
  }
  k.put(s.inlay, box(W - 1, 0.25, 0.1), f, 0, H - 0.9, 0.85, 0, false);
}

/** The tomb, its plinth, four minarets and the river terrace. */
function tomb(k: CityKit, s: Stones, terrace = 330): void {
  const f = at(k, TOMB.x, -TOMB.y, 0), P = 7, half = 28.5, c = 8.2; // plinth height, half width, corner chamfer
  k.put(s.red, box(terrace, 2.2, 95), f, 0, 1.1, -20); // the river terrace
  k.put(s.marble, box(95, P, 95), f, 0, P / 2, 0);
  for (let i = -6; i <= 6; i++) for (const z of [-1, 1]) {
    k.put(s.shade, pierced(5.6, 4.6, 0.4, [archPath(0, 3, 3.6, 0.4)]), f, i * 7, 0, z * 47.6, 0, false);
    k.put(s.shade, pierced(5.6, 4.6, 0.4, [archPath(0, 3, 3.6, 0.4)]), f, z * 47.6, 0, i * 7, Math.PI / 2, false);
  }
  k.put(s.marble, box(96, 0.5, 96), f, 0, P, 0);
  // Four broad faces and four chamfered corners, each a pierced wall, round a solid core.
  const H = 33, mid = half - c / 2, cw = c * Math.SQRT2;
  for (let i = 0; i < 4; i++) {
    const a = i * Math.PI / 2;
    face(k, f.clone().multiply(new THREE.Matrix4().makeRotationY(a)).multiply(new THREE.Matrix4().makeTranslation(0, P, half)), s, 2 * half - 2 * c, H, true);
    face(k, f.clone().multiply(new THREE.Matrix4().makeRotationY(a + Math.PI / 4)).multiply(new THREE.Matrix4().makeTranslation(0, P, mid * Math.SQRT2)), s, cw, H, false);
  }
  const oct = (r: number) => new THREE.Shape([[-half + c, -half], [half - c, -half], [half, -half + c], [half, half - c], [half - c, half], [-half + c, half], [-half, half - c], [-half, -half + c]].map(([x, y]) => new THREE.Vector2(x * r, y * r)));
  k.put(s.shade, new THREE.ExtrudeGeometry(oct(0.88), { depth: H - 0.5, bevelEnabled: false }).rotateX(-Math.PI / 2), f, 0, P, 0);
  k.put(s.marble, new THREE.ExtrudeGeometry(oct(1.02), { depth: 0.8, bevelEnabled: false }).rotateX(-Math.PI / 2), f, 0, P + H, 0);
  for (const [x, z] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) chhatri(k, f, x * 15.5, P + H + 0.8, z * 15.5, 4.2, s.marble, s.marble, 8, true);
  // The drum, ringed with blind arches.
  const D = P + H + 0.8;
  k.put(s.marble, cyl(15.2, 15.6, 8.5, 40), f, 0, D + 4.25, 0);
  for (let i = 0; i < 16; i++) k.put(s.shade, pierced(2.6, 5, 0.3, [archPath(0, 1.6, 4, 0.8)]), f.clone().multiply(new THREE.Matrix4().makeRotationY((i / 16) * Math.PI * 2)), 0, D + 1.5, 15.55, 0, false);
  k.put(s.marble, cyl(15.9, 15.9, 0.6, 40), f, 0, D + 8.6, 0);
  // The great onion dome, the lotus at its top and the gilded finial.
  k.put(s.marble, onion(17.6, 1.35, 48, 0.01), f, 0, D + 8.9, 0);
  const top = D + 8.9 + 17.6 * 1.35 * 1.5 / 1.25;
  k.put(s.marble, new THREE.SphereGeometry(3.2, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.6, 1), f, 0, top - 0.6, 0);
  for (let i = 0; i < 3; i++) k.put(s.gold, new THREE.SphereGeometry(0.9 - i * 0.15, 10, 8), f, 0, top + 1.6 + i * 2.2, 0);
  k.put(s.gold, cyl(0.12, 0.3, 9, 8), f, 0, top + 4.5, 0);
  k.put(s.gold, new THREE.TorusGeometry(0.9, 0.12, 6, 14, Math.PI).rotateZ(Math.PI / 2), f, 0, top + 9.3, 0, 0, false);
  // Minarets at the plinth corners, leaning very slightly outwards.
  for (const [x, z] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
    const fm = f.clone().multiply(new THREE.Matrix4().makeTranslation(x * 43.5, P, z * 43.5)).multiply(new THREE.Matrix4().makeRotationAxis(V(z, 0, -x).normalize(), 0.012));
    k.put(s.marble, cyl(3.3, 3.6, 2, 16), fm, 0, 1, 0);
    k.put(s.marble, cyl(2.35, 3.0, 37, 16), fm, 0, 2 + 18.5, 0);
    for (const y of [13, 25, 36]) {
      k.put(s.marble, cyl(3.7, 3.0, 1.2, 16), fm, 0, y, 0); k.put(s.marble, cyl(3.75, 3.75, 0.25, 16), fm, 0, y + 1.1, 0);
      for (let i = 0; i < 16; i++) { const a = i / 16 * Math.PI * 2; k.put(s.marble, box(0.12, 0.9, 0.12), fm, Math.cos(a) * 3.6, y + 1.65, Math.sin(a) * 3.6, 0, false); }
    }
    for (let y = 4; y < 38; y += 3) k.put(s.inlay, cyl(2.95 - y * 0.017, 2.95 - y * 0.017, 0.12, 16), fm, 0, y, 0, 0, false);
    chhatri(k, fm, 0, 39, 0, 3.1, s.marble, s.marble, 8, true);
  }
}

/** Mosque (west) and its twin (east): red sandstone, three white domes and corner chhatris. */
function twin(k: CityKit, s: Stones, x: number): void {
  const f = at(k, x, -TOMB.y, x < 0 ? Math.PI / 2 : -Math.PI / 2); // front (+z) faces the tomb
  k.put(s.red, pierced(56, 18, 22, [archPath(0, 9, 14, 0.3), archPath(-13, 5, 8, 0.3), archPath(13, 5, 8, 0.3), archPath(-22, 4, 7, 0.3), archPath(22, 4, 7, 0.3)]), f, 0, 2.2, 0);
  k.put(s.redD, box(54, 16, 1), f, 0, 10, -6, 0, false);
  for (const xx of [-5.6, 5.6]) k.put(s.white, box(0.7, 17, 0.3), f, xx, 10.7, 11.1, 0, false);
  k.put(s.white, box(56.4, 0.6, 22.4), f, 0, 20.2, 0);
  battlements(k, s.red, f, -28, 28, 20.4, 11, 0.6, 1.6, 1);
  for (const [xx, r] of [[-15, 5], [0, 7.2], [15, 5]] as const) { k.put(s.white, cyl(r * 0.9, r * 0.95, 3, 24), f, xx, 21.9, -1); k.put(s.white, onion(r, 1.25, 28), f, xx, 23.4, -1); }
  for (const xx of [-1, 1]) for (const zz of [-1, 1]) { k.put(s.red, cyl(2.2, 2.6, 22, 8), f, xx * 28, 13.2, zz * 11); chhatri(k, f, xx * 28, 24.2, zz * 11, 2.6, s.red, s.white, 8, true); }
}

/** The charbagh: lawns in fours, raised water channels crossing at a marble pool, cypress rows, the red garden wall. */
function garden(k: CityKit, s: Stones): void {
  const y0 = -75, y1 = 195, f = at(k, 0, 0, 0), water = seaMaterial(0x6a9fb4);
  const lawn = (x0: number, x1: number, ya: number, yb: number) => k.put(s.lawn, box(x1 - x0, 0.35, yb - ya), f, (x0 + x1) / 2, 0.18, -(ya + yb) / 2, 0, false);
  k.put(s.path, box(310, 0.2, y1 - y0 + 10), f, 0, 0.1, -(y0 + y1) / 2, 0, false);
  for (const [a, b] of [[-150, -6], [6, 150]]) for (const [c, d] of [[y0, 59], [71, y1]]) {
    const mx = (a + b) / 2, my = (c + d) / 2;
    for (const [xa, xb] of [[a, mx - 2], [mx + 2, b]]) for (const [ya, yb] of [[c, my - 2], [my + 2, d]]) lawn(xa, xb, ya, yb);
  }
  const ch = (pts: [number, number][], y = 0.55) => { const m = waterSheet(water, pts.map(([x, yy]) => [x + O.x, -yy - O.y] as [number, number])); m.position.y = y + O.h; k.group.add(m); };
  ch([[-2.5, y0 + 4], [2.5, y0 + 4], [2.5, y1 - 2], [-2.5, y1 - 2]]); ch([[-148, 62.5], [148, 62.5], [148, 67.5], [-148, 67.5]]);
  k.put(s.marble, box(7, 0.5, y1 - y0 - 4), f, 0, 0.3, -(y0 + y1) / 2, 0, false); k.put(s.marble, box(298, 0.5, 7), f, 0, 0.3, -65, 0, false);
  k.put(s.marble, box(22, 1.6, 22), f, 0, 0.8, -65); ch([[-9, 56], [9, 56], [9, 74], [-9, 74]], 1.7);
  for (let y = y0 + 8; y < y1 - 6; y += 8) if (Math.abs(y - 65) > 14) k.put(s.white, cyl(0.12, 0.12, 0.8, 6), f, 0, 0.9, -y, 0, false);
  for (let y = y0 + 6; y < y1 - 4; y += 6.5) if (Math.abs(y - 65) > 16) for (const x of [-6.5, 6.5]) k.put(s.cypress, new THREE.ConeGeometry(1.5, 9, 7), f, x, 5, -y);
  const wall = (ax: number, ay: number, bx: number, by: number) => {
    const l = Math.hypot(bx - ax, by - ay), g = at(k, (ax + bx) / 2, -(ay + by) / 2, Math.atan2(by - ay, bx - ax));
    k.put(s.red, box(l, 7, 1.6), g, 0, 3.5, 0); battlements(k, s.red, g, -l / 2, l / 2, 7, 0, 1.6, 2.2, 0.9);
  };
  wall(-157, -82, -24, -82); wall(24, -82, 157, -82); wall(-157, -82, -157, 290); wall(157, -82, 157, 290);
  for (const [x, y] of [[-157, -82], [157, -82], [-157, 290], [157, 290]]) { k.put(s.red, cyl(4.2, 4.6, 11, 8), at(k, x, -y), 0, 5.5, 0); chhatri(k, at(k, x, -y), 0, 11, 0, 3.4, s.red, s.white, 8, true); }
  for (const x of [-1, 1]) { const g = at(k, x * 157, -65, x < 0 ? Math.PI / 2 : -Math.PI / 2); k.put(s.red, pierced(26, 10, 12, [archPath(0, 6, 8, 0.4)]), g, 0, 0, 0); chhatri(k, g, 0, 10, 0, 3.4, s.red, s.white, 4, true); }
}

/** The great gate: red sandstone framed in white, a deep pointed arch, a row of eleven chhatris and corner turrets. */
function greatGate(k: CityKit, s: Stones): void {
  const f = at(k, 0, 82, 0); // front (+z) faces the road to the south
  k.put(s.red, pierced(42, 25, 30, [archPath(0, 11, 20, 0.2)]), f, 0, 0, 0);
  k.put(s.redD, box(11, 20, 1), f, 0, 10, -11, 0, false);
  for (const z of [-1, 1]) {
    for (const x of [-8, 8]) k.put(s.white, box(0.8, 24, 0.3), f, x, 12, z * 15.15, 0, false);
    k.put(s.white, box(16.8, 0.8, 0.3), f, 0, 23.6, z * 15.15, 0, false);
    k.put(s.white, pierced(12.4, 21, 0.25, [archPath(0, 11, 20, 0.2)]), f, 0, 0, z * 15.12, 0, false);
    for (const x of [-15.5, 15.5]) for (const y of [3, 13]) { k.put(s.white, pierced(6, 8, 0.25, [archPath(0, 4, 7, 0.4)]), f, x, y, z * 15.1, 0, false); k.put(s.redD, box(4, 7, 0.1), f, x, y + 3.8, z * 14.9, 0, false); }
    for (let i = 0; i < 11; i++) chhatri(k, f, -15 + i * 3, 25.3, z * 13.6, 1.25, s.red, s.white, 4, true);
  }
  battlements(k, s.red, f, -21, 21, 25, 15, 0.6, 1.4, 0.8); battlements(k, s.red, f, -21, 21, 25, -15, 0.6, 1.4, 0.8);
  for (const x of [-1, 1]) for (const z of [-1, 1]) { k.put(s.red, cyl(2.7, 3.1, 28, 8), f, x * 21, 14, z * 15); chhatri(k, f, x * 21, 28, z * 15, 3, s.red, s.white, 8, true); }
  // The forecourt: arcades either side and paving down to the road.
  for (const x of [-1, 1]) k.put(s.red, pierced(120, 7, 8, Array.from({ length: 12 }, (_, i) => archPath(-55 + i * 10, 5, 5, 0.3))), at(k, x * 90, 190, 0), 0, 0, 0);
  k.put(s.path, box(300, 0.15, 190), f, 0, 0.07, 95, 0, false);
}

/** The fort: a double ring of red walls with round bastions and a moat, marble palaces with domes inside. */
function fort(k: CityKit, s: Stones): void {
  const ring: [number, number][] = [[-765, -280], [-775, -60], [-790, 160], [-860, 300], [-1050, 360], [-1260, 310], [-1360, 80], [-1330, -170], [-1180, -330], [-960, -370]];
  const water = seaMaterial(0x4f7f70);
  for (let i = 0; i < ring.length; i++) {
    const [ax, ay] = ring[i], [bx, by] = ring[(i + 1) % ring.length], l = Math.hypot(bx - ax, by - ay), g = k.at((ax + bx) / 2, -(ay + by) / 2, Math.atan2(by - ay, bx - ax));
    k.put(s.red, box(l + 4, 22, 9), g, 0, 11, 0); battlements(k, s.redD, g, -l / 2, l / 2, 22, 4, 1.2, 2.6, 1.8);
    k.put(s.red, box(l, 12, 6), g, 0, 6, 16); battlements(k, s.redD, g, -l / 2, l / 2, 12, 19, 1, 2.4, 1.4);
    for (const t of [0.25, 0.75]) { const x = ax + (bx - ax) * t, y = ay + (by - ay) * t; k.put(s.red, cyl(9, 10.5, 25, 14), k.at(x, -y), 0, 12.5, 0); }
    // Moat outside the outer wall (local +z points out of the ring).
    k.put(water, box(l + 8, 0.1, 10), g, 0, 0.08, 31, 0, false);
  }
  // The gate facing the road: twin octagonal towers and a pointed arch.
  const g = k.at(-772, -120, Math.PI / 2 + 0.05);
  k.put(s.red, pierced(30, 26, 14, [archPath(0, 8, 14, 0.3)]), g, 0, 0, 0);
  for (const x of [-15, 15]) { k.put(s.red, cyl(7, 7.6, 30, 8), g, x, 15, 0); chhatri(k, g, x, 30, 0, 4.4, s.red, s.white, 8, true); }
  for (let i = -4; i <= 4; i++) k.put(s.white, box(1.4, 1.4, 0.2), g, i * 2.6, 22, 7.1, 0, false);
  // Marble palaces on the river side, and a sandstone hall with a row of domes.
  const p = k.at(-1150, -260, 0.2);
  k.put(s.red, box(74, 20, 34), p, 0, 10, 0); k.put(s.marble, box(70, 16, 30), p, 0, 28, 0);
  for (const x of [-25, 0, 25]) { k.put(s.marble, cyl(5, 5, 3, 16), p, x, 37.5, 0); k.put(s.gold, onion(5.2, 1.2, 20), p, x, 39, 0); }
  k.put(s.marble, cyl(9, 9, 18, 8), p, 38, 29, 8); k.put(s.marble, onion(7.5, 1.2, 24), p, 38, 38, 8);
  const h = k.at(-1100, -100, 0.1);
  k.put(s.red, box(90, 18, 40), h, 0, 9, 0);
  for (let i = -4; i <= 4; i++) k.put(s.marble, onion(2.4, 1.2, 10), h, i * 10, 18, 0);
}

export function buildTaj(track: TrackModel, footprints: Footprint[], aniso: number, palms: { trunk: THREE.BufferGeometry; crown: THREE.BufferGeometry }): THREE.Group {
  const k = new CityKit(track, footprints, aniso, 1653), s = stones(k), w = oldCityWalls(aniso), B = k.B, rng = k.rng, L = track.length;
  const palmAt: THREE.Matrix4[] = [], leafAt: THREE.Matrix4[] = [];

  // Where the lap crosses the banks (track s), found by walking the centreline.
  const cross: number[] = [];
  for (let sp = 0, prev = track.poseAt(0, 0).y; sp < L; sp += 2) { const y = track.poseAt(sp + 2, 0).y; for (const ry of RIVER) if ((prev - ry) * (y - ry) <= 0) cross.push(sp + 1); prev = y; }
  const [b1a, b1b, b2a, b2b] = cross.sort((a, b) => a - b);
  const xAt = (sp: number, lat: number) => track.poseAt(sp, lat).x;
  // The river in three pieces, between and either side of the two bridges (three z = -track y).
  const river = seaMaterial(0x6b8f96), FAR = 3000, gap = B + 1, S = -RIVER[0], N = -RIVER[1];
  k.group.add(waterSheet(river, [[-FAR, S], [xAt(b1a, gap), S], [xAt(b1b, gap), N], [-FAR, N]]));
  k.group.add(waterSheet(river, [[xAt(b1a, -gap), S], [xAt(b2b, -gap), S], [xAt(b2a, -gap), N], [xAt(b1b, -gap), N]]));
  k.group.add(waterSheet(river, [[xAt(b2b, gap), S], [FAR, S], [FAR, N], [xAt(b2a, gap), N]]));
  const concrete = k.paint(0xcfc4b0, 0.9);
  for (const [a, b] of [[b1a, b1b], [b2a, b2b]]) {
    for (let sp = a + 20; sp < b; sp += 45) { const p = track.poseAt(sp, 0), g = k.at(p.x, -p.y, p.heading); k.put(concrete, box(6, 2, 2 * B + 4), g, 0, -0.6, 0); }
    for (let sp = a; sp < b; sp += 30) for (const side of [1, -1] as const) lamp(k, k.frame(sp, side, B + 1.2), 0, 0, 9);
  }
  // Banks: stone steps on the near side, sand and fields on the far side.
  k.put(k.paint(0xc9b48e, 0.95), box(5200, 0.3, 40), k.at(0, -(RIVER[1] + 20)), 0, 0.1, 0, 0, false);
  for (let x = -1400; x < 1400; x += 7) if (Math.abs(x) > 175 && Math.abs(x - xAt(b1a, 0)) > 30 && Math.abs(x - xAt(b2b, 0)) > 30) k.put(s.path, box(6.6, 1.2, 3), k.at(x, -(RIVER[0] - 2)), 0, -0.2, 0, 0, false);
  boats(k, -350, -(RIVER[0] + RIVER[1]) / 2, 260, 80, 14, 0);
  boats(k, 400, -(RIVER[0] + RIVER[1]) / 2, 220, 80, 10, 0);

  tomb(k, s);
  twin(k, s, -103); twin(k, s, 103);
  garden(k, s);
  greatGate(k, s);
  fort(k, s);
  k.keepouts.push({ x0: 0, z0: 300, x1: 0, z1: -320, r: 175 }, { x0: -1060, z0: 350, x1: -1060, z1: -340, r: 310 });

  // The old quarter beside the east road and the south road.
  for (const side of [1, -1] as const) k.street(b2b + 30, 3020, side, { gap: 5, height: [7, 13], styles: [w.haveli, w.pink], shops: [w.arcade] });
  k.street(3060, 3480, -1, { gap: 6, height: [7, 12], styles: [w.haveli], shops: [w.arcade] });
  k.street(4000, 4380, -1, { gap: 10, height: [8, 14], styles: [w.haveli], leave: 0.3 });
  traffic(k, b2b + 30, 3000, 1, 2.4, 0.4); traffic(k, 3060, 3480, -1, 2.4, 0.4);
  // Far bank: fields with trees.
  k.put(k.paint(0x7f9a4a, 1), box(5000, 0.2, 900), k.at(0, -(RIVER[1] + 600)), 0, 0.12, 0, 0, false);
  for (let x = -1200; x < 1300; x += 45) for (let j = 0; j < 4; j++) { const y = RIVER[1] + 140 + j * 70 + rng.next() * 40, X = x + rng.next() * 30; if (k.free(X, -y, 12)) treeXZ(leafAt, X, -y, 0.8 + rng.next() * 0.5); }

  for (let sp = 0; sp < L; sp += 16) for (const side of [1, -1] as const) {
    const onBridge = (sp > b1a - 15 && sp < b1b + 15) || (sp > b2a - 15 && sp < b2b + 15);
    if (onBridge || sp > L - 320 || sp < 300 || rng.next() < 0.3) continue;
    if (k.front(sp, side, 4) === B) treeAt(k, leafAt, sp, side, B + 4.6, 0.7, 1.05);
  }
  for (let x = -150; x <= 150; x += 25) if (Math.abs(x) > 30) treeXZ(palmAt, x, 300, 0.9);
  // Groves on the open ground of the south bank: round the monument, by the fort and along the roads.
  for (let i = 0; i < 700; i++) {
    const x = -1500 + rng.next() * 3000, y = -900 + rng.next() * (RIVER[0] - 20 + 900);
    if (Math.abs(x) < 190 && y > -300) continue; // the garden and its forecourt
    if (k.free(x, -y, 7)) treeXZ(leafAt, x, -y, 0.75 + rng.next() * 0.5);
  }

  hoardings(k, [[1000, 1, 0.45], [1700, 1, 0.45], [2700, 1, 0.4], [3300, -1, 0.4], [4300, -1, 0.4]], TAJ_ART);
  plant(k, palms, palmAt, leafAt, 0.24);
  k.finish();
  return k.group;
}

const TAJ_ART: Art = [['ताज', 'SUNRISE GRAND PRIX', '#8c1f3a', '#ffe3b0'], ['RUSHFORM', 'WONDER NO. 1', '#12202b', '#d7ff3f'], ['पेठा', 'SWEET AS A FAST LAP', '#d9861c', '#3a160c'], ['RIVER RUN', 'LOOK RIGHT, NOT TOO LONG', '#173f63', '#a8e4ff'], ['MALVADKAR', 'ENGINEERING FOR SPEED', '#14161a', '#e8e8e8']];

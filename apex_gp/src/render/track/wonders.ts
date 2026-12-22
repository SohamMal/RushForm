import * as THREE from 'three';
import type { TrackModel } from '../../sim/track/trackModel';
import { CityKit, seaMaterial, waterSheet } from './cityKit';
import type { Footprint } from './scenery';
import { buildCrowd, type Seat } from './crowd';
import { boats, hoardings, lamp, type Art } from './mumbai';
import { swell } from './seaside';
import { tajComplex } from './taj';
import { Hills, archPath, battlements, box, chhatri, cyl, pierced, plant, treeAt, treeXZ } from './indiaKit';

/**
 * The Seven Wonders Grand Prix at sunset (visual only): one fantasy lap through all seven, in order:
 *   the Rio beach front, Christ the Redeemer on his hill above the grid -> a marble tunnel under the Taj Mahal's
 *   garden -> over the river with the Taj on the right -> an S-bend inside the Colosseum -> along the top of the
 *   Great Wall -> Petra's canyon, opening on the Treasury -> past the pyramid of Chichén Itzá -> Machu Picchu's
 *   terraces under the peak -> down the hill past the favela, back to the beach.
 * Our own models, built from the monuments' published proportions (some enlarged so they read at speed).
 * Track s of each stretch (tools/build-wonders.mjs, start line at s 0 on the beach going west):
 */
const BEACH = [7512, 834] as const; // wraps through s 0
const TUNNEL = [946, 1282] as const;
const WALL = [3370, 4880] as const;
const CANYON = [4930, 5470] as const;
const TREASURY_S = 5516;
const TERRACES = [5990, 6330] as const;

const TAJ = { x: -410, y: -1060, h: 12 }; // the garden's origin (track x, y) and the height of the terrace it stands on
const RIVER = [-720, -540] as const; // track y of the south and north banks
const COLOSSEUM = { x: -950, y: 105, a: 165, b: 135, ai: 118, bi: 90 }; // centre, outer and arena half-axes (north-south a, east-west b)
const CHRIST = { x: 1060, y: -430 };
const PYRAMID = { x: 1000, y: 390 };

type Palms = { trunk: THREE.BufferGeometry; crown: THREE.BufferGeometry };

/** A mesh through rows of points with a colour per point (rock faces, seating), added straight to the group. */
function sheet(k: CityKit, rows: THREE.Vector3[][], cols: THREE.Color[][]): void {
  const pos: number[] = [], col: number[] = [], idx: number[] = [], W = rows[0].length;
  rows.forEach((r, i) => r.forEach((p, j) => { pos.push(p.x, p.y, p.z); col.push(cols[i][j].r, cols[i][j].g, cols[i][j].b); }));
  for (let i = 0; i + 1 < rows.length; i++) for (let j = 0; j + 1 < W; j++) { const a = i * W + j; idx.push(a, a + 1, a + W, a + 1, a + W + 1, a + W); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx); g.computeVertexNormals();
  const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, side: THREE.DoubleSide }));
  m.castShadow = true; m.receiveShadow = true;
  k.group.add(m);
}

const wave = (a: number, b: number) => Math.sin(a * 0.031 + b * 0.7) * 0.6 + Math.sin(a * 0.093 + b * 1.9) * 0.3 + Math.sin(a * 0.21 + b * 3.1) * 0.1;

/* ------------------------------------------------------------------ 1. Rio */

/** Christ the Redeemer: pedestal, robe, outstretched arms and head, about 2.5 times life so it reads from the grid. */
function redeemer(k: CityKit, x: number, z: number, y0: number): void {
  const f = k.at(x, z, 0).premultiply(new THREE.Matrix4().makeTranslation(0, y0, 0)).multiply(new THREE.Matrix4().makeScale(1.7, 1.7, 1.7)), stone = k.paint(0xeae5d8, 0.75, 0, 0.18), base = k.paint(0xb9b2a2, 0.9);
  k.put(base, box(18, 3, 18), f, 0, 1.5, 0); k.put(base, box(13, 19, 13), f, 0, 12.5, 0); k.put(base, box(15, 1.2, 15), f, 0, 22.4, 0);
  k.put(stone, cyl(4.6, 6.6, 46, 18), f, 0, 23 + 23, 0); // the robe, wider at the hem
  k.put(stone, cyl(5.2, 4.8, 10, 16).scale(1, 1, 0.7), f, 0, 23 + 50, 0); // chest
  k.put(stone, box(15, 5.5, 6), f, 0, 23 + 54.5, 0); // shoulders
  k.put(stone, box(70, 4.4, 4.6), f, 0, 23 + 55, 0); // arms
  k.put(stone, box(54, 7, 2.6), f, 0, 23 + 50.5, 0.4); // the sleeves hanging under the arms
  for (const s of [-1, 1]) k.put(stone, box(3, 5, 3.4), f, s * 36, 23 + 54, 0); // hands
  k.put(stone, cyl(1.8, 2.1, 3, 10), f, 0, 23 + 59, 0); k.put(stone, new THREE.SphereGeometry(3.4, 14, 10).scale(1, 1.2, 1), f, 0, 23 + 63.5, 0);
  for (const [lx, lz] of [[-12, 12], [12, 12], [-12, -12], [12, -12]]) k.light(f, lx, 2, lz);
}

/** Copacabana's black-and-white wave paving, as a strip between the barrier and the sand. */
function wavePaving(k: CityKit, x0: number, x1: number, z: number, w: number): void {
  const c = document.createElement('canvas'); c.width = 256; c.height = 64;
  const g = c.getContext('2d');
  if (g) {
    g.fillStyle = '#efece4'; g.fillRect(0, 0, 256, 64); g.fillStyle = '#2a2a2a';
    g.beginPath(); g.moveTo(0, 64);
    for (let x = 0; x <= 256; x += 4) g.lineTo(x, 32 + Math.sin((x / 256) * Math.PI * 4) * 18 - 9);
    g.lineTo(256, 64); g.closePath(); g.fill();
    g.fillStyle = '#efece4'; g.beginPath(); g.moveTo(0, 64);
    for (let x = 0; x <= 256; x += 4) g.lineTo(x, 50 + Math.sin((x / 256) * Math.PI * 4) * 10);
    g.lineTo(256, 64); g.closePath(); g.fill();
  }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = k.aniso;
  const geo = new THREE.PlaneGeometry(x1 - x0, w).rotateX(-Math.PI / 2), uv = geo.getAttribute('uv');
  for (let i = 0; i < uv.count; i++) uv.setXY(i, (uv.getX(i) * (x1 - x0)) / 16, uv.getY(i) * (w / 4));
  const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ map: t, roughness: 0.85, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 }));
  m.position.set((x0 + x1) / 2, 0.06, z); m.receiveShadow = true;
  k.group.add(m);
}

function rio(k: CityKit, hills: Hills, palmAt: THREE.Matrix4[]): void {
  const B = k.B, L = k.track.length, sea = seaMaterial(0x2c7390);
  // The sea south of the beach; the coast turns south at the west end, where the Taj's grounds begin.
  k.group.add(waterSheet(sea, [[-320, 3200], [3200, 3200], [3200, 1068], [-140, 1068], [-205, 1120], [-236, 1500]]));
  k.put(k.paint(0xe6d3a4, 1), box(3000, 0.3, 44), k.at(1300, 1048), 0, 0.12, 0, 0, false);
  wavePaving(k, -150, 2700, 1021, 9);
  for (const [a, b] of [[BEACH[0], L], [0, BEACH[1]]] as const) k.group.add(swell(k, a, b, () => B + 52, 210));
  // Promenade palms and lamps, umbrellas on the sand, kiosks.
  for (let s = BEACH[0]; s < L + BEACH[1]; s += 26) { const S = s % L; treeAt(k, palmAt, S, 1, B + 3.5, 0.95, 1.25); if (Math.floor(s / 26) % 3 === 0) lamp(k, k.frame(S, 1, B + 1.4), 0, 0, 8); }
  const pole = k.paint(0xdddddd, 0.5);
  for (let i = 0; i < 160; i++) {
    const x = -100 + k.rng.next() * 2700, z = 1034 + k.rng.next() * 26, f = k.at(x, z);
    k.put(pole, cyl(0.05, 0.05, 2.4, 4), f, 0, 1.2, 0, 0, false);
    k.put(k.paint([0xe0452f, 0xf2c230, 0x2f8fd8, 0x3fb36b, 0xf28ac0][i % 5], 0.8), new THREE.ConeGeometry(1.5, 0.7, 8), f, 0, 2.5, 0, 0, false);
  }
  for (let x = 0; x < 2600; x += 210) { const f = k.at(x, 1030); k.put(k.paint(0x2f9d7a, 0.7), box(5, 3, 4), f, 0, 1.5, 0); k.put(k.paint(0xf4f0e6, 0.7), box(6.4, 0.3, 5.4), f, 0, 3.2, 0); }
  // Sugarloaf out in the bay, and its little brother.
  const rock = new Hills(k, new THREE.Color(0x5e6058), new THREE.Color(0x3e6a38), new THREE.Color(0x7a7a68));
  rock.add(700, 1520, 120, 190); rock.add(520, 1440, 80, 95); rock.add(1900, 1700, 200, 140);
  // Corcovado with the statue on top, and the favela on the slope across the road.
  hills.add(CHRIST.x, -CHRIST.y, 270, 230);
  redeemer(k, CHRIST.x, -CHRIST.y, hills.height(CHRIST.x, -CHRIST.y) - 2);
  hills.add(1880, 420, 260, 140);
  const tints = [0xe8b84a, 0xd65a3a, 0x4f9fd6, 0xe6e0d0, 0x7cbf5a, 0xd982b0, 0xf0f0e8, 0xc9873c];
  for (let i = 0; i < 420; i++) {
    const a = k.rng.next() * Math.PI * 2, r = Math.sqrt(k.rng.next()) * 240, x = 1880 + Math.cos(a) * r, z = 420 + Math.sin(a) * r;
    if (k.distance(x, z) < B + 14) continue;
    const y = hills.height(x, z), w = 4 + k.rng.next() * 4, h = 3 + Math.floor(k.rng.next() * 3) * 2.8;
    k.put(k.paint(tints[i % tints.length], 0.9), box(w, h, w * 0.8), k.at(x, z, k.rng.next() * 0.6), 0, y + h / 2 - 1, 0);
  }
}

/* ------------------------------------------------------------------ 2. Under the Taj Mahal */

/** The red sandstone terrace the garden stands on, with the lit marble tunnel the road runs through. */
function tajTerrace(k: CityKit): void {
  const H = TAJ.h, x0 = TAJ.x - 168, x1 = TAJ.x + 168, cx = TAJ.x, road = -1000, half = 17;
  const red = k.paint(0xa8553c, 0.9), redD = k.paint(0x86402e, 0.9), marble = k.paint(0xf5efe4, 0.6), white = k.paint(0xf2e9da, 0.8), glow = k.paint(0xfff0cc, 0.5, 0, 1.2);
  const block = (ya: number, yb: number) => k.put(red, box(x1 - x0, H, yb - ya), k.at(cx, -(ya + yb) / 2), 0, H / 2, 0);
  block(TAJ.y - 285, road - half - 0.8); block(road + half + 0.8, TAJ.y + 318);
  k.put(red, box(x1 - x0, 1.2, 2 * half + 2), k.at(cx, -road), 0, H - 0.6, 0); // the roof over the road
  // Inside: marble walls, a coffered ceiling, lamps along both sides.
  for (const side of [-1, 1]) {
    k.put(marble, box(x1 - x0, H - 1.2, 0.6), k.at(cx, -(road + side * half)), 0, (H - 1.2) / 2, 0);
    for (let x = x0 + 6; x < x1; x += 12) {
      k.put(white, pierced(9, 8.6, 0.3, [archPath(0, 6.4, 7.6, 0.5)]), k.at(x, -(road + side * (half - 0.4)), side > 0 ? Math.PI : 0), 0, 0, 0, 0, false);
      k.put(glow, box(1.6, 0.5, 0.3), k.at(x, -(road + side * (half - 0.6))), 0, 8.2, 0, 0, false);
      k.light(k.at(x, -(road + side * (half - 1))), 0, 8.2, 0);
    }
  }
  for (let x = x0 + 6; x < x1; x += 12) k.put(glow, box(0.6, 0.15, 2 * half - 4), k.at(x, -road), 0, H - 1.28, 0, 0, false);
  // The portals: a great pointed arch in a white frame, with chhatris over it; blind arcades along the faces.
  for (const e of [-1, 1]) {
    const f = k.at(cx + e * 168.8, -road, e > 0 ? Math.PI / 2 : -Math.PI / 2);
    k.put(red, pierced(60, H + 6, 2, [archPath(0, 2 * half, H - 0.6, 0.01)]), f, 0, 0, 0);
    k.put(white, pierced(2 * half + 3, H + 1, 0.3, [archPath(0, 2 * half, H - 0.6, 0.01)]), f, 0, 0, 1.1, 0, false);
    for (const x of [-25, -12, 12, 25]) chhatri(k, f, x, H + 6, 0, 2.6, red, marble, 8, true);
    battlements(k, redD, f, -30, 30, H + 6, 0, 2, 2.4, 1.2);
  }
  for (const [x, a] of [[x0 - 0.2, Math.PI / 2], [x1 + 0.2, -Math.PI / 2]] as const) {
    for (let y = TAJ.y - 280; y < TAJ.y + 312; y += 11) if (Math.abs(y - road) > 32) k.put(redD, pierced(9, H - 2, 0.4, [archPath(0, 6, H - 4, 1)]), k.at(x, -y, a), 0, 0, 0, 0, false);
  }
  for (let x = x0 + 6; x < x1; x += 11) for (const y of [TAJ.y - 285.2, TAJ.y + 318.2]) k.put(redD, pierced(9, H - 2, 0.4, [archPath(0, 6, H - 4, 1)]), k.at(x, -y, 0), 0, 0, 0, 0, false);
  k.put(white, box(x1 - x0 + 1, 0.5, 604), k.at(cx, -(TAJ.y + 16.5)), 0, H, 0, 0, false);
}

function river(k: CityKit, track: TrackModel): void {
  const B = k.B, cross: number[] = [];
  for (let sp = 1500, prev = track.poseAt(1500, 0).y; sp < 2400; sp += 2) { const y = track.poseAt(sp + 2, 0).y; for (const ry of RIVER) if ((prev - ry) * (y - ry) <= 0) cross.push(sp + 1); prev = y; }
  const [a, b] = cross, xs = (sp: number, lat: number) => track.poseAt(sp, lat).x, water = seaMaterial(0x6b8f96), S = -RIVER[0], N = -RIVER[1];
  k.group.add(waterSheet(water, [[-2600, S], [xs(a, B + 1), S], [xs(b, B + 1), N], [-2600, N]]));
  k.group.add(waterSheet(water, [[xs(a, -B - 1), S], [1000, S], [1000, N], [xs(b, -B - 1), N]]));
  const concrete = k.paint(0xcfc4b0, 0.9), sand = k.paint(0xc9b48e, 0.95), stone = k.paint(0xd9c3a2, 0.95);
  for (let sp = a + 10; sp < b; sp += 40) { const p = track.poseAt(sp, 0); k.put(concrete, box(6, 2, 2 * B + 4), k.at(p.x, -p.y, p.heading), 0, -0.6, 0); }
  for (let sp = a - 20; sp < b + 20; sp += 28) for (const side of [1, -1] as const) lamp(k, k.frame(sp, side, B + 1.2), 0, 0, 9);
  k.put(sand, box(3400, 0.3, 36), k.at(-900, -(RIVER[1] + 18)), 0, 0.1, 0, 0, false);
  for (let x = -2000; x < 860; x += 7) if (Math.abs(x - xs(a, 0)) > 30 && (x < TAJ.x - 170 || x > TAJ.x + 170)) k.put(stone, box(6.6, 1.2, 3), k.at(x, -(RIVER[0] - 2)), 0, -0.2, 0, 0, false);
  boats(k, -500, -(RIVER[0] + RIVER[1]) / 2, 300, 60, 12, 0); boats(k, -1500, -(RIVER[0] + RIVER[1]) / 2, 300, 60, 8, 0);
}

/* ------------------------------------------------------------------ 3. The Colosseum */

function colosseum(k: CityKit, seats: Seat[]): void {
  const C = COLOSSEUM, B = k.B, travertine = k.paint(0xcdb48a, 0.95), dark = k.paint(0x8f7556, 0.95), seat = k.paint(0xbfa77e, 1), podium = k.paint(0xe2d6bd, 0.9);
  const n = 104, pt = (t: number, u: number): [number, number] => { const a = C.ai + (C.a - C.ai) * u, b = C.bi + (C.b - C.bi) * u; return [C.x + Math.cos(t) * b, -(C.y + Math.sin(t) * a)]; };
  const open = (x: number, z: number) => k.distance(x, z) < B + 6;
  for (let i = 0; i < n; i++) {
    const t0 = (i / n) * Math.PI * 2, t1 = ((i + 1) / n) * Math.PI * 2, tm = (t0 + t1) / 2;
    const [ax, az] = pt(t0, 1), [bx, bz] = pt(t1, 1), w = Math.hypot(bx - ax, bz - az), f = k.at((ax + bx) / 2, (az + bz) / 2, Math.atan2(-(bz - az), bx - ax));
    const [ix, iz] = pt(tm, 0), [ox, oz] = pt(tm, 1), gate = open(ox, oz) || open(ix, iz) || open(...pt(tm, 0.5));
    // The fallen stretch of the outer ring on the west side: two storeys left standing.
    const ruin = tm > 2.55 && tm < 3.55, H = ruin ? 24.5 + 4 * Math.sin(i * 1.7) : 48;
    const holes = [archPath(0, w * 0.56, 8.5, 0.8), archPath(0, w * 0.56, 8, 12.6)];
    if (!ruin) holes.push(archPath(0, w * 0.56, 8, 24.6));
    if (gate) {
      // The road goes in under an arch: the wall bridges the gap, high above the cars.
      k.put(travertine, box(w + 0.3, H - 24, 4), f, 0, 24 + (H - 24) / 2, 0);
      continue;
    }
    k.put(travertine, pierced(w + 0.3, Math.min(H, 36), 4, holes), f, 0, 0, 0);
    if (!ruin) { k.put(travertine, box(w + 0.3, 12, 4), f, 0, 42, 0); k.put(dark, box(w * 0.3, 2.2, 0.3), f, 0, 42, -2.1, 0, false); }
    for (const y of [11.6, 23.6, 35.6]) if (y < H) k.put(travertine, box(w + 0.4, 0.9, 5), f, 0, y, 0, 0, false);
    k.put(travertine, box(1, Math.min(H, 36), 0.9), f, -w / 2, Math.min(H, 36) / 2, -2.2, 0, false);
    // Seating: eight tiers rising from the arena wall to the outer ring.
    for (let r = 0; r < 8; r++) {
      const u0 = r / 8, u1 = (r + 1) / 8, [p0x, p0z] = pt(tm, (u0 + u1) / 2), [q0x, q0z] = pt(t0, u0), [q1x, q1z] = pt(t1, u0);
      const ww = Math.hypot(q1x - q0x, q1z - q0z) + 0.4, dd = Math.hypot(...[pt(tm, u1)[0] - pt(tm, u0)[0], pt(tm, u1)[1] - pt(tm, u0)[1]] as [number, number]) + 0.3, y = 4.5 + r * 4.1;
      k.put(seat, box(ww, y, dd), k.at(p0x, p0z, Math.atan2(-(q1z - q0z), q1x - q0x)), 0, y / 2, 0, 0, r === 7);
      if ((i + r) % 2 === 0 && r < 7) seats.push({ x: p0x, z: p0z, y, facing: Math.atan2(C.x - p0x, -C.y - p0z), light: 0.95 });
    }
    k.put(podium, box(Math.hypot(...[pt(t1, 0)[0] - pt(t0, 0)[0], pt(t1, 0)[1] - pt(t0, 0)[1]] as [number, number]) + 0.3, 4.5, 1.2), k.at(...pt(tm, 0), Math.atan2(-(pt(t1, 0)[1] - pt(t0, 0)[1]), pt(t1, 0)[0] - pt(t0, 0)[0])), 0, 2.25, 0);
  }
  // The arena floor, sand.
  k.put(k.paint(0xd8c08e, 1), new THREE.CircleGeometry(1, 56).scale(C.bi, C.ai, 1).rotateX(-Math.PI / 2), k.at(C.x, -C.y), 0, 0.03, 0, 0, false);
  // Ruins round it: the arch of triumph and broken columns of the forum.
  const arch = k.at(C.x + 260, -(C.y - 60), Math.PI / 2);
  k.put(travertine, pierced(26, 21, 8, [archPath(0, 7, 12, 0.3), archPath(-8.5, 3, 6, 0.3), archPath(8.5, 3, 6, 0.3)]), arch, 0, 0, 0);
  k.put(travertine, box(27, 4, 8.5), arch, 0, 23, 0);
  for (let i = 0; i < 14; i++) { const x = C.x - 330 + (i % 7) * 18, z = -(C.y + 40 + Math.floor(i / 7) * 60), h = 6 + ((i * 7) % 9); if (k.free(x, z, 4)) k.put(podium, cyl(1.1, 1.2, h, 10), k.at(x, z), 0, h / 2, 0); }
}

/* ------------------------------------------------------------------ 4. The Great Wall */

function greatWall(k: CityKit, hills: Hills, track: TrackModel): void {
  const B = k.B, stone = k.paint(0xb6aa8a, 0.95), stoneD = k.paint(0x9a8e70, 0.95), roof = k.paint(0x5a4a3a, 0.9);
  // The road is the walkway: crenellated parapets on both sides.
  for (let s = WALL[0]; s < WALL[1]; s += 6) for (const side of [1, -1] as const) {
    const f = k.frame(s, side, B + 1.2);
    k.put(stone, box(6.3, 1.4, 1.1), f, 0, 0.7, 0, 0, false);
    k.put(stoneD, box(2.6, 1.1, 1.1), f, -1.5, 1.95, 0, 0, false);
    k.put(stone, box(6.6, 4, 6), f, 0, -1.6, -3.4, 0, false); // the wall body beneath, showing from above
  }
  // Watchtowers astride the road: the cars go through the arch.
  const towers: [number, number][] = [];
  for (const s of [WALL[0] + 120, WALL[0] + 520, WALL[0] + 900, WALL[0] + 1300]) {
    const p = track.poseAt(s, 0), f = k.at(p.x, -p.y, p.heading + Math.PI / 2);
    k.put(stone, pierced(2 * B + 18, 17, 13, [archPath(0, 2 * B + 1, 12, 0.01)]), f, 0, 0, 0);
    for (const z of [-6.6, 6.6]) for (const x of [-14, 0, 14]) if (x !== 0) k.put(stoneD, box(2.4, 3.6, 0.3), f, x, 13.4, z, 0, false);
    battlements(k, stoneD, f, -(B + 9), B + 9, 17, 6, 1, 2.4, 1.3); battlements(k, stoneD, f, -(B + 9), B + 9, 17, -6, 1, 2.4, 1.3);
    k.put(roof, new THREE.ConeGeometry(9, 4, 4).rotateY(Math.PI / 4).scale(1.4, 1, 0.7), f, 0, 19, 0);
    towers.push([p.x, -p.y]);
  }
  // Mountains on both sides, and the wall carrying on across their ridges.
  const ridge: [number, number, number, number][] = [[-1350, -1000, 330, 210], [-650, -1180, 300, 190], [80, -1150, 280, 170], [-1700, -650, 300, 170], [-300, -1520, 380, 260], [420, -1480, 300, 200],
    [-450, -430, 150, 80], [150, -440, 170, 90], [-1450, -300, 220, 110]];
  for (const [x, z, r, h] of ridge) if (k.distance(x, z) > r + B + 25) hills.add(x, z, r, h);
  hills.wall([[-955, -705], [-1120, -760], [-1350, -900], [-1500, -1060], [-1720, -1180]], stone, 9, 6, 90);
  hills.wall([[towers[1][0], towers[1][1] - B - 9], [towers[1][0] + 40, -980], [-650, -1180], [-560, -1400], [-300, -1520], [-120, -1700]], stone, 9, 6, 90);
  hills.wall([[towers[2][0], towers[2][1] + B + 9], [towers[2][0] - 20, -560], [-120, -470], [150, -440], [260, -380]], stone, 8, 5, 90);
  hills.wall([[towers[3][0], towers[3][1] - B - 9], [towers[3][0] + 30, -990], [420, -1480], [560, -1700]], stone, 9, 6, 90);
}

/* ------------------------------------------------------------------ 5. Petra */

/** Sheer banded sandstone either side of the road through the canyon, with a plateau on top. */
function canyon(k: CityKit, track: TrackModel): void {
  const B = k.B, bands = [0xc9705a, 0xa64c3c, 0xd88c5c, 0xe3b48c, 0xb65f48].map((c) => new THREE.Color(c));
  for (const side of [1, -1] as const) {
    const rows: THREE.Vector3[][] = [], cols: THREE.Color[][] = [];
    for (let s = CANYON[0]; s <= CANYON[1]; s += 2.5) {
      const ramp = THREE.MathUtils.smoothstep(Math.min(s - CANYON[0], CANYON[1] - s), 0, 70), n = wave(s, side), H = (46 + 22 * wave(s * 0.6, side + 4)) * (0.15 + 0.85 * ramp);
      const j = (q: number) => 2.2 * wave(s * 2.9 + q * 37, side + q);
      const prof: [number, number][] = [[B + 1.4 + 1.2 * n, -0.5], [B + 2.2 + j(1), H * 0.12], [B + 2.4 + 2 * n + j(2), H * 0.25], [B + 3.6 + j(3), H * 0.37], [B + 1.8 + 3 * wave(s * 1.7, side) + j(4), H * 0.5], [B + 3.2 + j(5), H * 0.64], [B + 4 + 3 * n + j(6), H * 0.78], [B + 5.5 + j(7), H * 0.9], [B + 7 + 4 * n, H], [B + 34, H * 0.97]];
      rows.push(prof.map(([lat, y]) => { const p = track.poseAt(s, side * lat); return new THREE.Vector3(p.x, y, -p.y); }));
      cols.push(prof.map(([, y]) => { const b = Math.floor(((y + 3 * wave(s * 2.3, side)) / 5.5) % bands.length + bands.length) % bands.length; return bands[b].clone().multiplyScalar(0.82 + 0.25 * (0.5 + 0.5 * wave(s * 3.1 + y, side))); }));
    }
    sheet(k, rows, cols);
  }
}

/** The Treasury carved into a cliff at the canyon's mouth: two storeys of columns, a pediment and the round tholos. */
function treasury(k: CityKit): void {
  const f = k.frame(TREASURY_S, -1, k.B + 16), face = k.paint(0xd9906a, 0.9), shade = k.paint(0x8f4c38, 0.95), rock = k.paint(0xb4644c, 1);
  k.put(rock, box(90, 70, 26), f, 0, 35, -16);
  k.put(shade, box(34, 42, 1), f, 0, 21, -2.6, 0, false);
  k.put(face, box(31, 1.6, 6), f, 0, 0.8, 1);
  for (let i = 0; i < 6; i++) { const x = -11.5 + i * 4.6; k.put(face, cyl(0.85, 0.95, 12.6, 12), f, x, 1.6 + 6.3, 1.8); k.put(face, box(2.3, 1.1, 2.3), f, x, 14.7, 1.8); }
  k.put(face, box(29, 3, 3.2), f, 0, 16.7, 1.6);
  const tri = (w: number, h: number) => new THREE.ExtrudeGeometry(new THREE.Shape([new THREE.Vector2(-w / 2, 0), new THREE.Vector2(w / 2, 0), new THREE.Vector2(0, h)]), { depth: 3, bevelEnabled: false }).translate(0, 0, -1.5);
  k.put(face, tri(15, 4.2), f, 0, 18.2, 1.6);
  k.put(face, box(30, 1.4, 3), f, 0, 23, 0.6);
  // Upper storey: side pavilions with half pediments, the tholos in the middle with its conical roof and urn.
  for (const x of [-1, 1]) {
    k.put(face, box(7, 11, 3.4), f, x * 11.5, 29.2, 0.4);
    for (const xx of [-2.6, 2.6]) k.put(face, cyl(0.65, 0.7, 11, 10), f, x * 11.5 + xx, 29.2, 2.3);
    k.put(face, tri(14, 3.4).scale(0.5, 1, 1), f, x * 11.5 + x * 1.8, 34.8, 0.6);
  }
  k.put(face, cyl(4, 4, 11.5, 18), f, 0, 29.5, 0);
  for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2; k.put(face, cyl(0.45, 0.45, 11, 8), f, Math.cos(a) * 4.6, 29.5, Math.sin(a) * 4.6); }
  k.put(face, new THREE.ConeGeometry(5, 3.6, 18), f, 0, 37.1, 0); k.put(face, new THREE.SphereGeometry(1, 10, 8).scale(1, 1.4, 1), f, 0, 39.6, 0);
}

/* ------------------------------------------------------------------ 6. Chichén Itzá */

function pyramid(k: CityKit, leafAt: THREE.Matrix4[]): void {
  const S = 1.3, ang = Math.atan2(80, 320), f = k.at(PYRAMID.x, -PYRAMID.y, ang), lime = k.paint(0xcbbd97, 0.95), dark = k.paint(0x9e9276, 0.95), temple = k.paint(0xb7a882, 0.95);
  const base = 55.3 * S, top = 19.5 * S, tiers = 9, th = (24 * S) / tiers;
  for (let i = 0; i < tiers; i++) {
    const w = base - ((base - top) * i) / (tiers - 1);
    k.put(lime, box(w, th * 0.8, w), f, 0, i * th + th * 0.4, 0);
    k.put(dark, box(w - 1.2, th * 0.2, w - 1.2), f, 0, i * th + th * 0.9, 0);
  }
  const H = tiers * th, run = (base - top) / 2, len = Math.hypot(run, H), slope = Math.atan2(H, run);
  for (let q = 0; q < 4; q++) {
    const g = f.clone().multiply(new THREE.Matrix4().makeRotationY((q * Math.PI) / 2));
    for (const [w, dy, m] of [[11, 0, lime], [1.4, 1.2, dark]] as const) for (const x of w > 2 ? [0] : [-6, 6]) {
      const geo = box(w, 1.2, len).rotateX(slope);
      k.put(m, geo, g, x, H / 2 + dy * 0.6, top / 2 + run / 2 + 0.8);
    }
    // Serpent heads at the foot of the north stair.
    if (q === 0) for (const x of [-6, 6]) k.put(dark, box(2.4, 2.2, 3.4), g, x, 1.1, base / 2 + 2);
  }
  k.put(temple, box(top * 0.82, 7, top * 0.82), f, 0, H + 3.5, 0);
  for (let q = 0; q < 4; q++) k.put(k.paint(0x3a3028, 1), box(5, 4.4, 0.3), f.clone().multiply(new THREE.Matrix4().makeRotationY((q * Math.PI) / 2)), 0, H + 2.2, top * 0.41 + 0.05, 0, false);
  k.put(dark, box(top * 0.86, 1, top * 0.86), f, 0, H + 7.3, 0);
  k.put(k.paint(0xc8b88a, 1), new THREE.CircleGeometry(95, 40).rotateX(-Math.PI / 2), f, 0, 0.04, 0, 0, false); // the plaza
  // Jungle all round the plaza.
  for (let i = 0; i < 450; i++) {
    const a = k.rng.next() * Math.PI * 2, r = 105 + k.rng.next() * 420, x = PYRAMID.x + Math.cos(a) * r, z = -(PYRAMID.y + Math.sin(a) * r);
    if (k.free(x, z, 6)) treeXZ(leafAt, x, z, 0.9 + k.rng.next() * 0.7);
  }
}

/* ------------------------------------------------------------------ 7. Machu Picchu */

function machuPicchu(k: CityKit, leafAt: THREE.Matrix4[]): void {
  const B = k.B, stone = k.paint(0x8f8a78, 0.95), turf = k.paint(0x6a9a4a, 1), thatch = k.paint(0x8a6a3a, 1), wallM = k.paint(0x9e988a, 0.95);
  // Terraces stepping up from the road on the outside of the bend.
  for (let r = 0; r < 9; r++) {
    const lat = B + 12 + r * 8, h = 2.4 * (r + 1);
    for (let s = TERRACES[0] + r * 6; s < TERRACES[1] - r * 4; s += 6) {
      const f = k.frame(s, 1, lat + 4);
      k.put(stone, box(6.6, h, 8.4), f, 0, h / 2, 0); k.put(turf, box(6.6, 0.3, 8.2), f, 0, h + 0.1, 0, 0, false);
    }
  }
  // Stone houses with thatched roofs on the top terraces.
  for (let s = TERRACES[0] + 40; s < TERRACES[1] - 40; s += 22) {
    const f = k.frame(s, 1, B + 12 + 9 * 8 + 10), y = 2.4 * 9;
    k.put(wallM, box(9, 4, 6.5), f, 0, y + 2, 0);
    k.put(thatch, new THREE.CylinderGeometry(0, 6, 4.6, 4, 1).rotateY(Math.PI / 4).scale(1.1, 1, 0.8), f, 0, y + 6.3, 0);
  }
  // The peak behind and the mountains round it.
  const green = new Hills(k, new THREE.Color(0x66665a), new THREE.Color(0x3c6a34), new THREE.Color(0x7c8a58));
  for (const [x, y, r, h] of [[1760, 680, 120, 320], [1980, 360, 240, 330], [1380, 820, 220, 240], [2150, 820, 260, 300], [1720, 1000, 200, 380]] as const) if (k.distance(x, -y) > r + B + 25) green.add(x, -y, r, h);
  for (let i = 0; i < 140; i++) { const x = 1550 + k.rng.next() * 700, y = 450 + k.rng.next() * 600; if (k.free(x, -y, 6)) treeXZ(leafAt, x, -y, 0.8 + k.rng.next() * 0.4, green.height(x, -y) - 1); }
}

/* ------------------------------------------------------------------ the lap */

export function buildWonders(track: TrackModel, footprints: Footprint[], aniso: number, palms: Palms): THREE.Group {
  const k = new CityKit(track, footprints, aniso, 7077), B = k.B, L = track.length;
  const palmAt: THREE.Matrix4[] = [], leafAt: THREE.Matrix4[] = [], seats: Seat[] = [];
  const hills = new Hills(k, new THREE.Color(0x6a6a52), new THREE.Color(0x3f6a36), new THREE.Color(0x8a8a62));

  rio(k, hills, palmAt);
  tajTerrace(k);
  tajComplex(k, TAJ.x, TAJ.y, TAJ.h);
  river(k, track);
  colosseum(k, seats);
  greatWall(k, hills, track);
  canyon(k, track);
  treasury(k);
  pyramid(k, leafAt);
  machuPicchu(k, leafAt);
  k.keepouts.push(
    { x0: TAJ.x, z0: -(TAJ.y - 290), x1: TAJ.x, z1: -(TAJ.y + 320), r: 175 },
    { x0: COLOSSEUM.x, z0: -COLOSSEUM.y, x1: COLOSSEUM.x, z1: -COLOSSEUM.y, r: COLOSSEUM.a + 10 },
  );

  // Trees along the open stretches (not on the beach, the wall, in the canyon or the tunnel).
  for (let sp = 0; sp < L; sp += 15) for (const side of [1, -1] as const) {
    const skip = sp > BEACH[0] - 40 || sp < TUNNEL[1] + 20 || (sp > WALL[0] - 30 && sp < CANYON[1] + 20) || (sp > TERRACES[0] && sp < TERRACES[1] && side > 0) || (sp > 5560 && sp < 5900 && side > 0);
    if (skip || k.rng.next() < 0.35 || k.front(sp, side, 4) !== B) continue;
    treeAt(k, leafAt, sp, side, B + 5, 0.75, 1.15);
  }
  for (let i = 0; i < 300; i++) {
    const x = -2000 + k.rng.next() * 3800, z = -(-1000 + k.rng.next() * 2600);
    if (k.free(x, z, 9) && k.distance(x, z) > B + 30 && hills.height(x, z) < 1) treeXZ(leafAt, x, z, 0.8 + k.rng.next() * 0.5);
  }

  hoardings(k, [[600, -1, 0.42], [2300, 1, 0.42], [3100, -1, 0.42], [5800, -1, 0.42], [6900, 1, 0.42]], WONDERS_ART);
  plant(k, palms, palmAt, leafAt, 0.24);
  k.group.add(buildCrowd(seats, aniso, 19));
  k.finish();
  return k.group;
}

const WONDERS_ART: Art = [['7 WONDERS', 'ONE LAP. ALL SEVEN.', '#1a2a4a', '#ffd27a'], ['RUSHFORM', 'SUNSET GRAND PRIX', '#12202b', '#d7ff3f'], ['ताज', 'UNDER THE MARBLE', '#8c1f3a', '#ffe3b0'], ['MALVADKAR', 'ENGINEERING FOR SPEED', '#14161a', '#e8e8e8'], ['OBRIGADO', 'SEE YOU AT THE BEACH', '#0f6b4a', '#ffe14a']];

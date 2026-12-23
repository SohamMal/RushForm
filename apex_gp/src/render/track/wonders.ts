import * as THREE from 'three';
import type { TrackModel } from '../../sim/track/trackModel';
import { CityKit, seaMaterial, waterSheet } from './cityKit';
import type { Footprint } from './scenery';
import { buildCrowd, type Seat } from './crowd';
import { boats, hoardings, lamp, type Art } from './mumbai';
import { swell } from './seaside';
import { tajTomb } from './taj';
import { backStreets, bazaar, charbagh, clutter, flowerWall, makrana, redGate, thatch, woven } from './agra';
import { morros, seafront } from './seafront';
import { kukulkan } from './kukulkan';
import { condor, elephants, folk, fountains, garlands, glyphs, ropeBridge, sunShafts, type Person } from './grandMoments';
import { dragon, fireworks, flock, flutter, mirrorWater } from './spectacle';
import { AUTUMN, CAMPAGNA, DAWN_LEAF, LAWN, MAPLE_LEAF, PETRA, RIO_LEAF, ROME_LEAF, SUGARLOAF, aqueduct, braziers, camels, khazneh, poppies, siq, velarium, wallUv } from './grandTour';
import { cloudSea, lanterns, lotusLamps } from './wonderMoments';
import { Spires, airU, block, crag, fbm, hillFalls, jungle, masonry, meadow, ribbon, rockArch, mist, rockMaterial, setAir, still, type Planting } from './realKit';
import { venueOf } from './themes';
import { GRANITE, LIMESTONE, MAYA_LEAF, PERU_LEAF, agaves, cenote, llamas, place, steles } from './countries';
import { Hills, archPath, battlements, box, cyl, pierced } from './indiaKit';

/**
 * The Seven Wonders Grand Prix at sunset (visual only): one fantasy lap through all seven, in order:
 *   the Rio beach front, Christ the Redeemer on his hill above the grid -> an old Agra bazaar and through the red
 *   gate, straight at the Taj Mahal, round its plinth and over the river -> an S-bend inside the Colosseum -> along the top of the
 *   Great Wall -> Petra's canyon, opening on the Treasury -> past the pyramid of Chichén Itzá -> Machu Picchu's
 *   terraces under the peak -> down the hill past the favela, back to the beach.
 * Our own models, built from the monuments' published proportions (some enlarged so they read at speed).
 * Track s of each stretch (tools/build-wonders.mjs, start line at s 0 on the beach going west):
 */
const BEACH = [7400, 600] as const; // wraps through s 0
const BAZAAR = [800, 1418] as const; // the old Agra street, from the city gate to the red gate
const CITY_GATE = 762, RED_GATE = 1440;
const TAJ_FROM = 1180; // nothing of the Taj is drawn before this: the bazaar houses hide it until the turn to the red gate
const GARDEN = [1466, 1664] as const; // straight at the Taj between the mirror pools
const FLANK = [1850, 2026] as const; // close along the plinth
const WALL = [2880, 4170] as const;
const CANYON = [4230, 4740] as const;
const TREASURY_S = 4786;
const TERRACES = [5130, 5360] as const; // up the near leg of the hairpin, on the outside
const RIVER_S = [1990, 2220] as const; // where the lap crosses the river

const RIVER = [-284, -176] as const; // track y of the south and north banks
const COLOSSEUM = { x: -950, y: 105, a: 165, b: 135, ai: 118, bi: 90 }; // centre, outer and arena half-axes (north-south a, east-west b)
const CHRIST = { x: 1060, y: -430 };
const PYRAMID_S = 6070; // the pyramid stands across the road here, on the straight after the rock arch
const PYRAMID = { x: 1244, y: 13.4 };

const TAJ_SCALE = 1.52;
const TOMB_AT = { x: -840, y: -396 }; // the Taj, dead ahead through the red gate (track x, y)
const PLINTH = 47.5 * TAJ_SCALE;
const CENOTE_AT = [5905, -50] as const; // the turquoise pool beside the road on the way to the pyramid: track s, lateral
const CENOTE_R = 30;
const FALL_AT = [5070, -62] as const; // the great waterfall inside the hairpin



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
  const g = c.getContext('2d', { willReadFrequently: true });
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

function rio(k: CityKit, bay: CityKit): void {
  const B = k.B, L = k.track.length, sea = seaMaterial(0x2c7390);
  // The sea south of the beach; the coast turns south at the west end, where the Taj's grounds begin.
  k.group.add(waterSheet(sea, [[-320, 3200], [3200, 3200], [3200, 1042], [-140, 1042], [-205, 1120], [-236, 1500]]));
  k.put(k.paint(0xe6d3a4, 1), box(3000, 0.3, 24), k.at(1300, 1036), 0, 0.12, 0, 0, false); // a narrow strip of sand: the sea comes right up to the promenade
  wavePaving(k, -150, 1300, 1021, 9);
  for (const [a, b] of [[BEACH[0], L], [0, BEACH[1]]] as const) k.group.add(swell(k, a, b, () => B + 28, 210));
  // Promenade palms and lamps, umbrellas on the sand, kiosks.
  for (let s = BEACH[0]; s < L + BEACH[1]; s += 26) { const S = s % L; if (Math.floor(s / 26) % 3 === 0) lamp(k, k.frame(S, -1, B + 1.4), 0, 0, 8); } // palms and lamps on the land side: the sea side stays open
  const pole = k.paint(0xdddddd, 0.5);
  for (let i = 0; i < 60; i++) {
    const x = -100 + k.rng.next() * 2700, z = 1028 + k.rng.next() * 8, f = k.at(x, z);
    k.put(pole, cyl(0.05, 0.05, 2.4, 4), f, 0, 1.2, 0, 0, false);
    k.put(k.paint([0xe0452f, 0xf2c230, 0x2f8fd8, 0x3fb36b, 0xf28ac0][i % 5], 0.8), new THREE.ConeGeometry(1.5, 0.7, 8), f, 0, 2.5, 0, 0, false);
  }
  // Sugarloaf out in the bay, its little brother Urca, and the cable car between them.
  sugarloaf(bay);
}

function sugarloaf(k: CityKit): void {
  const loaf = { x: 760, z: 1560, r: 120, h: 240 }, urca = { x: 520, z: 1420, r: 90, h: 105 }, shore = { x: 330, z: 1075, y: 8 };
  // Cable: shore station, up to Urca, across to the top of Sugarloaf. Lit cabins hang on it.
  const cable = k.paint(0x22222a, 0.6, 0.4), cabin = k.paint(0xf0ece2, 0.5, 0.1), lit = k.paint(0xffd27a, 0.5, 0, 1.8);
  const legs: [number, number, number, number, number, number][] = [[shore.x, shore.y, shore.z, urca.x, urca.h - 6, urca.z], [urca.x, urca.h - 6, urca.z, loaf.x - 30, loaf.h - 12, loaf.z]];
  for (const [x0, y0, z0, x1, y1, z1] of legs) {
    const n = 40, pts: THREE.Vector3[] = [];
    for (let i = 0; i <= n; i++) { const t = i / n; pts.push(new THREE.Vector3(x0 + (x1 - x0) * t, y0 + (y1 - y0) * t - Math.sin(t * Math.PI) * 12, z0 + (z1 - z0) * t)); }
    const tube = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 40, 0.35, 4);
    k.put(cable, tube, new THREE.Matrix4(), 0, 0, 0, 0, false);
    for (const t of [0.35, 0.7]) {
      const q = pts[Math.round(t * n)], f = new THREE.Matrix4().makeRotationY(Math.atan2(-(z1 - z0), x1 - x0));
      f.setPosition(q.x, q.y - 4.5, q.z);
      k.put(cabin, new THREE.BoxGeometry(7, 4.5, 4.5), f, 0, 0, 0, 0, false);
      k.put(lit, new THREE.BoxGeometry(6.4, 1.6, 4.7), f, 0, 0.6, 0, 0, false);
      k.light(f, 0, 0, 0);
    }
  }
  // Stations: a white block at the top of each dome and on the shore.
  for (const [x, y, z] of [[shore.x, 0, shore.z], [urca.x, urca.h - 14, urca.z], [loaf.x - 30, loaf.h - 20, loaf.z]] as const) {
    const f = k.at(x, z); k.put(cabin, box(14, 8, 10), f, 0, y + 4, 0); k.put(lit, box(12, 1.6, 10.4), f, 0, y + 6, 0, 0, false); k.light(f, 0, y + 9, 0);
  }
}

/* ------------------------------------------------------------------ 2. Agra */

/** The Yamuna behind the Taj, and the bridge over it to Rome. */
function river(k: CityKit, track: TrackModel): void {
  const B = k.B, cross: number[] = [], exact = k.fast; k.fast = true;
  for (let sp = RIVER_S[0], prev = track.poseAt(RIVER_S[0], 0).y; sp < RIVER_S[1]; sp += 2) { const y = track.poseAt(sp + 2, 0).y; for (const ry of RIVER) if ((prev - ry) * (y - ry) <= 0) cross.push(sp + 1); prev = y; }
  const [a, b] = cross, xs = (sp: number, lat: number) => track.poseAt(sp, lat).x, water = seaMaterial(0x6b8f96), S = -RIVER[0], N = -RIVER[1];
  // The banks of the bridge follow the road, which bends on the way over: a straight edge would put water on the tarmac.
  const edge = (lat: number): [number, number][] => { const out: [number, number][] = [[xs(a, lat), S]]; for (let sp = a + 4; sp < b - 2; sp += 4) { const p = track.poseAt(sp, lat); if (-p.y < S && -p.y > N) out.push([p.x, -p.y]); } out.push([xs(b, lat), N]); return out; };
  k.group.add(waterSheet(water, [[-2600, S], ...edge(B + 1), [-2600, N]]), waterSheet(water, [...edge(-B - 1), [600, N], [600, S]]));
  const concrete = k.paint(0xcfc4b0, 0.9), sand = k.paint(0xc9b48e, 0.95), stone = masonry(691, [214, 150, 112], 14);
  for (let sp = a + 10; sp < b; sp += 40) { const p = track.poseAt(sp, 0); k.put(concrete, box(6, 2, 2 * B + 4), k.at(p.x, -p.y, p.heading), 0, -1.2, 0); } // slab tops stay under the road
  for (let sp = a - 6; sp < b + 20; sp += 28) for (const side of [1, -1] as const) lamp(k, k.frame(sp, side, B + 1.2), 0, 0, 9);
  for (let x = -2600; x < 600; x += 8) for (let z = N - 34; z < N; z += 4) if (k.distance(x + 4, z + 2) > B + 6) k.put(sand, box(8, 0.3, 4), k.at(x + 4, z + 2), 0, 0.1, 0, 0, false); // the bank stops at the road
  for (let x = -1600; x < 500; x += 7) if (k.distance(x, S + 2) > B + 5) k.put(stone, box(7, 1.6, 3), k.at(x, S + 1.5), 0, 0, 0, 0, false);
  lotusLamps(k, -1150, -640, N + 8, S - 8, 260, (x, z) => k.distance(x, z) > B + 6);
  boats(k, -640, (N + S) / 2, 260, 60, 10, 0); boats(k, -1400, (N + S) / 2, 260, 60, 8, 0); k.fast = exact;
}

/* ------------------------------------------------------------------ 3. The Colosseum */

function colosseum(k: CityKit, seats: Seat[]): void {
  const C = COLOSSEUM, B = k.B, travertine = masonry(641, [244, 222, 178], 9, 0.03, 0.12), dark = k.paint(0x5a4630, 0.95), shadow = k.paint(0x2c1f14, 1), seat = masonry(643, [230, 206, 162], 8, 0, 0.12), podium = masonry(647, [248, 236, 210], 5, 0, 0.1);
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
      k.put(travertine, block(w + 0.3, H - 24, 4), f, 0, 24 + (H - 24) / 2, 0);
      continue;
    }
    k.put(travertine, wallUv(pierced(w + 0.3, Math.min(H, 36), 4, holes)), f, 0, 0, 0);
    if (!ruin) { k.put(travertine, block(w + 0.3, 12, 4), f, 0, 42, 0); k.put(dark, block(w * 0.3, 2.2, 0.3), f, 0, 42, -2.1, 0, false); }
    for (const y of [11.6, 23.6, 35.6]) if (y < H) k.put(travertine, block(w + 0.4, 0.9, 5), f, 0, y, 0, 0, false);
    k.put(travertine, block(1, Math.min(H, 36), 0.9), f, -w / 2, Math.min(H, 36) / 2, -2.2, 0, false);
    // Seating: eight tiers rising from the arena wall to the outer ring.
    for (let r = 0; r < 8; r++) {
      const u0 = r / 8, u1 = (r + 1) / 8, [p0x, p0z] = pt(tm, (u0 + u1) / 2), [q0x, q0z] = pt(t0, u0), [q1x, q1z] = pt(t1, u0);
      const ww = Math.hypot(q1x - q0x, q1z - q0z) + 0.4, dd = Math.hypot(...[pt(tm, u1)[0] - pt(tm, u0)[0], pt(tm, u1)[1] - pt(tm, u0)[1]] as [number, number]) + 0.3, y = 4.5 + r * 4.1;
      k.put(seat, block(ww, y, dd), k.at(p0x, p0z, Math.atan2(-(q1z - q0z), q1x - q0x)), 0, y / 2, 0, 0, r === 7);
    }
    for (let r = 0; r < 8; r++) for (let q = 0; q < 6; q++) { const [px, pz] = pt(t0 + (t1 - t0) * (q + 0.5) / 6, (r + 0.32) / 8); if (k.rng.next() < 0.86) seats.push({ x: px, z: pz, y: 4.5 + r * 4.1, facing: Math.atan2(C.x - px, -C.y - pz), light: 0.95 }); }
    k.put(shadow, block(w + 0.3, Math.min(H, 36), 0.2), f, 0, Math.min(H, 36) / 2, 1.0, 0, false); // the dark of the arcades
    k.put(podium, block(Math.hypot(...[pt(t1, 0)[0] - pt(t0, 0)[0], pt(t1, 0)[1] - pt(t0, 0)[1]] as [number, number]) + 0.3, 4.5, 1.2), k.at(...pt(tm, 0), Math.atan2(-(pt(t1, 0)[1] - pt(t0, 0)[1]), pt(t1, 0)[0] - pt(t0, 0)[0])), 0, 2.25, 0);
  }
  // The arena floor, sand.
  k.put(k.paint(0xd9b878, 1), new THREE.CircleGeometry(1, 56).scale(C.bi, C.ai, 1).rotateX(-Math.PI / 2), k.at(C.x, -C.y), 0, -0.12, 0, 0, false); // under the road: the lap now runs through the arena
  // Ruins round it: the arch of triumph and broken columns of the forum.
  const arch = k.at(C.x + 260, -(C.y - 60), Math.PI / 2);
  k.put(travertine, wallUv(pierced(26, 21, 8, [archPath(0, 7, 12, 0.3), archPath(-8.5, 3, 6, 0.3), archPath(8.5, 3, 6, 0.3)])), arch, 0, 0, 0);
  k.put(travertine, block(27, 4, 8.5), arch, 0, 23, 0);
  for (let i = 0; i < 14; i++) { const x = C.x - 330 + (i % 7) * 18, z = -(C.y + 40 + Math.floor(i / 7) * 60), h = 6 + ((i * 7) % 9); if (k.free(x, z, 4)) k.put(podium, cyl(1.1, 1.2, h, 10), k.at(x, z), 0, h / 2, 0); }
  k.group.add(velarium({ x: C.x, y: C.y, a: C.a - 4, b: C.b - 4 }, 51));
  const mast = k.paint(0x6a4a2c, 0.9); for (let i = 0; i < 80; i++) { const [x, z] = pt(i / 80 * 6.28318, 1.02); k.put(mast, cyl(0.22, 0.3, 12, 6), k.at(x, z), 0, 49, 0, 0, false); }
}

/* ------------------------------------------------------------------ 4. The Great Wall */

function greatWall(k: CityKit, hills: Hills, track: TrackModel): void {
  const B = k.B, stone = masonry(653, [198, 188, 164], 13, 0.05, 0.4), stoneD = masonry(659, [172, 162, 142], 13, 0.05, 0.4), roof = k.paint(0x3c4a44, 0.9);
  // The road is the walkway: crenellated parapets on both sides.
  for (let s = WALL[0]; s < WALL[1]; s += 6) for (const side of [1, -1] as const) {
    const f = k.frame(s, side, B + 1.2);
    for (const x of [-1.5, 1.5]) k.put(stoneD, block(1.7, 1.15, 0.8, 0.05), f, x, 1.8, -0.75, 0, false);
    k.put(stone, block(6.6, 4, 6), f, 0, -1.6, -3.4, 0, false); // the wall body beneath, showing from above
  }
  const flags = masonry(691, [168, 160, 144], 7, 0, 0.5); flags.polygonOffset = true; flags.polygonOffsetFactor = -2; flags.polygonOffsetUnits = -4;
  for (const side of [1, -1] as const) k.group.add(ribbon(k, stone, WALL[0], WALL[1], side, [[B - 0.08, -0.2], [B - 0.04, 1.25], [B + 0.9, 1.25], [B + 0.95, -4]], 0.05, 3), ribbon(k, flags, WALL[0], WALL[1], side, [[k.track.def.width / 2 + 0.35, 0.03], [B, 0.035]]));
  // Watchtowers astride the road: the cars go through the arch.
  const towers: [number, number][] = [];
  for (const s of [WALL[0] + 120, WALL[0] + 450, WALL[0] + 800, WALL[0] + 1150]) {
    const p = track.poseAt(s, 0), f = k.at(p.x, -p.y, p.heading + Math.PI / 2);
    k.put(stone, wallUv(pierced(2 * B + 18, 17.4, 13, [archPath(0, 2 * B + 1, 12, 0.15)])), f, 0, -0.4, 0); // sunk: no stone sill across the road
    for (const z of [-6.6, 6.6]) for (const x of [-14, 0, 14]) if (x !== 0) k.put(stoneD, block(2.4, 3.6, 0.3), f, x, 13.4, z, 0, false);
    battlements(k, stoneD, f, -(B + 9), B + 9, 17, 6, 1, 2.4, 1.3); battlements(k, stoneD, f, -(B + 9), B + 9, 17, -6, 1, 2.4, 1.3);
    k.put(roof, new THREE.ConeGeometry(9, 4, 4).rotateY(Math.PI / 4).scale(1.4, 1, 0.7), f, 0, 19, 0);
    towers.push([p.x, -p.y]);
  }
  // Mountains on both sides, and the wall carrying on across their ridges.
  const ridge: [number, number, number, number][] = [[-1350, -800, 330, 210], [-650, -930, 300, 190], [80, -900, 280, 170], [-1700, -500, 300, 170], [-300, -1270, 380, 260], [420, -1230, 300, 200],
    [-250, -180, 160, 80], [150, -130, 150, 70], [-1450, -300, 220, 110]];
  for (const [x, z, r, h] of ridge) if (k.distance(x, z) > r + B + 25) hills.add(x, z, r, h);
  hills.wall([[-905, -470], [-1120, -560], [-1350, -760], [-1500, -900], [-1720, -1030]], stone, 9, 6, 90);
  hills.wall([[towers[1][0], towers[1][1] - B - 9], [towers[1][0] + 40, -760], [-650, -930], [-560, -1150], [-300, -1270], [-120, -1450]], stone, 9, 6, 90);
  hills.wall([[towers[2][0], towers[2][1] + B + 9], [towers[2][0] - 30, -300], [-250, -180], [-60, -120], [150, -130], [300, -60]], stone, 8, 5, 90);
  hills.wall([[towers[3][0], towers[3][1] - B - 9], [towers[3][0] + 30, -800], [420, -1230], [560, -1450]], stone, 9, 6, 90);
}

/* ------------------------------------------------------------------ 5. Petra */

/** Sheer banded sandstone either side of the road through the canyon, with a plateau on top. */

/** The Treasury carved into a cliff at the canyon's mouth: two storeys of columns, a pediment and the round tholos. */

/* ------------------------------------------------------------------ 6. Chichén Itzá */

/** The stretch built with lifelike rock, plants and masonry: up to the pyramid, round the hairpin, down to the great fall. */
const PERU = [4860, 5690] as const, MEXICO = [5712, 6440] as const; // the rock arch at s 5700 is the border
const REAL = [PERU[0], MEXICO[1]] as const; // stretches with lifelike surfaces

/** El Castillo of Chichén Itzá: nine leaning tiers with sunk panels, four stairs of real steps, weathered limestone. */
function pyramid(k: CityKit): void {
  const S = 2.6, at = k.track.poseAt(PYRAMID_S, 0), f = k.at(at.x, -at.y, at.heading + Math.PI / 2), lime = masonry(411, [252, 242, 218], 15, 0, 0.35), worn = masonry(97, [240, 228, 200], 18, 0, 0.45), dark = k.paint(0x1d1814, 1), r = k.rng;
  const base = 55.3 * S, top = 19.5 * S, tiers = 9, th = (24 * S) / tiers, H = tiers * th, run = (base - top) / 2, W = 11, P = k.B + 4, roof = 3 * th; // P: half the passage's width
  for (let i = 0; i < tiers; i++) {
    const w = base - ((base - top) * i) / (tiers - 1), y = i * th, open = i < 3;
    // The lowest three tiers are parted by the passage the road runs through.
    const slab = (m: THREE.Material, W0: number, h: number, D: number, taper: number, Y: number) => { if (!open) k.put(m, block(W0, h, D, taper), f, 0, Y, 0); else for (const e of [-1, 1]) k.put(m, block(W0 / 2 - P, h, D, 0), f, e * (P + (W0 / 2 - P) / 2), Y, 0); };
    slab(worn, w - 1.4, th, w - 1.4, 0.35, y + th / 2); slab(lime, w, th * 0.22, w, 0.12, y + th * 0.11); slab(lime, w - 0.7, th * 0.16, w - 0.7, 0, y + th * 0.92);
    // Raised panels between the stair and the corners, a few of them fallen away.
    for (let q = 0; q < 4; q++) { const g = f.clone().multiply(new THREE.Matrix4().makeRotationY((q * Math.PI) / 2)); for (const s of [-1, 1]) { const from = (q % 2 === 0 && open ? P : W) + 3, to = w / 2 - 1, n = Math.max(1, Math.round((to - from) / 6)), pw = (to - from) / n; for (let c = 0; c < n; c++) if (r.next() > 0.07) k.put(lime, block(pw * 0.72, th * 0.52, 0.7), g, s * (from + (c + 0.5) * pw), y + th * 0.53, w / 2 - 0.75, 0, false); } }
  }
  // The passage: painted glyph walls, then a corbelled vault stepping in to a narrow slot, and a great carved frame at each mouth.
  { const paint = glyphs(), len = base + 1; paint.color.setRGB(0.62, 0.55, 0.47); paint.emissive.set(0xff8a3c); paint.emissiveMap = paint.map; paint.emissiveIntensity = 0.22;
    for (const e of [-1, 1]) { const w = new THREE.PlaneGeometry(len, 8), u = w.getAttribute('uv'); for (let i = 0; i < u.count; i++) u.setXY(i, u.getX(i) * len / 8, u.getY(i)); k.put(paint, w, f, e * (P - 0.05), 4.6, 0, -e * Math.PI / 2, false); k.put(worn, block(1.2, 0.8, len), f, e * (P - 0.5), 0.2, 0); }
    const n = 9; for (let i = 0; i < n; i++) { const x = P - (i / (n - 1)) ** 1.25 * (P - 3.2), y0 = 8.6 + i * (roof - 8.6) / n, h = (roof - 8.6) / n; for (const e of [-1, 1]) k.put(i % 2 ? worn : lime, block(P - x + 2, h + 0.05, len - i * 1.2), f, e * (x + (P - x + 2) / 2 - 0.6), y0 + h / 2, 0); }
    for (const z of [-1, 1]) { for (const e of [-1, 1]) { k.put(lime, block(4.4, roof + 1, 4, 0.3), f, e * (P + 1.7), roof / 2, z * (base / 2 + 0.8)); for (let y = 2; y < roof - 1; y += 4.4) k.put(paint, new THREE.PlaneGeometry(3.6, 4), f, e * (P + 1.7), y + 2, z * (base / 2 + 2.86), z < 0 ? Math.PI : 0, false); }
      k.put(lime, block(2 * P + 9, 3.4, 5, 0.3), f, 0, roof + 1.2, z * (base / 2 - 3)); k.put(paint, new THREE.PlaneGeometry(2 * P + 7, 2.6), f, 0, roof + 1.2, z * (base / 2 - 0.42), z < 0 ? Math.PI : 0, false); } }
  for (let q = 0; q < 4; q++) {
    const g = f.clone().multiply(new THREE.Matrix4().makeRotationY((q * Math.PI) / 2)), n = 60, len = Math.hypot(run + 4, H), a = Math.atan2(H, run + 4);
    for (let i = 0; i < n; i++) { const t = i / n; if (q % 2 === 0 && i * H / n < roof + 3) continue; k.put(i % 2 ? lime : worn, block(W * 2 - 2 + (r.next() - 0.5) * 0.1, H / n, 3), g, 0, (i + 0.5) * H / n, base / 2 + 3 - t * (run + 4) - 1.5 + (r.next() - 0.5) * 0.12, 0, false); }
    for (const s of [-1, 1]) { if (q % 2 === 0) { const c = (roof + 3) / H, l = len * (1 - c); k.put(lime, block(1.8, 3.4, l).rotateX(a), g, s * W, H * (1 + c) / 2 - 0.5, top / 2 + (run + 4) * (1 - c) / 2 + 0.7); continue; } k.put(lime, block(1.8, 3.4, len).rotateX(a), g, s * W, H / 2 - 0.5, top / 2 + run / 2 + 0.7); k.put(worn, block(2.4, 2.6, 5, 0.3), g, s * W, 1.3, base / 2 + 4.6); k.put(lime, block(2.6, 1.3, 3.2, 0.5), g, s * W, 2.4, base / 2 + 7); }
    k.put(dark, box(5, 5, 0.6), g, 0, H + 2.7, top * 0.41 + 0.02, 0, false); for (const x of [-1.4, 1.4]) k.put(worn, block(1, 5, 1), g, x, H + 2.6, top * 0.41 + 0.3);
  }
  k.put(worn, block(top * 0.82, 7.4, top * 0.82, 0.3), f, 0, H + 3.7, 0); for (const [y, w] of [[5.4, 0.86], [7.6, 0.88]] as const) k.put(lime, block(top * w, 0.8, top * w), f, 0, H + y, 0);
  // Fallen blocks round the foot.
  for (let i = 0; i < 90; i++) { const q = Math.floor(r.next() * 4), g = f.clone().multiply(new THREE.Matrix4().makeRotationY((q * Math.PI) / 2)), w = 0.8 + r.next() * 1.5; const x = (r.next() - 0.5) * base; if (Math.abs(x) < (q % 2 === 0 ? P : W) + 4) continue; k.put(i % 2 ? lime : worn, block(w * 1.4, w, w).rotateZ((r.next() - 0.5) * 0.5), g, x, w * 0.35, base / 2 + 1 + r.next() ** 2 * 9, r.next() * 3); }
}

const CITY = [[5116, 5352], [5476, 5650]] as const; // Machu Picchu's streets, up one leg of the hairpin and down the other
/** The stone city: steep-gabled houses close on both sides, thatched or open to the sky, and a gate of fitted granite. */
function stoneCity(k: CityKit, people: Person[]): void {
  const r = k.rng, fine = masonry(59, [214, 206, 190], 12), rough = masonry(733, [188, 180, 166], 14, 1), straw = thatch(), beam = k.paint(0x6a4a2c, 1), dark = k.paint(0x1c1712, 1);
  const cloth = woven();
  const hole = (x: number, y: number, w: number, h: number) => { const o = new THREE.Path(); o.moveTo(x - w / 2, y); o.lineTo(x + w / 2, y); o.lineTo(x + w * 0.38, y + h); o.lineTo(x - w * 0.38, y + h); o.closePath(); return o; };
  for (const [a, b] of CITY) for (const side of [1, -1] as const) for (let s = a; s < b;) {
    const L = 8.5 + r.next() * 5, D = 6.6, H = 4.2 + r.next() * 1.4, two = r.next() < 0.3, h = two ? H + 3 : H, a0 = track0(k, s, side), f = k.frame(s + (L * a0) / 2, side, k.B + 3.2), roof = r.next() < 0.66, m = r.next() < 0.7 ? fine : rough;
    const holes = [hole((r.next() - 0.5) * (L - 4), 0.05, 1.5, 2.5)]; const d = holes[0].getPoint(0).x + 0.75; for (let y = 1.5; y < h - 1.6; y += 2.9) for (let x = -L / 2 + 1.5; x < L / 2 - 1; x += 2.3) if (y > 3.4 || Math.abs(x - d) > 1.7) holes.push(hole(x, y, 0.95, 1.25));
    k.put(m, wallUv(pierced(L, h, 0.8, holes)), f, 0, 0, -0.4); k.put(dark, new THREE.PlaneGeometry(L - 1, h - 0.6), f, 0, h / 2, -1.7, 0, false); k.put(m, block(L, h * (roof ? 1 : 0.75), 0.8), f, 0, h * (roof ? 0.5 : 0.375), -D + 0.4);
    const peak = D * 0.72, tri = new THREE.Shape([new THREE.Vector2(-D / 2, 0), new THREE.Vector2(D / 2, 0), new THREE.Vector2(D / 2, h), new THREE.Vector2(0, h + peak), new THREE.Vector2(-D / 2, h)]); tri.holes.push(hole(0, h * 0.9, 0.9, 1.2));
    for (const e of [-1, 1]) { k.put(m, wallUv(new THREE.ExtrudeGeometry(tri, { depth: 0.8, bevelEnabled: false }).translate(0, 0, -0.4)), f, e * (L / 2 - 0.4), 0, -D / 2, Math.PI / 2); for (let i = 0; i < 3; i++) k.put(rough, cyl(0.12, 0.12, 0.7, 6).rotateZ(Math.PI / 2), f, e * (L / 2 + 0.2), h + 0.4 + i * 1.1, -D / 2 + 1.6 - i * 0.7, 0, false); }
    if (roof) { const sl = Math.hypot(D / 2 + 0.9, peak + 0.9), an = Math.atan2(peak, D / 2); for (const e of [-1, 1]) { k.put(straw, block(L + 1.3, 0.55, sl).rotateX(e * an), f, 0, h + peak / 2 + 0.15, -D / 2 + e * (D / 4 + 0.25)); for (let i = 0; i < 3; i++) k.put(beam, block(L + 1.4, 0.1, 0.12).rotateX(e * an), f, 0, h + peak * (0.25 + i * 0.25) + 0.42, -D / 2 + e * D / 2 * (0.75 - i * 0.25), 0, false); } k.put(straw, block(L + 1.5, 0.6, 1), f, 0, h + peak + 0.35, -D / 2); }
    if (r.next() < 0.45) k.put(cloth, new THREE.PlaneGeometry(1.5, 2.6), f, (r.next() - 0.5) * (L - 3), h * 0.55, 0.08, 0, false);
    for (let i = 0; i < 3; i++) if (r.next() < 0.6) { const w = new THREE.Vector3((r.next() - 0.5) * L, 0.03, 0.7 + r.next() * 1.5).applyMatrix4(f), p = k.track.poseAt(s, 0); people.push({ x: w.x, y: 0.03, z: w.z, turn: p.heading - side * Math.PI / 2 + (r.next() - 0.5) * 1.6 }); }
    s += (L + (r.next() < 0.2 ? 3.5 : 0.5)) * a0;
  }
  // The gates: leaning jambs of huge fitted stones under one great lintel.
  for (const s of [5106, 5466]) { const p = k.track.poseAt(s, 0), f = k.at(p.x, -p.y, p.heading + Math.PI / 2), A = k.B + 0.8; for (const e of [-1, 1]) { k.put(fine, block(9, 15, 6, 1.4), f, e * (A + 4.4), 7.2, 0); k.put(rough, block(20, 8, 3, 0.4), f, e * (A + 18), 4, 0); } k.put(fine, block(2 * A + 14, 3, 5.4, 0.25), f, 0, 16.0, 0); k.put(fine, block(2 * A + 8, 1.6, 4.4, 0.25), f, 0, 18.2, 0); }
}
/** Track metres per metre of house front beside the road at s. */
const track0 = (k: CityKit, s: number, side: 1 | -1): number => { const a = k.track.poseAt(s - 2, side * (k.B + 3.2)), b = k.track.poseAt(s + 2, side * (k.B + 3.2)); return 4 / Math.max(1.6, Math.hypot(a.x - b.x, a.y - b.y)); };

/** Machu Picchu: curved terraces of dry stone above the bend, roofless gables on top, spires and falls behind. */
/** Ground of a country: turf over the parkland lawn, right up to the road edge, wherever the nearest road is inside [s0, s1]. */
function countryGround(k: CityKit, s0: number, s1: number, box4: [number, number, number, number], look: typeof GRANITE): THREE.Group {
  const g = new THREE.Group(), mat = rockMaterial(false, 1, look), half = k.track.def.width / 2, [x0, z0, x1, z1] = box4, C = 9;
  mat.polygonOffset = true; mat.polygonOffsetFactor = -1; mat.polygonOffsetUnits = -2;
  for (const side of [1, -1] as const) g.add(ribbon(k, mat, s0, s1, side, [[half + 0.35, 0.012], [k.B, 0.016], [k.B + 11, 0.02]]));
  const pos: number[] = [], nor: number[] = [];
  for (let x = x0; x < x1; x += C) for (let z = z0; z < z1; z += C) { const [far, s] = k.nearest(x + C / 2, z + C / 2); if (s < s0 || s > s1 || far < k.B + 8) continue; for (const [a, b] of [[0, 0], [0, C], [C, 0], [C, 0], [0, C], [C, C]]) { pos.push(x + a, 0.02, z + b); nor.push(0, 1, 0); } }
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  const m = new THREE.Mesh(geo, mat); m.receiveShadow = true; g.add(m); g.name = 'country ground'; return g;
}

function machuPicchu(k: CityKit, tufts: THREE.Vector4[], bushes: THREE.Vector4[], trees: Planting[]): Spires {
  const B = k.B, r = k.rng, wall = masonry(733, [158, 162, 164], 14, 1), fine = masonry(59, [182, 186, 188], 12), turf = rockMaterial(false, 1, GRANITE), straw = k.paint(0x8f7442, 1), N = 9, D = 8, R = 2.4;
  for (let q = 0; q < N; q++) {
    const lat = B + 12 + q * D, y = R * q, s0 = TERRACES[0] - 30 + q * 7, s1 = TERRACES[1] + 6 - q * 5;
    k.group.add(ribbon(k, wall, s0, s1, 1, [[lat, y - 0.4], [lat + 0.35, y + R + 0.25], [lat + 0.95, y + R + 0.25]], 0.35), ribbon(k, turf, s0, s1, 1, [[lat + 0.9, y + R], [lat + D + 0.4, y + R + 0.1]]));
    for (const s of [s0, s1]) { const f = k.frame(s, 1, lat + (N - q) * D / 2); k.put(wall, block(1.2, R + 0.3, (N - q) * D), f, 0, y + R / 2, 0); }
    for (let i = 0; i < 230; i++) { const s = s0 + 2 + r.next() * (s1 - s0 - 4), l = lat + 1.4 + r.next() * (D - 1.8), p = k.track.poseAt(s, l); tufts.push(new THREE.Vector4(p.x, y + R, -p.y, 0.45 + r.next() * 0.8)); }
    for (let i = 0; i < 5; i++) { const p = k.track.poseAt(s0 + 4 + r.next() * (s1 - s0 - 8), lat + 2 + r.next() * 4), w = 1 + r.next() * 1.4; bushes.push(new THREE.Vector4(p.x, y + R + w * 0.3, -p.y, w)); }
  }
  // Houses along the upper terraces: steep gables, most without a roof, trapezoid windows.
  const top = R * N, gable = (w: number, h: number, peak: number) => { const s = new THREE.Shape(); s.moveTo(-w / 2, 0); s.lineTo(w / 2, 0); s.lineTo(w / 2 - 0.2, h); s.lineTo(0, h + peak); s.lineTo(-w / 2 + 0.2, h); s.closePath(); for (const x of [-w / 5, w / 5]) { const o = new THREE.Path(); o.moveTo(x - 0.45, h * 0.45); o.lineTo(x + 0.45, h * 0.45); o.lineTo(x + 0.33, h * 0.8); o.lineTo(x - 0.33, h * 0.8); o.closePath(); s.holes.push(o); } const g = new THREE.ExtrudeGeometry(s, { depth: 0.8, bevelEnabled: false }).translate(0, 0, -0.4), a = g.getAttribute('uv'); for (let i = 0; i < a.count; i++) a.setXY(i, a.getX(i) / 8, a.getY(i) / 8); return g; };
  for (const [q, off] of [[5, 0], [7, 9], [8.4, 3]] as const) for (let s = TERRACES[0] + 30 + off; s < TERRACES[1] - 45; s += 17 + r.next() * 9) {
    const y = R * Math.min(N, q + 1), f = k.frame(s, 1, B + 12 + q * D + 4.6), w = 6, l = 9 + r.next() * 4, roof = r.next() < 0.28; if (q < 6 && r.next() < 0.4) continue;
    for (const e of [-1, 1]) { k.put(fine, gable(w, 3.4, 3.2), f, e * l / 2, y - 0.2, 0, Math.PI / 2); k.put(fine, block(l, 3.3 * (roof ? 1 : 0.65 + r.next() * 0.35), 0.8), f, 0, y + 1.4, e * (w / 2 - 0.4)); }
    if (roof) for (const e of [-1, 1]) k.put(straw, box(l + 1.4, 0.45, 5).rotateX(e * 0.86), f, 0, y + 5.0, e * 1.75);
  }
  k.group.add(ribbon(k, turf, TERRACES[0] + 26, TERRACES[1] - 36, 1, [[B + 12 + N * D, top], [B + 12 + N * D + 14, top + 0.2]]));
  // The spires. Nothing rises under the terraces, the pyramid's lawn or the great cliff.
  const list = [[1200, 960, 235, 330], [1600, 830, 300, 300], [850, 1040, 270, 235], [1500, 1200, 300, 330], [1130, 1330, 280, 380], [640, 1330, 260, 330], [1800, 1290, 280, 360], [1980, 960, 230, 270], [1168, 462, 112, 185], [1212, 428, 92, 128], [1120, 498, 88, 112], [1190, 500, 80, 150]].map(([x, y, rr, h]) => ({ x, z: -y, r: rr, h }));
  const foot = k.track.poseAt(FALL_AT[0], FALL_AT[1] + 22), mid = k.track.poseAt((TERRACES[0] + TERRACES[1]) / 2, B + 50), sp = new Spires(k, list, (x, z) => THREE.MathUtils.smoothstep(Math.hypot(x - mid.x, z + mid.y), 118, 210) * THREE.MathUtils.smoothstep(Math.hypot(x - foot.x, z + foot.y), 62, 128)); sp.look = GRANITE;
  k.group.add(sp.build(330, -1800, 2280, -300));
  const apex = k.track.poseAt(5406, 0); k.group.add(hillFalls(sp, apex.x, -apex.y));
  // Forest over the shoulders of the mountains.
  for (let i = 0; i < 40000 && bushes.length < 3300; i++) { const x = 400 + r.next() * 1800, z = -620 - r.next() * 900, h = sp.height(x, z); if (h < 3 || h > 250 || fbm(x / 60, z / 60, 2) < 0.42 || k.distance(x, z) < B + 14) continue; if (Math.abs(sp.height(x + 5, z) - h) + Math.abs(sp.height(x, z + 5) - h) > 10) continue; const w = 2.4 + r.next() * 4.4; bushes.push(new THREE.Vector4(x, h + w * 0.2, z, w)); }
  // Cloud forest along the road, thinner than a jungle; open where the terraces and the great fall are seen.
  for (let s = PERU[0]; s < PERU[1]; s += 4) for (const side of [1, -1] as const) {
    if (side > 0 && s > TERRACES[0] - 50 && s < TERRACES[1] + 14) continue; if (side < 0 && s > 4950 && s < 5130) continue; if (Math.abs(s - 5700) < 26) continue;
    if (fbm(s / 45, side * 3, 2) < 0.46) continue; const lat = B + 6 + r.next() ** 1.3 * 46, p = k.track.poseAt(s, side * lat); if (k.free(p.x, -p.y, 3)) trees.push({ x: p.x, z: -p.y, young: r.next() < 0.6 });
  }
  return sp;
}

/* ------------------------------------------------------------------ the lap */

export function buildWonders(track: TrackModel, footprints: Footprint[], aniso: number): THREE.Group {
  const k = new CityKit(track, footprints, aniso, 7077), B = k.B, L = track.length;
  const seats: Seat[] = [], half = track.def.width / 2;
  { const sky = venueOf('wonders').sky; setAir(sky.sun, sky.haze, sky.fogNear, sky.fogFar); k.hillMaterial = rockMaterial(true); }
  // Each country is its own kit, so it can be drawn only from its own stretch.
  const peru = new CityKit(track, footprints, aniso, 7411), maya = new CityKit(track, footprints, aniso, 7413), corcovado = new CityKit(track, footprints, aniso, 7417);

  const bay = new CityKit(track, footprints, aniso, 7419);
  rio(k, bay);
  corcovado.hillMaterial = k.hillMaterial;
  { const h = new Hills(corcovado, new THREE.Color(0x6a6a52), new THREE.Color(0x3f6a36), new THREE.Color(0x8a8a62)); h.add(CHRIST.x, -CHRIST.y, 270, 230); redeemer(corcovado, CHRIST.x, -CHRIST.y, h.height(CHRIST.x, -CHRIST.y) - 2); }
  const kit = (seed: number) => new CityKit(track, footprints, aniso, seed), agra = kit(7431), taj = kit(7467), roma = kit(7433), china = kit(7439), jordan = kit(7441), forest = kit(7451);
  river(agra, track);
  colosseum(roma, seats);
  china.hillMaterial = rockMaterial(true);
  const hills = new Hills(china, new THREE.Color(0x77736a), new THREE.Color(0x8a5a24), new THREE.Color(0xa07a3a)); greatWall(china, hills, track);
  cloudSea(china, WALL[0] - 40, WALL[1] + 40, 650, (x, z) => Math.hypot(x - COLOSSEUM.x, z + COLOSSEUM.y) < COLOSSEUM.a + 60);
  const cen = track.poseAt(CENOTE_AT[0], CENOTE_AT[1]), fallAt = track.poseAt(FALL_AT[0], FALL_AT[1]), fallRoad = track.poseAt(FALL_AT[0], 0);
  k.keepouts.push(
    { x0: PYRAMID.x, z0: -PYRAMID.y, x1: PYRAMID.x, z1: -PYRAMID.y, r: 104 },
    { x0: cen.x, z0: -cen.y, x1: cen.x, z1: -cen.y, r: CENOTE_R + 16 },
    { x0: fallRoad.x, z0: -fallRoad.y, x1: fallAt.x, z1: -fallAt.y, r: 46 },
    ((a, b) => ({ x0: a.x, z0: -a.y, x1: b.x, z1: -b.y, r: 70 }))(track.poseAt(TERRACES[0], 60), track.poseAt(TERRACES[1], 60)), // the terraces
    { x0: COLOSSEUM.x, z0: -COLOSSEUM.y, x1: COLOSSEUM.x, z1: -COLOSSEUM.y, r: COLOSSEUM.a + 10 },
  );
  k.keepouts.push({ x0: TOMB_AT.x, z0: -TOMB_AT.y, x1: TOMB_AT.x, z1: -TOMB_AT.y, r: 108 });
  // The stone city's houses on both legs of the hairpin.
  for (const [a, b] of CITY) for (const side of [1, -1] as const) for (let s = a; s < b; s += 20) { const p = track.poseAt(s, side * (B + 8)); k.keepouts.push({ x0: p.x, z0: -p.y, x1: p.x, z1: -p.y, r: 11 }); }
  for (const c of [k, corcovado, bay, peru, maya, agra, taj, roma, china, jordan, forest]) c.fast = true;
  for (const c of [peru, maya, agra, taj, roma, china, jordan, forest]) c.keepouts.push(...k.keepouts);

  // The border: a rock arch with water pouring off it, seen from both sides.
  { const tops: THREE.Vector4[] = []; k.group.add(rockArch(k, 5700, tops, GRANITE)); k.group.add(place(still(jungle(k, [], tops, () => 0, PERU_LEAF)), 5300, 6300)); }

  // Peru: a cold white morning, granite, cloud and terraces.
  {
    const c = peru, r = c.rng, tufts: THREE.Vector4[] = [], bushes: THREE.Vector4[] = [], trees: Planting[] = [];
    c.group.add(crag(c, FALL_AT[0], FALL_AT[1], 74, bushes, GRANITE));
    { const p = track.poseAt(FALL_AT[0], FALL_AT[1] + 5), water = seaMaterial(0x3a5a60); water.roughness = 0.12; const pool = new THREE.Mesh(new THREE.CircleGeometry(24, 40).rotateX(-Math.PI / 2), water); pool.position.set(p.x, 0.12, -p.y); c.group.add(pool); }
    const sp = machuPicchu(c, tufts, bushes, trees), herd: Parameters<typeof llamas>[0] = [];
    for (const [s, side, lat] of [[5012, 1, 21], [5020, 1, 24], [5031, 1, 20.5], [5096, 1, 22], [5104, 1, 25], [5178, -1, 21], [5186, -1, 24.5], [5195, -1, 20], [5290, 1, 20.5], [5301, 1, 23], [5345, -1, 21], [5352, -1, 24], [5440, 1, 21], [5449, 1, 25], [5455, 1, 20.5], [5560, -1, 21], [5571, -1, 24]] as const) { const town = CITY.some(([a, b]) => s > a - 16 && s < b + 4), p = track.poseAt(s, side * (town ? B + 1.6 : lat)); herd.push({ x: p.x, y: sp.height(p.x, -p.y), z: -p.y, turn: town ? p.heading + (r.next() - 0.5) * 0.6 : r.next() * 6.28, size: 1.05 + r.next() * 0.25, coat: [0xf2ece0, 0xe6dccb, 0xa98a68, 0xf6f3ec, 0x7a5a42][Math.floor(r.next() * 5)], graze: r.next() < 0.5 }); }
    for (const [q, s] of [[1, 5190], [2, 5214], [2, 5222], [4, 5256], [3, 5300], [5, 5240]] as const) { const p = track.poseAt(s, B + 12 + q * 8 + 3.4); herd.push({ x: p.x, y: 2.4 * (q + 1) + 0.05, z: -p.y, turn: r.next() * 6.28, size: 1.15, coat: q % 2 ? 0xf2ece0 : 0x9a7c5e, graze: q % 2 === 0 }); }
    c.group.add(llamas(herd), countryGround(c, PERU[0] + 14, PERU[1] + 6, [740, -900, 1720, -120], GRANITE));
    c.group.add(still(jungle(c, trees, bushes, (x, z) => sp.height(x, z), PERU_LEAF)), still(meadow(c, PERU[0], PERU[1] + 6, (s, side, lat) => lat < B || !(side < 0 && Math.abs(s - FALL_AT[0]) < 26 && lat > 30), tufts, [0.62, 0.55, 0.66])));
    const dry = masonry(733, [150, 154, 156], 15, 0.4); for (const side of [1, -1] as const) c.group.add(ribbon(c, dry, PERU[0], PERU[1], side, [[B - 0.06, -0.2], [B - 0.02, 1.2], [B + 0.5, 1.2], [B + 0.56, -0.2]], 0.12, 1.5));
    { const people: Person[] = [], P = [0xc8283c, 0xe8a02a, 0x2f7ab0, 0x8a2f7a, 0xe2562a, 0x2f8a5a, 0xf0e4c8]; stoneCity(c, people); for (let i = 0; i < 70; i++) { const q = 1 + Math.floor(r.next() * 4), s = TERRACES[0] + r.next() * 200, p = track.poseAt(s, B + 12 + q * 8 + 3); people.push({ x: p.x, y: 2.4 * (q + 1), z: -p.y, turn: p.heading - Math.PI / 2 + (r.next() - 0.5) }); }
      c.group.add(folk(people, P, true), ropeBridge(c, 5236, 13, B + 9, 4), condor(c, 4985, 5650, 21)); }
    { const sun: number[][] = []; for (let i = 0; i < 13; i++) { const s = 5030 + i * 48, side = i % 2 ? 1 : -1, p = track.poseAt(s, side * (55 + r.next() * 90)); sun.push([p.x, 190, -p.y, 60, 30, 185, 20 + r.next() * 26]); } c.group.add(sunShafts(sun, 0xffc878, 0.17)); }
    // Cloud lying low across the valley, and the bank you drive through on the way in.
    const low: number[][] = []; for (let s = 5000; s < 5690; s += 46) for (const side of [1, -1]) { const p = track.poseAt(s, side * (95 + r.next() * 60)); if (c.distance(p.x, -p.y) > 60) low.push([p.x, 16 + r.next() * 20, -p.y, 130 + r.next() * 60, 18 + r.next() * 10, 0.3]); }
    c.group.add(mist(low));
    c.finish(); k.group.add(place(c.group, 4690, 5716));
    const bank: number[][] = []; for (let s = 4800; s < 4905; s += 9) for (const lat of [-26, -9, 9, 26]) { const p = track.poseAt(s, lat + (r.next() - 0.5) * 9); bank.push([p.x, 4 + r.next() * 5, -p.y, 30 + r.next() * 18, 13 + r.next() * 6, 0.62]); }
    k.group.add(place(mist(bank), 4640, 4990));
  }

  // Mexico: blazing noon on white limestone, low jungle to the horizon.
  {
    const c = maya, r = c.rng, tufts: THREE.Vector4[] = [], bushes: THREE.Vector4[] = [], trees: Planting[] = [], spikes: THREE.Vector4[] = [], road = track.poseAt(CENOTE_AT[0], 0);
    pyramid(c);
    // Kukulkan comes down the stair over the passage, along the road's edge, and rears up in front of the oncoming cars.
    { const at0 = track.poseAt(PYRAMID_S, 0), f = c.at(at0.x, -at0.y, at0.heading + Math.PI / 2), pt = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z).applyMatrix4(f), back = (y: number) => -(25.4 + (62.4 - y) * 0.79);
      const body = [pt(21.5, 8.5, -124), pt(22.5, 7.5, -117), pt(24, 3.2, -108), pt(24.5, 2.2, -98), pt(23.5, 5.6, -89), pt(25, 3.0, -82), pt(27, 7, back(7) - 5), pt(27, 14, back(14) - 3.4), pt(26, 22, back(22) - 3), pt(20, 30, back(30) - 3), pt(15.5, 38, back(38) - 3), pt(15, 47, back(47) - 3), pt(15, 56, back(56) - 3), pt(12, 65, -22), pt(4, 66.5, -23), pt(-8, 66, -23), pt(-15, 61, back(61) - 3), pt(-16, 52, back(52) - 3), pt(-19, 43, back(43) - 3)];
      const a = pt(0, 0, 0), b = pt(-6, 0, -30), face = Math.atan2(-(b.z - a.z), b.x - a.x); c.group.add(kukulkan(body, 2.5, face)); }
    { const lime = masonry(419, [244, 232, 202], 10), red = k.paint(0xa8281c, 0.9), fires: [number, 1 | -1, number, number][] = [];
      for (let q = 0; q < 4; q++) for (let s = 5940; s < 6330; s += 11) for (const side of [1, -1] as const) { const f = c.frame(s, side, B + 19 + q * 8), o = new THREE.Vector3().setFromMatrixPosition(f); if (Math.hypot(o.x - PYRAMID.x, o.z + PYRAMID.y) < 104 || (side < 0 && s < 5990) || (side > 0 && s < 5990)) continue; const h = r.next() < 0.14 ? 2 + r.next() * 3 : 7.4; c.put(lime, new THREE.CylinderGeometry(0.95, 1.05, h, 12), f, 0, h / 2, 0); if (h > 7) { c.put(lime, block(2.6, 0.7, 2.6), f, 0, h + 0.3, 0); c.put(red, cyl(1.0, 1.0, 0.7, 12), f, 0, h - 0.7, 0, 0, false); } }
      for (const s of [5952, 5992, 6012, 6031, 6050, 6070, 6089, 6108, 6127, 6148, 6200, 6260, 6320]) for (const side of [1, -1] as const) if (s !== 5952 || side < 0) fires.push([s, side, B + 1.7, s > 5995 && s < 6145 ? 4.6 : 4.2]); c.group.add(braziers(c, fires, lime)); }
    c.group.add(flock(1236, 34, 40, 70, 30, [0xe0181c, 0xe8301c, 0xd01024], 2.6, 13), flock(1290, 80, 110, 110, 16, [0xe0181c, 0x1c64d8], 2.4, 12));
    c.group.add(cenote(c, cen.x, -cen.y, CENOTE_R, Math.atan2(-cen.y + road.y, cen.x - road.x), bushes));
    c.group.add(countryGround(c, MEXICO[0] - 8, MEXICO[1] + 40, [880, -440, 1900, 440], LIMESTONE));
    const clear = (x: number, z: number) => Math.hypot(x - CHRIST.x, z + CHRIST.y) > 285;
    // A wall of low jungle behind the lawns; close to the road on the right, where it hides what lies ahead.
    for (let s = MEXICO[0] + 14; s < MEXICO[1]; s += 1.5) for (const side of [1, -1] as const) { const near = side < 0 ? B + 5 : B + 9, p = track.poseAt(s, side * (near + r.next() ** 1.2 * (side < 0 ? 52 : 90))); if (side > 0 && s > 5900 && s < 6330) continue; if (side < 0 && s > 5935 && s < 6175 && Math.hypot(p.x - track.poseAt(s, 0).x, p.y - track.poseAt(s, 0).y) < B + 44) continue; if (r.next() < 0.25) continue; if (c.free(p.x, -p.y, 2.5)) trees.push({ x: p.x, z: -p.y, young: r.next() < 0.4 }); }
    for (let i = 0; i < 9000 && bushes.length < 1900; i++) { const x = 900 + r.next() * 1150, z = 440 - r.next() * 960; if (!clear(x, z) || c.distance(x, z) < B + 48 || !c.free(x, z, 6)) continue; const pd = Math.hypot(x - PYRAMID.x, z + PYRAMID.y); if (pd < 140) continue; const w = 3.6 + r.next() * 3.6; bushes.push(new THREE.Vector4(x, w * 0.55 + r.next() * 1.6, z, w)); }
    for (let s = MEXICO[0] + 20; s < MEXICO[1]; s += 5) for (const side of [1, -1] as const) if (r.next() < 0.5) { const p = track.poseAt(s, side * (B + 2.6 + r.next() * 9)); if (c.free(p.x, -p.y, 1)) spikes.push(new THREE.Vector4(p.x, 0, -p.y, 0.9 + r.next() * 1.1)); }
    c.group.add(agaves(spikes)); { const flag = masonry(97, [226, 212, 182], 9, 0.1, 0.5); flag.polygonOffset = true; flag.polygonOffsetFactor = -2; flag.polygonOffsetUnits = -4; for (const side of [1, -1] as const) c.group.add(ribbon(c, flag, 5980, 6160, side, [[half + 0.35, 0.03], [B + 4, 0.035]])); }
    const pool = (s: number, side: number) => side < 0 && Math.abs(s - CENOTE_AT[0]) < CENOTE_R + 4;
    c.group.add(still(jungle(c, trees, bushes, () => 0, MAYA_LEAF)), still(meadow(c, MEXICO[0] - 6, MEXICO[1] + 10, (s, side, lat) => (s < 5990 || s > 6150) && (lat < B || !pool(s, side)), tufts, [1.55, 1.0, 0.66])));
    const dry = masonry(733, [236, 224, 194], 15, 0.4); for (const [a, b, side] of [[MEXICO[0], MEXICO[1], 1], [MEXICO[0], CENOTE_AT[0] - CENOTE_R - 2, -1], [CENOTE_AT[0] + CENOTE_R + 2, MEXICO[1], -1]] as const) c.group.add(ribbon(c, dry, a, b, side, [[B - 0.06, -0.2], [B - 0.02, 0.85], [B + 0.5, 0.85], [B + 0.56, -0.2]], 0.1, 1.5));
    c.finish(); k.group.add(place(c.group, 5590, 6990));
  }
  { // Sugarloaf and Urca, the wooded ridge tying them together, the far shore, and the green hills behind the avenue.
    const m = morros(forest, [{ x: 760, z: 1560, r: 112, h: 240, lean: -0.12, steep: 1 }, { x: 520, z: 1420, r: 92, h: 104, lean: 0.05, steep: 0.62 }, { x: 640, z: 1500, r: 95, h: 52, lean: 0, steep: 0.1 }, { x: 930, z: 1640, r: 120, h: 78, lean: 0.1, steep: 0.3 },
      { x: 330, z: 660, r: 165, h: 122, lean: 0.1, steep: 0.35 }, { x: 40, z: 690, r: 150, h: 92, lean: -0.1, steep: 0.15 }, { x: -1250, z: 2050, r: 330, h: 215, lean: 0.05, steep: 0.85 }, { x: -1900, z: 1750, r: 360, h: 150, lean: 0.1, steep: 0.6 }]);
    bay.group.add(m.rock); k.group.add(place(m.trees, 6960, L + 760));
    // The avenue casts no shadow: the sun stands behind it, so its fronts are in shade already.
    const av = kit(7463); av.fast = true; av.tile = 160; av.fine = 260; av.keepouts.push(...k.keepouts); seafront(av, 7404 - L, 606, (s) => (s > -330 && s < 280 ? B + 62 : B + 27)); av.finish(); av.group.traverse((o) => { o.castShadow = false; }); k.group.add(place(av.group, 6900, L + 757));
  }
  bay.finish(); k.group.add(place(bay.group, 6480, L + 760, 480));
  corcovado.finish(); k.group.add(place(corcovado.group, 6270, L + 760, 330)); // Christ's hill rises out of the haze once Mexico is behind

  const beside = (c: CityKit, a: number, b: number, step: number, chance: number, near: number, deep: number, add: (x: number, z: number, side: 1 | -1, s: number) => void, sides: readonly (1 | -1)[] = [1, -1]) => { for (let s = a; s < b; s += step) for (const side of sides) { if (c.rng.next() > chance) continue; const p = track.poseAt(((s % L) + L) % L, side * (B + near + c.rng.next() ** 1.4 * deep)); if (c.free(p.x, -p.y, 3) && c.distance(p.x, -p.y) > B + near - 0.5) add(p.x, -p.y, side, s); } };
  const flat = () => 0;

  // Rio: coconut palms along the beach, Atlantic forest on the way down to it, and the carnival.
  {
    const c = forest, trees: Planting[] = [], tufts: THREE.Vector4[] = [], bushes: THREE.Vector4[] = [];
    beside(c, BEACH[0], L + BEACH[1] + 40, 13, 0.8, 4, 9, (x, z) => trees.push({ x, z, young: c.rng.next() < 0.3, kind: 'palm' }), [-1]);
    beside(c, MEXICO[1] + 20, 7370, 2.2, 0.85, 5, 66, (x, z) => trees.push({ x, z, young: c.rng.next() < 0.35, kind: c.rng.next() < 0.22 ? 'palm' : 'broad' }));
    c.group.add(still(jungle(c, trees, bushes, flat, RIO_LEAF)), countryGround(c, MEXICO[1] + 10, BEACH[0], [820, 300, 1560, 1010], SUGARLOAF), still(meadow(c, MEXICO[1], BEACH[0] - 10, (_s, _side, lat) => lat > half + 1, tufts, [0.8, 0.95, 0.7])));
    c.group.add(flock(700, 46, 1060, 60, 26, [0xf4f2ee], 2.2, 9));
    c.finish(); k.group.add(place(c.group, 6300, L + 720)); k.group.add(place(fireworks(-500, 1330, 620, 230), 6950, L + 690));
  }

  // Agra: a pink dawn. The city gate, a bazaar street so narrow the houses lean over it, the red gate with the Taj framed in it,
  // the mirror pools straight ahead, then round the marble with the royal elephants and over the river.
  {
    const c = agra, trees: Planting[] = [], tufts: THREE.Vector4[] = [], low: number[][] = [], r = c.rng, people: Person[] = [];
    const wide = (s: number, side: 1 | -1) => { const a = track.poseAt(s - 2, side * (B + 3.4)), b = track.poseAt(s + 2, side * (B + 3.4)); return 4 / Math.max(1.6, Math.hypot(a.x - b.x, a.y - b.y)); };
    const street = kit(7457); street.fast = true; street.tile = 210; street.fine = 210; // drawn only from near and inside it
    redGate(c, CITY_GATE, false); bazaar(street, BAZAAR[0], BAZAAR[1] - 8, wide); backStreets(street, BAZAAR[0], BAZAAR[1] - 26); clutter(street, BAZAAR[0] + 12, BAZAAR[1] - 14); redGate(c, RED_GATE, true);
    const pave = masonry(719, [138, 118, 98], 11, 0.15, 1); pave.polygonOffset = true; pave.polygonOffsetFactor = -2; pave.polygonOffsetUnits = -4;
    const marble = masonry(719, [158, 104, 80], 11, 0, 0.8); marble.polygonOffset = true; marble.polygonOffsetFactor = -2; marble.polygonOffsetUnits = -4;
    for (const side of [1, -1] as const) { c.group.add(ribbon(c, pave, 640, GARDEN[0], side, [[half + 0.35, 0.03], [B + 4, 0.035]]), ribbon(c, marble, 1690, 2170, side, [[half + 0.35, 0.03], [B + (side < 0 ? 9 : 2), 0.035]]), ribbon(c, marble, GARDEN[0] - 8, 1700, side, [[half + 0.35, 0.03], [B + 1.4, 0.035]])); }
    { const m = masonry(733, [150, 104, 82], 14, 0.1, 1); for (const [a, b, o] of [[700, BAZAAR[1], 0.8], [GARDEN[1] + 6, 2170, 0.7]] as const) for (const side of [1, -1] as const) c.group.add(ribbon(c, m, a, b, side, [[B - 0.08, -0.2], [B - 0.04, o], [B + 0.4, o], [B + 0.44, -0.2]], 0, 3)); }
    // Over the street: marigold strings, and people under the awnings, on the roofs and in the garden.
    const lines: Parameters<typeof garlands>[0] = [];
    for (let s = BAZAAR[0] + 9; s < BAZAAR[1] - 8; s += 12.5) { const y = 9.5 + r.next() * 3, a = track.poseAt(s, B + 3.6), b = track.poseAt(s + (r.next() - 0.5) * 9, -(B + 3.6)); lines.push({ a: new THREE.Vector3(a.x, y, -a.y), b: new THREE.Vector3(b.x, y + r.next() * 1.5 - 0.7, -b.y), sag: 1.7 + r.next(), r: 0.19, tail: r.next() < 0.4 ? 5 : 0 }); }
    for (const e of [-1, 1]) for (let i = 0; i < 5; i++) { const a = track.poseAt(RED_GATE - 8.6, e * (4 + i * 3)), y = 25 - i * i * 0.45; lines.push({ a: new THREE.Vector3(a.x, y, -a.y), b: new THREE.Vector3(a.x, y - 3.4 + i * 0.3, -a.y), sag: 0, r: 0.24 }); }
    street.group.add(garlands(lines));
    const stand = (s: number, side: number, lat: number, turn: number, y = 0.03) => { const p = track.poseAt(s, side * lat); people.push({ x: p.x, y, z: -p.y, turn: p.heading - side * Math.PI / 2 + turn }); };
    for (let i = 0; i < 250; i++) stand(BAZAAR[0] + r.next() * (BAZAAR[1] - BAZAAR[0] - 6), r.next() < 0.5 ? 1 : -1, B + 0.9 + r.next() * 1.9, (r.next() - 0.5) * 1.8);
    street.group.add(folk(people.splice(0))); street.finish(); k.group.add(place(street.group, 330, 1790));
    const g = taj; // the Taj and its gardens: kept back until the city gate is behind, so the red gate reveals them
    for (let i = 0; i < 90; i++) stand(GARDEN[0] + r.next() * (GARDEN[1] - GARDEN[0]), r.next() < 0.5 ? 1 : -1, B + 14.6 + r.next() * 4, (r.next() - 0.5) * 2);
    for (let i = 0; i < 50; i++) stand(1700 + r.next() * 320, 1, B + 1.4 + r.next() * 3, (r.next() - 0.5) * 1.4);
    g.group.add(folk(people));
    // The Taj, and its garden.
    const tomb = new CityKit(track, [], aniso, 7423), M = makrana(), Msh = makrana(0.5); tajTomb(tomb, TOMB_AT.x, TOMB_AT.y, 0.6, M, Msh, 2); tomb.finish();
    tomb.group.scale.setScalar(TAJ_SCALE); tomb.group.position.set(TOMB_AT.x * (1 - TAJ_SCALE), 0, -TOMB_AT.y * (1 - TAJ_SCALE)); g.group.add(tomb.group);
    const Q = PLINTH + 0.5, ph = 7.7 * TAJ_SCALE, tz = -TOMB_AT.y; flowerWall(g, [[TOMB_AT.x, tz + Q, 0, 2 * Q, ph], [TOMB_AT.x - Q, tz, -Math.PI / 2, 2 * Q, ph], [TOMB_AT.x, tz - Q, Math.PI, 2 * Q, ph]]);
    const pools = charbagh(g, GARDEN[0], GARDEN[1]), mirror = mirrorWater(tomb.group, tz + 48 * TAJ_SCALE, TOMB_AT.x - 62 * TAJ_SCALE, TOMB_AT.x + 62 * TAJ_SCALE, 94 * TAJ_SCALE);
    for (const o of pools) { const w = waterSheet(seaMaterial(0x6b8f96), o); w.material = mirror; w.position.y = 0.42; w.onBeforeRender = (rr) => { airU.uT.value = performance.now() / 1000; mirror.userData.capture(rr); }; g.group.add(w); }
    const jets: THREE.Vector4[] = []; for (const side of [1, -1]) for (let s = GARDEN[0] + 10; s < GARDEN[1] - 4; s += 15) { const p = track.poseAt(s, side * (B + 7.7)); jets.push(new THREE.Vector4(p.x, 0.4, -p.y, 6.5)); }
    g.group.add(fountains(jets), elephants(g, FLANK[0], FLANK[1], -1, B + 4.3, 6), flock(TOMB_AT.x, 24, 640, 60, 60, [0xf6f1ea, 0xe8dcd8, 0xffffff], 2.4, 10), flock(TOMB_AT.x - 20, 58, 420, 90, 30, [0xf6f1ea, 0xe8dcd8], 2.6, 10));
    for (let s = GARDEN[0] + 2; s < GARDEN[1] + 30; s += 9) for (const side of [1, -1] as const) for (const lat of [B + 21.5, B + 50]) { const p = track.poseAt(Math.min(s, 1690), side * lat), x = p.x, z = -p.y - Math.max(0, s - 1690); if (g.free(x, z, 1)) trees.push({ x, z, young: false, kind: 'cypress' }); }
    beside(g, GARDEN[0], GARDEN[1], 2.6, 0.7, 56, 60, (x, z) => trees.push({ x, z, young: r.next() < 0.4, kind: 'broad' })); beside(g, 1700, 2010, 3, 0.7, 8, 70, (x, z) => trees.push({ x, z, young: r.next() < 0.4, kind: r.next() < 0.3 ? 'cypress' : 'broad' }), [1]);
    g.group.add(still(jungle(g, trees, [], flat, DAWN_LEAF)), countryGround(g, GARDEN[0] - 6, 2032, [-1200, 288, -560, 830], LAWN), still(meadow(g, GARDEN[0], 1700, (_s, _side, lat) => lat > B + 19.5, tufts, [0.72, 0.86, 0.84])), still(meadow(g, 1700, 2030, (_s, side, lat) => side > 0 && lat > B + 5, tufts, [0.8, 0.9, 0.8])));
    for (let i = 0; i < 20; i++) { const x = -1500 + r.next() * 1500, z = 185 + r.next() * 100; if (c.distance(x, z) > 50) low.push([x, 2.5 + r.next() * 3, z, 110 + r.next() * 80, 5 + r.next() * 5, 0.24]); }
    c.group.add(mist(low), flutter(c, CITY_GATE, 2100, 1500, 26, 18, 0.17, [0xffb7c8, 0xffa02a, 0xff8fae, 0xfff0ee], 1));
    c.finish(); k.group.add(place(c.group, 7600, 2330)); g.finish(); k.group.add(place(g.group, TAJ_FROM, 2330));
  }

  // Rome: a dry gold afternoon, stone pines, cypress, poppies, an aqueduct.
  {
    const c = roma, trees: Planting[] = [], tufts: THREE.Vector4[] = [], red: THREE.Vector3[] = [], r = c.rng;
    for (const [a, b] of [[2185, 2290], [2610, 2860]] as const) {
      for (let s = a; s < b; s += 26) for (const side of [1, -1] as const) { const p = track.poseAt(s, side * (B + 9)); if (c.free(p.x, -p.y, 3)) trees.push({ x: p.x, z: -p.y, young: false, kind: 'pine' }); }
      beside(c, a, b, 5, 0.6, 14, 90, (x, z) => trees.push({ x, z, young: false, kind: r.next() < 0.45 ? 'cypress' : 'pine' }));
      for (let s = a; s < b; s += 0.11) { const side = r.next() < 0.5 ? 1 : -1, q = fbm(s / 17, side * 5), lat = 8 + r.next() ** 1.3 * 22; if (q > 0.44) { const p = track.poseAt(s, side * lat); if (c.distance(p.x, -p.y) > 7.4) red.push(new THREE.Vector3(p.x, 0, -p.y)); } }
      c.group.add(still(meadow(c, a, b, (_s, _side, lat) => lat > half + 1, tufts, [2.7, 1.42, 0.5])));
    }
    { const m = masonry(709, [236, 212, 168], 9, 0.03, 0.2); for (const side of [1, -1] as const) c.group.add(ribbon(c, m, 2170, WALL[0], side, [[B - 0.08, -0.2], [B - 0.04, 1.05], [B + 0.6, 1.05], [B + 0.64, -0.2]], 0.05, 3)); }
    aqueduct(c, 2650, 2860, -1, B + 24);
    c.group.add(still(jungle(c, trees, [], flat, ROME_LEAF)), poppies(red), countryGround(c, 2160, 2870, [-1420, -460, -640, 400], CAMPAGNA), flock(-950, 74, -105, 60, 24, [0x3a3a40, 0x8a8a90], 1.4, 9));
    c.group.add(flutter(c, 2280, 2560, 900, 40, 34, 0.2, [0xd8102a, 0xe8304a, 0xffd0c0], 1));
    c.finish(); k.group.add(place(c.group, 1795, 3300));
  }

  // China: a cold bright autumn morning above the clouds, maples on fire, and a dragon.
  {
    const c = china, trees: Planting[] = [], bushes: THREE.Vector4[] = [], r = c.rng;
    beside(c, WALL[0] + 10, WALL[1] - 30, 4.4, 0.3, 6, 34, (x, z) => trees.push({ x, z, young: r.next() < 0.3 }));
    for (let i = 0; i < 9000 && bushes.length < 2600; i++) { const x = -1700 + r.next() * 2250, z = -1350 + r.next() * 1350, h = hills.height(x, z); if (h > 6 && h < 150 && fbm(x / 60, z / 60) > 0.42) { const w = 3.4 + r.next() * 3.8; bushes.push(new THREE.Vector4(x, h + w * 0.3, z, w)); } }
    c.group.add(still(jungle(c, trees, bushes, flat, MAPLE_LEAF)), countryGround(c, 2866, 4200, [0, 0, 0, 0], AUTUMN));
    c.group.add(flutter(c, WALL[0], WALL[1], 1900, 30, 16, 0.24, [0xe23a18, 0xf08a1c, 0xf5c02c, 0xb81f1a], 1), dragon(20, -505, 290, 80, 40, 112), dragon(20, -505, 290, 80, 52, 104, 0.5, true));
    c.finish(); k.group.add(place(c.group, 2280, 4330));
  }

  // Jordan: night in the canyon, a thousand lanterns, the Milky Way, and a caravan at the Treasury.
  {
    const c = jordan, H = (side: number) => (s: number) => (50 + 24 * wave(s * 0.6, side + 4)) * (0.12 + 0.88 * THREE.MathUtils.smoothstep(Math.min(s - CANYON[0] + 14, CANYON[1] - s), 0, 70));
    for (const side of [1, -1] as const) c.group.add(siq(c, CANYON[0] - 14, CANYON[1], side, H(side)));
    khazneh(c, c.frame(TREASURY_S, -1, B + 18)); lanterns(c, CANYON[0], CANYON[1] + 110, 5, () => 46);
    c.group.add(countryGround(c, 4186, 4850, [440, -640, 980, -120], PETRA));
    c.group.add(camels([0, 1, 2, 3, 4, 5].map((i) => { const p = track.poseAt(4735 + i * 9, -(B + 5.5)); return { x: p.x, y: 0, z: -p.y, turn: p.heading, size: 1.2 }; })));
    c.finish(); k.group.add(place(c.group, 3700, 4985));
  }

  speedCues(k);
  hoardings(k, [[600, -1, 0.42]], WONDERS_ART);
  k.group.add(buildCrowd(seats, aniso, 19));
  k.finish();
  return k.group;
}

/** Things right at the road's edge that flash past, so the open stretches feel as fast as they are:
 *  flags along the beach, red lanterns on the Great Wall, carved stone markers round Machu Picchu,
 *  short white edge dashes on every open stretch and painted bands across the road at each wonder. */
function speedCues(k: CityKit): void {
  const B = k.B, L = k.track.length, W = 6.25;
  const pole = k.paint(0xf2efe8, 0.5, 0.3), wood = k.paint(0x5a3a26, 0.9), red = k.paint(0xd8322a, 0.7, 0, 1.2), marker = masonry(59, [170, 175, 178], 12), dash = k.paint(0xf4f1ea, 0.7);
  const flagCols = [0xffd23a, 0x2fae6a, 0x2f7fd8, 0xe8452f, 0xf4f0e6].map((c) => k.paint(c, 0.8));
  const flag = new THREE.PlaneGeometry(1.6, 1).translate(0.8, 0, 0);
  const span = (a: number, b: number, fn: (s: number) => void, every: number) => { for (let s = a; s < b; s += every) fn(((s % L) + L) % L); };
  // Beach: tall flag poles on both sides, flags snapping towards the sea.
  span(BEACH[0] + 10, L + BEACH[1] - 10, (s) => { for (const side of [1, -1] as const) { const f = k.frame(s, side, B + 2.2); k.put(pole, cyl(0.07, 0.09, 7, 5), f, 0, 3.5, 0, 0, false); k.put(flagCols[Math.floor(s / 22) % 5], flag, f, 0, 6.3, 0, 0, false); } }, 22);
  // Great Wall: red lanterns on poles along both parapets.
  span(WALL[0] + 20, WALL[1] - 20, (s) => { for (const side of [1, -1] as const) { const f = k.frame(s, side, B + 0.6); k.put(wood, cyl(0.08, 0.1, 3.4, 5), f, 0, 1.7, 0, 0, false); k.put(red, cyl(0.35, 0.35, 0.7, 8), f, 0, 3.1, 0, 0, false); } }, 24);
  // Machu Picchu, up the terraces, round the hairpin and down to the falls: carved stone markers with flowers on top.
  span(TERRACES[0] - 100, 5650, (s) => { if (CITY.some(([a, b]) => s > a - 14 && s < b)) return; for (const side of [1, -1] as const) { const f = k.frame(s, side, B + 1.3); k.put(marker, block(0.9, 1.9, 0.9, 0.12), f, 0, 0.9, 0, 0, false); k.put(marker, block(1.15, 0.3, 1.15), f, 0, 1.95, 0, 0, false); } }, 20);
  steles(k, MEXICO[0] + 24, 5980, 20); steles(k, 6162, MEXICO[1] - 10, 20);
  span(REAL[1] + 20, 7300, (s) => { for (const side of [1, -1] as const) { const f = k.frame(s, side, B + 2.2); k.put(pole, cyl(0.07, 0.09, 7, 5), f, 0, 3.5, 0, 0, false); k.put(flagCols[(Math.floor(s / 22) + 2) % 5], flag, f, 0, 6.3, 0, 0, false); } }, 22);
  // White dashes on both edges of the open stretches: 2 m painted, 4 m gap.
  const bar = box(2, 0.01, 0.22);
  for (const [a, b] of [[BEACH[0], L + BEACH[1]], [WALL[0], WALL[1]], [TERRACES[0] - 100, 7300]] as const) span(a, b, (s) => { for (const side of [1, -1]) { const p = k.track.poseAt(s, side * (W - 0.9)); k.put(dash, bar, k.at(p.x, -p.y, p.heading), 0, 0.035, 0, 0, false); } }, 6);
  // Painted bands across the road where each wonder begins.
  const bandCols = [0xffd27a, 0xff8a6a, 0xf4f1ea];
  for (const s0 of [CITY_GATE - 60, WALL[0] - 40, CANYON[0] - 40, ]) for (let i = 0; i < 5; i++) { const p = k.track.poseAt(s0 + i * 3, 0); k.put(k.paint(bandCols[i % 3], 0.7), box(0.9, 0.01, 2 * W - 1.2), k.at(p.x, -p.y, p.heading), 0, 0.035, 0, 0, false); }
}

const WONDERS_ART: Art = [['7 WONDERS', 'ONE LAP. ALL SEVEN.', '#1a2a4a', '#ffd27a'], ['RUSHFORM', 'SUNSET GRAND PRIX', '#12202b', '#d7ff3f'], ['TAJ MAHAL', 'STRAIGHT AHEAD', '#8c1f3a', '#ffe3b0'], ['MALVADKAR', 'ENGINEERING FOR SPEED', '#14161a', '#e8e8e8'], ['OBRIGADO', 'SEE YOU AT THE BEACH', '#0f6b4a', '#ffe14a']];

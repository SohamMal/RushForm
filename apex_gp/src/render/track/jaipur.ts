import * as THREE from 'three';
import type { TrackModel } from '../../sim/track/trackModel';
import type { Rng } from '../../sim/math/rng';
import { CityKit, facade, facadeBox, seaMaterial, waterSheet, type Facade, type Frame } from './cityKit';
import type { Footprint } from './scenery';
import { boats, hoardings, lamp, traffic, type Art } from './mumbai';
import { sign, tiled } from './mumbaiPlaces';
import { Hills, V, archPath, battlements, box, chhatri, cyl, jharokha, onion, pierced, plant, treeAt, treeXZ, vault } from './indiaKit';

/**
 * Jaipur on a golden morning (visual only). One lap, in order:
 *   the boulevard past the museum in its garden -> through the pink city gate -> the arcaded bazaar ->
 *   round the square -> north past the palace of winds -> west past the observatory and the palace gate ->
 *   out through the north gate -> fast along the lake with the water palace and the hill forts -> under
 *   the painted gate -> home.
 * Every building is our own design inspired by the city; no real names, signs or logos.
 */

const pick = <T>(rng: Rng, a: readonly T[]): T => a[Math.floor(rng.next() * a.length)];
const PINK = 0xd98e72, PINK_D = 0xc27a5f, CREAM = 0xf6ead2, OCHRE = 0xe0b46a;

/** Track s of the parts of the lap (from tools/build-jaipur.mjs). */
const GATE_S = 880, BAZAAR = [860, 1270] as const, SQUARE = 1304, WINDS = 1500, OBS = [1760, 2030] as const, NORTH_GATE = 2440, LAKE = [2640, 3610] as const, PAINTED = 3900;

export function oldCityWalls(aniso: number): Record<string, Facade> {
  const outline = (c: CanvasRenderingContext2D, x: number, y: number, w: number, h: number) => {
    c.beginPath(); c.moveTo(x, y + h); c.lineTo(x, y + w * 0.55); c.quadraticCurveTo(x, y + w * 0.1, x + w / 2, y); c.quadraticCurveTo(x + w, y + w * 0.1, x + w, y + w * 0.55); c.lineTo(x + w, y + h); c.closePath();
  };
  // White line-work round every opening and along every band: the look of the old city.
  const lines = (c: CanvasRenderingContext2D, x: number, y: number, w: number, h: number) => {
    c.strokeStyle = '#fbefd9'; c.lineWidth = 3; outline(c, x - 5, y - 6, w + 10, h + 8); c.stroke();
    c.lineWidth = 1.5; outline(c, x - 9, y - 11, w + 18, h + 14); c.stroke();
    for (let i = 0; i < 3; i++) { c.fillStyle = '#fbefd9'; c.beginPath(); c.arc(x + w / 2 + (i - 1) * 7, y - 16, 2.2, 0, 7); c.fill(); }
  };
  return {
    // Upper storeys of the walled city: pink wash, arched windows ringed in white, a painted band per floor.
    pink: facade(aniso, 21, 12, 8, [PINK, 0xdc9479, 0xd48b6c, 0xe29d82, 0xcf8467], 0.35, (c, l, r, W, H) => {
      c.fillStyle = '#d99a80'; c.fillRect(0, 0, W, H);
      for (let f = 0; f < 2; f++) {
        const y = f * H / 2, fh = H / 2;
        for (let k = 0; k < 3; k++) {
          const x = W * (0.09 + k * 0.31), w = W * 0.18, wy = y + fh * 0.28, h = fh * 0.5;
          lines(c, x, wy, w, h);
          c.fillStyle = r.next() < 0.5 ? '#4b6b5a' : '#5b3a2a'; outline(c, x, wy, w, h); c.fill();
          c.fillStyle = 'rgba(30,20,16,0.6)'; c.fillRect(x + w / 2 - 1, wy + w * 0.3, 2, h - w * 0.3);
          if (r.next() < 0.35) { l.fillStyle = '#ffcf8a'; outline(l, x, wy, w, h); l.fill(); }
        }
        c.fillStyle = '#fbefd9'; c.fillRect(0, y + fh * 0.88, W, 3); c.fillRect(0, y + fh * 0.93, W, 1.5);
        for (let x = 6; x < W; x += 12) { c.beginPath(); c.arc(x, y + fh * 0.12, 2.4, 0, 7); c.fill(); }
      }
    }),
    // Ground floor of the bazaar: a deep arcade of pointed arches with a shop behind each.
    arcade: facade(aniso, 22, 16, 5, [0xd38a6d, 0xd99479], 0.4, (c, l, r, W, H) => {
      c.fillStyle = '#d4947b'; c.fillRect(0, 0, W, H);
      const n = 4, w = W / n;
      for (let i = 0; i < n; i++) {
        const x = i * w + w * 0.12, aw = w * 0.76, y = H * 0.12;
        c.fillStyle = '#3b2a22'; outline(c, x, y, aw, H - y); c.fill();
        // Goods in the shop: bolts of cloth, brass, sweets.
        for (let k = 0; k < 10; k++) { c.fillStyle = pick(r, ['#e2b23a', '#c8354a', '#2f7fb3', '#e86a2a', '#f0e6d0', '#4a9a5a', '#b04aa0']); c.fillRect(x + 6 + r.next() * (aw - 18), y + H * (0.35 + r.next() * 0.45), 6 + r.next() * 6, 5 + r.next() * 8); }
        l.fillStyle = '#d98f4a'; outline(l, x + 4, y + 10, aw - 8, H - y - 14); l.fill();
        lines(c, x, y, aw, H - y);
      }
    }, 1024, 1),
    // Havelis outside the walls: ochre and cream, square windows with shutters.
    haveli: facade(aniso, 23, 11, 7, [OCHRE, 0xeec98a, 0xe6d3a8, 0xd9a55a, CREAM], 0.4, (c, l, r, W, H) => {
      c.fillStyle = '#ead0a0'; c.fillRect(0, 0, W, H);
      for (let f = 0; f < 2; f++) {
        const y = f * H / 2, fh = H / 2;
        for (let k = 0; k < 4; k++) {
          const x = W * (0.06 + k * 0.24), w = W * 0.14, wy = y + fh * 0.25, h = fh * 0.5;
          c.fillStyle = '#fff4dc'; c.fillRect(x - 4, wy - 4, w + 8, h + 8);
          c.fillStyle = pick(r, ['#3f6f8a', '#4d7a4a', '#7a3a2a', '#2e2a28']); c.fillRect(x, wy, w, h);
          if (r.next() < 0.3) { l.fillStyle = '#ffd690'; l.fillRect(x, wy, w, h); }
        }
        c.fillStyle = '#b98a4a'; c.fillRect(0, y + fh * 0.9, W, 4);
      }
    }),
  };
}

/* ------------------------------------------------------------------ landmarks */

/** The palace of winds: a five-storey screen of pink bay windows rising to a crest, one room deep. */
function palaceOfWinds(k: CityKit, s: number, side: 1 | -1): void {
  const f = k.frame(s, side, k.B + 14), pink = k.paint(0xe28a6c, 0.85), trim = k.paint(0xf7e7cc, 0.85), dark = k.paint(0x3a2620, 0.9), deep = k.paint(0xb5654c, 0.9);
  k.keep(f, 34, 14);
  const screen = tiled(k, 1.4, (c, n) => { // pierced windows between the bays
    c.fillStyle = '#e58f70'; c.fillRect(0, 0, n, n);
    c.fillStyle = '#5c2f24'; for (let y = 0; y < 2; y++) for (let x = 0; x < 2; x++) { c.beginPath(); c.ellipse(64 + x * 128, 70 + y * 128, 22, 40, 0, 0, 7); c.fill(); }
    c.strokeStyle = '#fbe9cf'; c.lineWidth = 7; for (let y = 0; y < 2; y++) for (let x = 0; x < 2; x++) { c.beginPath(); c.ellipse(64 + x * 128, 70 + y * 128, 30, 48, 0, 0, 7); c.stroke(); }
  });
  // Tiers: [half width, height of the tier top]. Two wide storeys, then three narrow ones rising to the crest.
  const tiers: [number, number][] = [[34, 10.5], [32, 16], [20, 21], [14, 25.5], [9, 29.5]];
  let y0 = 0;
  for (const [hw, top] of tiers) {
    const h = top - y0, g = box(2 * hw, h, 8), uv = g.getAttribute('uv');
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 2 * hw, uv.getY(i) * h);
    k.put(screen, g, f, 0, y0 + h / 2, -4);
    k.put(trim, box(2 * hw + 0.6, 0.3, 8.6), f, 0, top, -4);
    // Rows of bay windows shoulder to shoulder, each with its own little dome.
    const rows = Math.max(1, Math.floor(h / 2.6)), n = Math.floor((2 * hw - 1) / 2.05);
    for (let row = 0; row < rows; row++) for (let i = 0; i < n; i++) {
      const x = -hw + 0.5 + (i + 0.5) * (2 * hw - 1) / n, big = row === 0 && Math.abs(x) < 6 && y0 < 1;
      jharokha(k, f, x, y0 + (y0 < 1 ? 3.4 : 0.5) + row * 2.6, big ? 1.9 : 1.55, pink, trim, dark, true);
    }
    for (let x = -hw + 1; x <= hw - 1; x += 2.05) k.put(trim, onion(0.42, 1.3, 6, 0.6), f, x, top + 0.15, 0.2, 0, false);
    y0 = top;
  }
  // Ground floor: a plain wall with the shop arches.
  k.put(deep, box(70, 1.2, 1.2), f, 0, 0.6, 0.4);
  // The crest: a row of small domes and spires, highest in the middle.
  for (let i = -6; i <= 6; i++) {
    const x = i * 1.9, h = 27.5 + (6 - Math.abs(i)) * 0.55;
    k.put(pink, box(1.6, h - 27.5 + 0.8, 1.6), f, x, (h + 27.5) / 2, -1.5);
    k.put(trim, onion(0.8, 1.3, 8, 0.8), f, x, h + 0.4, -1.5);
  }
  chhatri(k, f, 0, 31.5, -2, 1.8, pink, trim, 4, true);
  for (const x of [-27, 27]) chhatri(k, f, x, 18.5, -3, 1.5, pink, trim, 4, true);
  sign(k, f, 'हवा महल', 6, 1.1, 0, 2.6, 1.3, '#7a2a20', '#ffe3b0', 0.2);
}

/** Observatory: the great sundial (a stair-shaped gnomon between two curved quadrants) and two sunken bowls. */
function observatory(k: CityKit, s0: number, s1: number, side: 1 | -1): void {
  const s = (s0 + s1) / 2, f = k.frame(s, side, k.B + 45), stone = k.paint(0xe6c99a, 0.9), red = k.paint(0xc96f4e, 0.9), dark = k.paint(0x5a4636, 0.9), mark = k.paint(0x3c3026, 0.9);
  k.keep(f, 80, 42);
  // Courtyard paving.
  k.put(k.paint(0xd8c4a0, 0.95), box(150, 0.2, 70), f, 0, 0.1, -8, 0, false);
  // The gnomon: a right-angled triangle 27 m high, its slope pointing at the pole star.
  const tri = new THREE.Shape([new THREE.Vector2(-22, 0), new THREE.Vector2(22, 0), new THREE.Vector2(22, 27)]);
  k.put(stone, new THREE.ExtrudeGeometry(tri, { depth: 4, bevelEnabled: false }).translate(0, 0, -2), f, -20, 0, -12);
  for (let i = 0; i < 40; i++) k.put(mark, box(1.1, 0.12, 4.1), f, -20 - 22 + i * 1.1 + 0.55, i * 27 / 40 + 0.35, -12, 0, false); // the stair
  k.put(red, box(3, 3, 3), f, 1.5 - 20 + 22 - 3, 27.5, -12);
  chhatri(k, f, -20 + 22 - 1.5, 29, -12, 2, stone, red);
  // The two quadrants: curved stone bands either side of the gnomon, each a quarter circle down to the ground.
  for (const z of [-1, 1]) {
    const q = new THREE.Shape(); q.absarc(0, 0, 15, -Math.PI / 2, 0, false); q.absarc(0, 0, 12.5, 0, -Math.PI / 2, true); q.closePath();
    const g = new THREE.ExtrudeGeometry(q, { depth: 3, bevelEnabled: false, curveSegments: 20 }).rotateY(Math.PI / 2);
    k.put(stone, g.translate(0, 15, 0).scale(1, 1, -z), f, 4, 0, -12 + z * 2);
    k.put(red, box(3, 15, 1.2), f, 5.5, 7.5, -12 + z * 16.5);
  }
  // Sunken bowls with their thin cross-wires.
  for (const x of [38, 58]) {
    k.put(stone, cyl(8, 8, 1.6, 28), f, x, 0.8, -4);
    k.put(dark, new THREE.SphereGeometry(7.4, 24, 8, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), f, x, 1.6, -4, 0, false);
    k.rod(mark, f, V(x - 8, 2.4, -4), V(x + 8, 2.4, -4), 0.05, 3, false); k.rod(mark, f, V(x, 2.4, -12), V(x, 2.4, 4), 0.05, 3, false);
  }
  // A smaller dial and a ring instrument.
  const tri2 = new THREE.Shape([new THREE.Vector2(-6, 0), new THREE.Vector2(6, 0), new THREE.Vector2(6, 7)]);
  k.put(stone, new THREE.ExtrudeGeometry(tri2, { depth: 1.4, bevelEnabled: false }), f, -62, 0, 6);
  k.put(red, new THREE.TorusGeometry(5, 0.4, 6, 28), f, 70, 5.4, 10);
  k.put(red, box(1.2, 4, 1.2), f, 70, 2, 10);
  // Low pink wall along the road with a pointed-arch gate.
  k.put(k.paint(PINK, 0.9), pierced(150, 3.4, 1, [archPath(0, 4, 3)]), f, 0, 0, 23);
}

/** The museum in its garden: arcaded wings, a tall central tower and chhatris everywhere. */
function museum(k: CityKit, s: number, side: 1 | -1): void {
  const f = k.frame(s, side, k.B + 60), cream = k.paint(0xf2ddb8, 0.85), pink = k.paint(0xd08a6c, 0.9), white = k.paint(0xfaf2e2, 0.8), dark = k.paint(0x3a2c24, 0.9), green = k.paint(0x6e9a4e, 1);
  k.keep(f, 70, 60);
  k.put(green, box(170, 0.3, 100), f, 0, 0.15, 0, 0, false); // the garden
  k.put(k.paint(0xd9c7a4, 0.95), box(10, 0.35, 50), f, 0, 0.2, 20, 0, false); // the drive
  // Wings with a double arcade.
  for (const x of [-34, 34]) {
    k.put(cream, pierced(40, 14, 14, [-15, -7.5, 0, 7.5, 15].flatMap((a) => [archPath(a, 4.2, 5.2, 0.8), archPath(a, 4.2, 4.6, 7.6)])), f, x, 0, 0);
    k.put(dark, box(39, 13, 1), f, x, 6.5, -6, 0, false);
    k.put(pink, box(41, 0.6, 15), f, x, 7, 0);
    battlements(k, white, f, x - 20, x + 20, 14, 7, 0.6, 2.2, 1);
    for (const e of [-1, 1]) chhatri(k, f, x + e * 18, 14, 5, 1.8, cream, white);
  }
  // Central block and the tower.
  k.put(cream, pierced(28, 18, 22, [archPath(0, 7, 10, 0.8)]), f, 0, 0, 0);
  k.put(dark, box(26, 17, 1), f, 0, 8.5, -9, 0, false);
  k.put(cream, box(14, 16, 14), f, 0, 26, 0);
  for (const z of [-1, 1]) for (let i = -1; i <= 1; i++) jharokha(k, f.clone().multiply(new THREE.Matrix4().makeRotationY(z > 0 ? 0 : Math.PI)).multiply(new THREE.Matrix4().makeTranslation(0, 0, 7)), i * 4, 23, 2.2, cream, white, dark);
  k.put(pink, cyl(7.4, 7.4, 1, 16), f, 0, 34.5, 0);
  k.put(white, onion(6.2, 1.1, 24, 0.6), f, 0, 35, 0);
  for (const x of [-1, 1]) for (const z of [-1, 1]) chhatri(k, f, x * 6.5, 34, z * 6.5, 1.6, cream, white, 4, true);
  for (const x of [-1, 1]) for (const z of [-1, 1]) chhatri(k, f, x * 12.5, 18, z * 9.5, 2, cream, white, 4, true);
  // Porch on the garden side.
  k.put(cream, pierced(16, 8, 6, [archPath(0, 5, 6.4, 0.6)]), f, 0, 0, 13);
  chhatri(k, f, 0, 8, 13, 2.2, cream, white, 4, true);
  // Pigeons' favourite fountain, and rows of trees on either side.
  k.put(white, cyl(6, 6.4, 0.8, 24), f, 0, 0.4, 42);
  k.put(k.paint(0x5f9fb0, 0.2, 0.2), cyl(5.6, 5.6, 0.1, 24), f, 0, 0.82, 42, 0, false);
  k.put(white, cyl(0.6, 1, 3, 10), f, 0, 1.5, 42);
}

/** City gate across the road: a pink block with a tall pointed arch, side bastions, battlements and chhatris. */
function cityGate(k: CityKit, s: number, painted = false): void {
  const p = k.track.poseAt(s, 0), f = k.at(p.x, -p.y, p.heading + Math.PI / 2), W = 2 * k.B + 6;
  const body = k.paint(painted ? 0xf2c24a : PINK, 0.85), trim = k.paint(CREAM, 0.85), deep = k.paint(PINK_D, 0.9);
  // A pointed arch the full width of the road (cars only pass between the barriers).
  k.put(body, pierced(W + 16, 19, 9, [archPath(0, 2 * k.B - 1, 16)]), f, 0, 0, 0);
  k.put(trim, pierced(W + 16.4, 0.5, 9.4, []), f, 0, 19, 0);
  battlements(k, body, f, -(W + 16) / 2, (W + 16) / 2, 19.5, 0, 9, 2.6, 1.5);
  for (const z of [-1, 1]) {
    // White outline round the arch on each face.
    k.put(trim, pierced(2 * k.B + 2, 17.2, 0.3, [archPath(0, 2 * k.B - 1, 16)]), f, 0, 0, z * 4.7);
    if (painted) for (let i = 0; i < 9; i++) k.put(k.paint([0xd9425a, 0x3a7fd0, 0x2ea06a, 0xf28a2a, 0x8a4ac0][i % 5], 0.7), box(3, 1.8, 0.2), f, -12 + i * 3, 17.4, z * 4.7, 0, false);
    for (const x of [-11, 0, 11]) jharokha(k, f.clone().multiply(new THREE.Matrix4().makeRotationY(z > 0 ? 0 : Math.PI)).multiply(new THREE.Matrix4().makeTranslation(0, 0, 4.5)), x, 12, 2.4, body, trim, k.paint(0x3a2620, 0.9));
  }
  for (const x of [-1, 1]) {
    k.put(deep, cyl(5.5, 6.5, 22, 14), f, x * (W / 2 + 10), 11, 0);
    chhatri(k, f, x * (W / 2 + 10), 22, 0, 3.6, body, trim, 6, true);
    chhatri(k, f, x * (W / 2 - 4), 21, 0, 2.6, body, trim, 4, true);
    // The city wall running off both sides.
    if (!painted) k.put(body, box(140, 9, 4), f, x * (W / 2 + 85), 4.5, 0);
    if (!painted) battlements(k, body, f, x > 0 ? W / 2 + 15 : -(W / 2 + 155), x > 0 ? W / 2 + 155 : -(W / 2 + 15), 9, 0, 4, 2.6, 1.3);
  }
  chhatri(k, f, 0, 21, 0, 4.5, body, trim, 8, true);
  k.keep(f, W / 2 + 30, 12);
}

/** The water palace: one storey and a roof garden above the lake, octagonal corner pavilions and a vaulted centre. */
function waterPalace(k: CityKit, x: number, z: number, a: number): void {
  const f = k.at(x, z, a), stone = k.paint(0xe7c38a, 0.9), trim = k.paint(0xf5e2be, 0.85), dark = k.paint(0x4a3426, 0.9), green = k.paint(0x5e8a44, 1);
  k.put(stone, pierced(46, 9, 46, [-15, -7.5, 0, 7.5, 15].map((c) => archPath(c, 3.4, 5, 1.4))), f, 0, -2, 0);
  k.put(dark, box(44, 8, 44), f, 0, 2, 0, 0, false);
  k.put(trim, box(47, 0.6, 47), f, 0, 7, 0);
  battlements(k, trim, f, -23, 23, 7.3, 23, 0.5, 1.6, 0.8); battlements(k, trim, f, -23, 23, 7.3, -23, 0.5, 1.6, 0.8);
  k.put(green, box(36, 0.4, 36), f, 0, 7.4, 0, 0, false);
  for (const cx of [-1, 1]) for (const cz of [-1, 1]) {
    k.put(stone, cyl(4.2, 4.6, 5, 8), f, cx * 22, 9.5, cz * 22);
    chhatri(k, f, cx * 22, 12, cz * 22, 3.6, stone, trim, 8, false);
  }
  // Centre pavilions with curved roofs.
  for (const cz of [-1, 1]) { k.put(stone, box(10, 5, 7), f, 0, 9.9, cz * 19); k.put(trim, vault(11, 8, 3.5), f, 0, 12.4, cz * 19); }
  for (let i = 0; i < 4; i++) k.put(green, new THREE.SphereGeometry(2.2, 8, 6), f, -10 + i * 6.5, 9.2, 0, 0, false);
}

/** Hill fort on a summit: tiered palace blocks in honey stone, towers and chhatris. */
function hillFort(k: CityKit, hills: Hills, x: number, z: number, a: number, scale = 1): void {
  const y = hills.height(x, z), f = k.at(x, z, a), stone = k.paint(0xdcb57c, 0.9), trim = k.paint(0xf2dcae, 0.85), dark = k.paint(0x3e2e24, 0.9);
  const S = scale;
  const blocks: [number, number, number, number, number][] = [[0, 0, 90, 26, 60], [-20, 8, 50, 40, 36], [26, -10, 34, 34, 30], [-36, -18, 24, 46, 22], [10, 20, 30, 50, 20]];
  for (const [bx, bz, w, h, d] of blocks) {
    k.put(stone, box(w * S, h * S, d * S), f, bx * S, y - 6 + h * S / 2, bz * S);
    for (let i = 0; i < Math.floor(w / 6); i++) k.put(dark, box(2 * S, 3 * S, 0.3), f, (bx - w / 2 + 3 + i * 6) * S, y - 6 + (h - 6) * S, (bz + d / 2) * S + 0.2, 0, false);
    battlements(k, trim, f, (bx - w / 2) * S, (bx + w / 2) * S, y - 6 + h * S, (bz + d / 2) * S, 1.2 * S, 2.6 * S, 1.4 * S);
  }
  for (const [cx, cz] of [[-20, 8], [26, -10], [-36, -18], [10, 20], [44, 28]] as const) chhatri(k, f, cx * S, y - 6 + 50 * S, cz * S, 3.4 * S, stone, trim, 4, true);
  for (const [cx, cz] of [[-45, -30], [45, -30], [-45, 30]] as const) k.put(stone, cyl(6 * S, 7 * S, 34 * S, 12), f, cx * S, y - 6 + 17 * S, cz * S);
}

/** Low roofs filling the city behind the first row, in a rectangle of the world (x, z). */
function rooftops(k: CityKit, styles: Facade[], x0: number, x1: number, z0: number, z1: number, n: number): void {
  const trim = k.paint(CREAM, 0.85), dome = k.paint(0xf6ecd8, 0.8);
  for (let i = 0; i < n * 3 && n > 0; i++) {
    const x = x0 + k.rng.next() * (x1 - x0), z = z0 + k.rng.next() * (z1 - z0), w = 14 + k.rng.next() * 14, d = 12 + k.rng.next() * 10, h = 7 + k.rng.next() * 10;
    if (!k.free(x, z, Math.max(w, d) * 0.55 + 1)) continue;
    const f = k.at(x, z, Math.round(k.rng.next() * 4) * Math.PI / 2 + 0.03), style = pick(k.rng, styles);
    k.put(pick(k.rng, style.mats), facadeBox(w, h, d, style), f, 0, h / 2, 0);
    k.put(trim, box(w + 0.5, 0.35, d + 0.5), f, 0, h, 0, 0, false);
    if (k.rng.next() < 0.12) chhatri(k, f, (k.rng.next() - 0.5) * w * 0.5, h, (k.rng.next() - 0.5) * d * 0.5, 1.6, pick(k.rng, style.mats), dome, 4, true);
    k.keepouts.push({ x0: x, z0: z, x1: x, z1: z, r: Math.max(w, d) * 0.45 });
    n--;
  }
}

/** Kites over the old city: bright diamonds on long strings. */
function kites(k: CityKit, cx: number, cz: number, r: number, n: number): void {
  const string = k.paint(0xf5efe2, 0.9);
  for (let i = 0; i < n; i++) {
    const a = k.rng.next() * 6.28, d = Math.sqrt(k.rng.next()) * r, x = cx + Math.cos(a) * d, z = cz + Math.sin(a) * d, y = 45 + k.rng.next() * 60;
    const f = k.at(x, z, k.rng.next() * 6.28), m = k.paint(pick(k.rng, [0xe8354a, 0xf2b31e, 0x2f86d0, 0x2fb06a, 0xe86ab0, 0xff7a1e, 0x7a4ad0]), 0.8, 0, 0.15);
    k.put(m, new THREE.PlaneGeometry(1.6, 1.6).rotateZ(Math.PI / 4).scale(0.8, 1, 1).rotateX(-0.4), f, 0, y, 0, 0, false);
    k.rod(string, f, V(0, y - 0.8, 0), V(14 + k.rng.next() * 20, y - 30, 0), 0.02, 3, false);
  }
}

/** Camel cart parked by the road. */
function camelCart(k: CityKit, f: Frame): void {
  const hide = k.paint(0xc89a5e, 1), wood = k.paint(0x7a5230, 0.9), cloth = k.paint(pick(k.rng, [0xd9304a, 0xf2a21e, 0x2f7fc0]), 0.9);
  k.put(hide, box(2.6, 1, 0.9), f, 0, 2.1, 0); k.put(hide, new THREE.SphereGeometry(0.75, 8, 6).scale(1.1, 0.8, 0.8), f, 0, 2.7, 0);
  k.rod(hide, f, V(1.2, 2.2, 0), V(2.2, 3.4, 0), 0.25, 6); k.put(hide, box(0.9, 0.4, 0.4), f, 2.5, 3.4, 0);
  for (const x of [-1, 1]) for (const z of [-0.3, 0.3]) k.rod(hide, f, V(x, 1.7, z), V(x * 1.1, 0, z), 0.12, 5);
  k.put(cloth, box(1.4, 0.15, 1.1), f, 0, 2.62, 0, 0, false);
  k.put(wood, box(3.4, 0.3, 2.2), f, -3.4, 1.1, 0); for (const z of [-1.2, 1.2]) k.put(wood, cyl(0.7, 0.7, 0.15, 12).rotateX(Math.PI / 2), f, -3.4, 0.7, z, 0, false);
}

/* ------------------------------------------------------------------ the city */

export function buildJaipur(track: TrackModel, footprints: Footprint[], aniso: number, palms: { trunk: THREE.BufferGeometry; crown: THREE.BufferGeometry }): THREE.Group {
  const k = new CityKit(track, footprints, aniso, 1727), w = oldCityWalls(aniso), B = k.B, rng = k.rng, L = track.length;
  const palmAt: THREE.Matrix4[] = [], leafAt: THREE.Matrix4[] = [];

  // The lake west of the north road, and the bare hills beyond it with walls along their crests.
  const edge = (s0: number, s1: number, lat: number, step = 14): [number, number][] => {
    const n = Math.ceil((s1 - s0) / step);
    return Array.from({ length: n + 1 }, (_, i) => { const p = track.poseAt(s0 + ((s1 - s0) * i) / n, lat); return [p.x, -p.y] as [number, number]; });
  };
  const lakeEdge = edge(LAKE[0], LAKE[1], B + 6);
  k.group.add(waterSheet(seaMaterial(0x4f8a8e), [...lakeEdge, [-150, -1650], [-600, -1800], [-1150, -1560], [-1550, -1200], [-1700, -900], [-1300, -650]]));
  const hills = new Hills(k);
  for (const [x, y, r, h] of [[-1350, 1750, 430, 210], [-1800, 1350, 420, 180], [-850, 2050, 380, 170], [-350, 2000, 360, 150], [-2150, 850, 400, 150], [150, 2050, 330, 110], [-1050, 2350, 420, 230]] as const) hills.add(x, -y, r, h);
  hillFort(k, hills, -1330, -1760, 0.5, 1.5);
  hillFort(k, hills, -360, -2010, -0.2, 1.0);
  hills.wall([[-2350, -700], [-2150, -850], [-1950, -1150], [-1800, -1350], [-1560, -1560], [-1330, -1760], [-1100, -1950], [-850, -2050], [-600, -2050], [-360, -2010], [-100, -2030], [150, -2050], [380, -1950]], k.paint(0xd6b07a, 0.95), 9, 4, 110);
  { const p = track.poseAt(3150, 200); waterPalace(k, p.x, -p.y, p.heading); }
  boats(k, -950, -1300, 250, 200, 9, 0);
  // Low ghats along the lake edge, people and carts on the road side.
  for (let s = LAKE[0]; s < LAKE[1]; s += 28) lamp(k, k.frame(s, 1, B + 2.4), 0, 0, 7);
  for (let s = LAKE[0] + 40; s < LAKE[1]; s += 160) camelCart(k, k.frame(s, -1, B + 5));

  // Landmarks, then the streets fill in around them.
  museum(k, 460, 1);
  cityGate(k, GATE_S);
  cityGate(k, NORTH_GATE);
  cityGate(k, PAINTED, true);
  palaceOfWinds(k, WINDS, 1);
  observatory(k, OBS[0], OBS[1], 1);
  // The palace gate and its seven-storey tower across the road from the observatory.
  {
    const f = k.frame(1960, -1, B + 30), pink = k.paint(0xdf9676, 0.85), trim = k.paint(CREAM, 0.85), dark = k.paint(0x3a2620, 0.9);
    k.keep(f, 40, 30);
    k.put(pink, pierced(44, 14, 8, [archPath(-12, 4, 8), archPath(0, 6, 11), archPath(12, 4, 8)]), f, 0, 0, 0);
    battlements(k, pink, f, -22, 22, 14, 0, 8, 2.4, 1.2);
    for (const x of [-12, 0, 12]) chhatri(k, f, x, 15, 0, 2.4, pink, trim, 4, true);
    for (let i = 0; i < 7; i++) { const s = 22 - i * 1.6; k.put(i % 2 ? pink : k.paint(0xf0d4a8, 0.85), box(s, 5, s), f, 0, 2.5 + i * 5, -30); for (let j = -1; j <= 1; j++) jharokha(k, f.clone().multiply(new THREE.Matrix4().makeTranslation(0, 0, -30 + s / 2)), j * s / 3.2, i * 5 + 1.2, 1.6, pink, trim, dark); }
    chhatri(k, f, 0, 35, -30, 3, pink, trim, 4, true);
  }
  // The square: a stone pavilion and fountain in the corner.
  {
    const p = track.poseAt(SQUARE, -(B + 26)), f = k.at(p.x, -p.y, p.heading), stone = k.paint(0xf0d6b0, 0.85);
    k.put(k.paint(0xe2c8a2, 0.95), cyl(16, 16, 0.4, 32), f, 0, 0.2, 0, 0, false);
    k.put(stone, cyl(7, 7.4, 1, 24), f, 0, 0.7, 0); k.put(k.paint(0x6aa6b4, 0.2, 0.2), cyl(6.6, 6.6, 0.1, 24), f, 0, 1.15, 0, 0, false);
    chhatri(k, f, 0, 1.2, 0, 3.4, stone, k.paint(0xfaf0dc, 0.8), 8, true);
  }

  // Streets of the walled city: arcaded shops below, pink storeys above.
  const shops = [w.arcade], pinks = [w.pink];
  for (const side of [1, -1] as const) {
    k.street(BAZAAR[0] + 40, BAZAAR[1], side, { gap: 4, height: [7, 13], styles: pinks, shops, width: [16, 26] });
    k.street(SQUARE + 50, WINDS - 50, side, { gap: 4, height: [7, 12], styles: pinks, shops });
    k.street(WINDS + 50, 1690, side, { gap: 4, height: [7, 12], styles: pinks, shops });
    k.street(2120, NORTH_GATE - 40, side, { gap: 5, height: [7, 12], styles: pinks, shops });
  }
  k.street(1740, OBS[0] - 10, -1, { gap: 4, height: [7, 12], styles: pinks, shops });
  // Pink upper storeys get chhatris and bay windows on the corners of the rooftops.
  // Outside the walls: havelis and newer blocks.
  for (const side of [1, -1] as const) {
    k.street(NORTH_GATE + 40, LAKE[0] - 10, side, { gap: 6, height: [8, 16], styles: [w.haveli], shops: side < 0 ? [w.arcade] : undefined });
    k.street(LAKE[1] + 20, PAINTED - 40, side, { gap: 8, height: [9, 18], styles: [w.haveli] });
    k.street(PAINTED + 40, L - 320, side, { gap: 8, height: [9, 18], styles: [w.haveli], shops: [w.arcade] });
  }
  k.street(LAKE[0], LAKE[1], -1, { gap: 14, height: [8, 14], styles: [w.haveli], leave: 0.35 });
  // Behind the pit garages: a row of tall havelis so the paddock sits inside the city, not on open ground.
  k.street(-345, 310, -1, { gap: 3, height: [13, 21], styles: [w.haveli, w.pink], width: [16, 26] });
  k.street(-300, 380, 1, { gap: 22, height: [9, 16], styles: [w.haveli], shops: [w.arcade] });
  k.street(560, 790, 1, { gap: 8, height: [9, 16], styles: [w.haveli], shops: [w.arcade] });
  k.street(310, 790, -1, { gap: 70, height: [8, 14], styles: [w.pink], leave: 0.2 });
  for (const [a, b, side] of [[BAZAAR[0] + 40, BAZAAR[1], 1], [BAZAAR[0] + 40, BAZAAR[1], -1], [2120, NORTH_GATE - 40, -1], [SQUARE + 50, 1690, -1]] as const)
    k.street(a, b, side, { gap: 30, height: [10, 18], styles: pinks, width: [18, 28], depth: 18, leave: 0.2 });

  // Traffic: autos and taxis along the bazaar and the boulevard.
  for (const [a, b, side] of [[BAZAAR[0] + 40, BAZAAR[1], 1], [BAZAAR[0] + 40, BAZAAR[1], -1], [2120, NORTH_GATE - 40, -1], [560, 790, 1], [PAINTED + 40, 4150, -1]] as const) traffic(k, a, b, side, 2.2, 0.45);

  // Trees: neem along the boulevard, palms by the lake.
  for (let s = 0; s < L; s += 19) for (const side of [1, -1] as const) {
    const inWalls = s > BAZAAR[0] && s < NORTH_GATE, lake = side > 0 && s > LAKE[0] - 20 && s < LAKE[1];
    if (inWalls || lake || s > L - 320 || s < 300 || rng.next() < 0.35) continue;
    if (k.front(s, side, 4) === B) treeAt(k, leafAt, s, side, B + 4.6, 0.6, 0.95);
  }
  for (let s = LAKE[0]; s < LAKE[1]; s += 24) treeAt(k, palmAt, s, -1, B + 4, 0.8, 1.05);
  for (let i = 0; i < 40; i++) { const p = track.poseAt(440 + rng.next() * 60, B + 40 + rng.next() * 110); if (k.free(p.x, -p.y, 6)) treeXZ(leafAt, p.x, -p.y, 0.8 + rng.next() * 0.3); }

  rooftops(k, [w.pink, w.pink, w.haveli], -1250, -60, -470, 620, 420);
  rooftops(k, [w.haveli], 80, 950, -1000, 650, 260);
  rooftops(k, [w.haveli, w.pink], -1300, -950, -660, -100, 40);
  hoardings(k, [[330, 1, 0.4], [700, -1, 0.4], [2580, -1, 0.4], [3700, -1, 0.45], [4060, 1, 0.45], [4300, -1, 0.4], [4400, 1, 0.4]], JAIPUR_ART);
  kites(k, -400, 100, 500, 40);
  plant(k, palms, palmAt, leafAt, 0.22);
  k.finish();
  return k.group;
}

const JAIPUR_ART: Art = [['जयपुर', 'PINK CITY GRAND PRIX', '#b3305a', '#ffd34d'], ['RUSHFORM', 'RACE THE CITY', '#12202b', '#d7ff3f'], ['पधारो!', 'WELCOME, RACERS', '#d9861c', '#3a160c'], ['घेवर', 'SWEET SPEED', '#8c1f1a', '#ffd88a'], ['FORT TO LAKE', 'ONE FAST LAP', '#173f63', '#a8e4ff'], ['नीला', 'BLUE POTTERY', '#1f5fa8', '#ffffff'], ['MALVADKAR', 'ENGINEERING FOR SPEED', '#14161a', '#e8e8e8']];

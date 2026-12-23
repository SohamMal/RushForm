import * as THREE from 'three';
import { facade, type CityKit, type Facade } from './cityKit';
import { fbm, jungle, rockMaterial, still, vn, type RockLook } from './realKit';
import { RIO_LEAF } from './grandTour';

/** Rio's seafront avenue at sunset and the granite mountains round its bay (visual only). Our own buildings, no real names. */
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const box = (w: number, h: number, d: number) => new THREE.BoxGeometry(w, h, d);
const FLOOR = 3.2, BAY = 4;

type Ctx = CanvasRenderingContext2D;
/** Draws a 16 x 12.8 m wall of four floors by four bays, 64 units to the metre; each room is lit or dark on its own. */
const rooms = (win: [number, number, number, number], frame: string, share: number, trim: (c: Ctx, W: number, H: number) => void) => (c: Ctx, lit: Ctx, r: { next(): number }, W: number, H: number): void => {
  c.fillStyle = '#e9e4da'; c.fillRect(0, 0, W, H); trim(c, W, H);
  const bw = W / 4, fh = H / 4;
  for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) {
    const [u, v, w, h] = win, x = i * bw + u * bw, y = j * fh + v * fh, ww = w * bw, hh = h * fh, on = r.next() < share, panes = Math.max(2, Math.round(ww / 60));
    c.fillStyle = 'rgba(40,34,30,0.45)'; c.fillRect(x - 5, y - 5, ww + 10, hh + 12);
    const g = c.createLinearGradient(x, y, x + ww * 0.4, y + hh); g.addColorStop(0, '#59646c'); g.addColorStop(0.5, '#2b3339'); g.addColorStop(1, '#171b1f'); c.fillStyle = g; c.fillRect(x, y, ww, hh);
    const curtain = r.next(), cw = ww * (0.12 + r.next() * 0.3); c.fillStyle = curtain < 0.7 ? 'rgba(206,196,178,0.75)' : 'rgba(120,104,90,0.7)'; c.fillRect(x, y, cw, hh); if (r.next() < 0.6) c.fillRect(x + ww - cw * 0.7, y, cw * 0.7, hh);
    if (on) {
      const warm = r.next(), l = lit.createRadialGradient(x + ww * (0.3 + r.next() * 0.4), y + hh * 0.2, 4, x + ww / 2, y + hh * 0.4, ww * 0.75);
      l.addColorStop(0, warm < 0.8 ? '#ffd79a' : '#e6ecf0'); l.addColorStop(0.45, warm < 0.8 ? '#a8713a' : '#8a949c'); l.addColorStop(1, warm < 0.8 ? '#3c2410' : '#2c3238'); lit.fillStyle = l; lit.fillRect(x, y, ww, hh);
      lit.fillStyle = 'rgba(60,34,14,0.55)'; lit.fillRect(x, y, cw, hh); lit.fillStyle = 'rgba(10,6,3,0.7)'; lit.fillRect(x + ww * (0.2 + r.next() * 0.5), y + hh * 0.72, ww * 0.25, hh * 0.28); // a curtain, a sofa back
    }
    c.fillStyle = frame; lit.fillStyle = '#000'; for (let p = 0; p <= panes; p++) for (const q of [c, lit]) q.fillRect(x + (ww - 4) * p / panes, y, 4, hh); for (const q of [c, lit]) { q.fillRect(x, y, ww, 4); q.fillRect(x, y + hh - 5, ww, 5); }
  }
};

interface Look { wall: Facade; kind: 'balcony' | 'loggia' | 'plain' }
function looks(aniso: number): Look[] {
  const joints = (c: Ctx, W: number, H: number) => { c.fillStyle = 'rgba(70,60,50,0.25)'; for (let j = 1; j <= 4; j++) c.fillRect(0, j * H / 4 - 3, W, 3); };
  const fins = (c: Ctx, W: number, H: number) => { for (let i = 0; i < 4; i++) { c.fillStyle = '#f6f2ea'; c.fillRect(i * W / 4 - 12, 0, 24, H); c.fillStyle = 'rgba(60,50,44,0.4)'; c.fillRect(i * W / 4 + 12, 0, 5, H); } joints(c, W, H); };
  const tiles = (c: Ctx, W: number, H: number) => { for (let y = 0; y < H; y += 16) for (let x = 0; x < W; x += 16) { c.fillStyle = `rgba(90,76,62,${0.05 + 0.13 * vn(x * 0.37, y * 0.53)})`; c.fillRect(x, y, 15, 15); } joints(c, W, H); };
  return [
    { kind: 'balcony', wall: facade(aniso, 8101, 16, 12.8, [0xd9d3c8, 0xcfc0ab, 0xb9b8b4, 0xe2dccf], 1.1, rooms([0.10, 0.16, 0.80, 0.80], '#d8d4cc', 0.42, joints), 1024, 4) },
    { kind: 'loggia', wall: facade(aniso, 8102, 16, 12.8, [0xe4ddd0, 0xc9b79f, 0xd6cbbd], 1.1, rooms([0.18, 0.20, 0.64, 0.62], '#ece8e0', 0.36, fins), 1024, 4) },
    { kind: 'plain', wall: facade(aniso, 8103, 16, 12.8, [0xbfb4a4, 0xa9a49c, 0xc8ab8c], 1.0, rooms([0.16, 0.28, 0.68, 0.46], '#5a5650', 0.33, tiles), 1024, 4) },
  ];
}

/** One seafront block: `w` wide along the avenue, front wall at local z 0. */
function tower(k: CityKit, f: THREE.Matrix4, bays: number, floors: number, d: number, look: Look, tone: number, cafe: THREE.Material[]): void {
  const r = k.rng, w = bays * BAY, G = 4.6, H = G + floors * FLOOR, m = look.wall.mats[tone % look.wall.mats.length], shift = Math.floor(r.next() * 4), up = Math.floor(r.next() * 4);
  const wall = (len: number, h: number) => { const g = new THREE.PlaneGeometry(len, h), u = g.getAttribute('uv'); for (let i = 0; i < u.count; i++) u.setXY(i, (u.getX(i) * len) / 16 + shift / 4, (u.getY(i) * h) / 12.8 + up / 4); return g; };
  const h = H - G; k.put(m, wall(w, h), f, 0, G + h / 2, 0); for (const e of [-1, 1]) k.put(m, wall(d, h), f, e * w / 2, G + h / 2, -d / 2, e * Math.PI / 2); k.put(m, wall(w, h), f, 0, G + h / 2, -d, Math.PI);
  const stone = k.paint(look.kind === 'plain' ? 0x9d968a : 0xc9c2b6, 0.9), dark = k.paint(0x2a2a2c, 0.8), slab = k.paint(0xd2ccc0, 0.9), glass = k.paint(0x54676c, 0.35, 0.45), rail = k.paint(0x4a4a4c, 0.6, 0.4);
  // Ground floor: stone piers, a warm café or lobby behind glass, an awning over the pavement.
  k.put(stone, box(w, 0.7, d + 0.5), f, 0, G - 0.2, -d / 2 + 0.25); k.put(dark, box(w - 0.4, G, d - 2.4), f, 0, G / 2, -d / 2 - 0.6);
  for (let i = 0; i <= bays; i++) k.put(stone, box(0.7, G, 0.7), f, i * BAY - w / 2 + (i === 0 ? 0.35 : i === bays ? -0.35 : 0), G / 2, -0.35);
  for (let i = 0; i < bays; i++) { const g = new THREE.PlaneGeometry(BAY - 0.7, G - 0.6), u = g.getAttribute('uv'), q = Math.floor(r.next() * 4); for (let n = 0; n < u.count; n++) u.setX(n, (u.getX(n) + q) / 4); k.put(cafe[0], g, f, (i + 0.5) * BAY - w / 2, G / 2 - 0.2, -1.55, 0, false); }
  if (r.next() < 0.75) { const a = box(w * 0.7, 0.1, 2.6).rotateX(0.3); k.put(k.paint([0x7a2f26, 0x2f4a3e, 0xb9ab8e, 0x31445c][Math.floor(r.next() * 4)], 0.95), a, f, 0, G - 1.0, 1.3); }
  // Balconies with real depth, so the low sun throws their shadows down the wall.
  if (look.kind !== 'plain') for (let j = 0; j < floors; j++) for (let i = 0; i < bays; i++) {
    if (look.kind === 'loggia' && i % 2) continue; const x = (i + 0.5) * BAY - w / 2, y = G + j * FLOOR, z = look.kind === 'balcony' ? 1.6 : 1.1, bw = look.kind === 'balcony' ? BAY : BAY - 0.7;
    k.put(slab, box(bw, 0.18, z), f, x, y + 0.02, z / 2); k.put(look.kind === 'balcony' ? glass : slab, box(bw, 0.92, 0.07), f, x, y + 0.56, z - 0.05, 0, look.kind !== 'balcony'); if (look.kind === 'balcony') { k.put(rail, box(bw, 0.06, 0.1), f, x, y + 1.05, z - 0.05, 0, false); if (i) k.put(slab, box(0.12, FLOOR - 0.2, z - 0.2), f, x - BAY / 2, y + FLOOR / 2, z / 2 - 0.1); }
    if (r.next() < 0.22) k.put(k.paint(0x35502a, 0.95), new THREE.IcosahedronGeometry(0.42, 1).scale(1.5, 1, 0.7), f, x + (r.next() - 0.5) * 2, y + 1.0, z - 0.4, 0, false);
  } else for (let j = 0; j < floors; j++) for (let i = 0; i < bays; i++) if (r.next() < 0.3) k.put(k.paint(0xb8b4ac, 0.9), box(0.8, 0.5, 0.45), f, (i + 0.5) * BAY - w / 2 + 1, G + j * FLOOR + 0.55, 0.22, 0, false);
  // Roof: parapet, set-back penthouse, lift house, tanks and aerials.
  for (const [a, b, x, z] of [[w + 0.4, 0.35, 0, 0], [w + 0.4, 0.35, 0, -d], [0.35, d, w / 2, -d / 2], [0.35, d, -w / 2, -d / 2]]) k.put(slab, box(a, 1.1, b), f, x, H + 0.55, z);
  k.put(stone, box(w, 0.2, d), f, 0, H + 0.05, -d / 2, 0, false); if (floors > 7) { k.put(m, wall(w * 0.62, 3.1), f, 0, H + 1.6, -4); k.put(stone, box(w * 0.62, 3, d * 0.5), f, 0, H + 1.55, -4.05 - d * 0.25); k.put(slab, box(w * 0.68, 0.22, d * 0.58), f, 0, H + 3.2, -3.6 - d * 0.25); }
  k.put(stone, box(4.4, 4.6, 4), f, w * 0.18, H + 2.3 + (floors > 7 ? 2 : 0), -d * 0.72); for (let i = 0; i < 2; i++) k.put(k.paint(0x7f8a90, 0.9), new THREE.CylinderGeometry(1, 1, 1.7, 12), f, -w * 0.3 + i * 2.5, H + 1.2, -d * 0.8); k.put(dark, box(0.07, 6, 0.07), f, w * 0.2, H + 7, -d * 0.7, 0, false);
}

/** The grand old hotel: white stucco, a taller centre, arched ground floor and heavy cornices. */
function palace(k: CityKit, f: THREE.Matrix4, look: Look, cafe: THREE.Material[]): void {
  const white = k.paint(0xe9e2d4, 0.9), roof = k.paint(0x8c5a44, 0.95), m = look.wall.mats[0];
  for (const [x, w, floors, z] of [[-24, 28, 5, -2], [0, 20, 7, 0], [24, 28, 5, -2]]) {
    const G = 5.4, h = floors * FLOOR, g = new THREE.PlaneGeometry(w, h), u = g.getAttribute('uv'); for (let i = 0; i < u.count; i++) u.setXY(i, (u.getX(i) * w) / 16, (u.getY(i) * h) / 12.8);
    k.put(m, g, f, x, G + h / 2, z); k.put(white, box(w - 0.1, G + h, 16), f, x, (G + h) / 2, z - 8.03);
    for (let y = G; y <= G + h + 0.1; y += FLOOR * (floors - 1) / (floors > 5 ? 3 : 2)) k.put(white, box(w + 1, 0.5, 1.2), f, x, y, z + 0.3);
    k.put(white, box(w + 1.6, 0.8, 18), f, x, G + h + 0.3, z - 8); for (let i = -w / 2; i <= w / 2; i += 1.1) k.put(white, new THREE.CylinderGeometry(0.13, 0.17, 1, 6), f, x + i, G + h + 1.2, z + 0.5, 0, false); k.put(white, box(w + 1, 0.2, 0.5), f, x, G + h + 1.8, z + 0.5);
    k.put(roof, new THREE.ConeGeometry(1, 3.4, 4, 1).rotateY(Math.PI / 4).scale(w * 0.62, 1, 9.5), f, x, G + h + 2.4, z - 8);
    for (let i = 0; i < w / 4; i++) { const X = x - w / 2 + 2 + i * 4, s = new THREE.Shape(); s.moveTo(-2, 0); s.lineTo(2, 0); s.lineTo(2, G); s.lineTo(-2, G); s.closePath(); const o = new THREE.Path(); o.moveTo(-1.35, 0.01); o.lineTo(1.35, 0.01); o.lineTo(1.35, 3); o.absarc(0, 3, 1.35, 0, Math.PI, false); o.closePath(); s.holes.push(o); k.put(white, new THREE.ExtrudeGeometry(s, { depth: 0.9, bevelEnabled: false, curveSegments: 10 }), f, X, 0, z + 0.1); const p = new THREE.PlaneGeometry(2.8, 4.5), q = p.getAttribute('uv'); for (let n = 0; n < q.count; n++) q.setX(n, (q.getX(n) + (i % 4)) / 4); k.put(cafe[0], p, f, X, 2.25, z + 0.06, 0, false); }
  }
}

/** Cafés, lobbies and shop windows glowing behind glass: four across. */
function cafes(aniso: number): Facade {
  return facade(aniso, 8104, 16, 4, [0xffffff], 1.5, (c, lit, r, W, H) => { c.fillStyle = '#3a342e'; c.fillRect(0, 0, W, H); const bw = W / 4;
    for (let i = 0; i < 4; i++) { const x = i * bw + 8, w = bw - 16, g = lit.createLinearGradient(0, 0, 0, H); g.addColorStop(0, '#ffcf8c'); g.addColorStop(0.35, '#9c6430'); g.addColorStop(1, '#2a180a'); lit.fillStyle = g; lit.fillRect(x, 14, w, H - 20); c.fillStyle = '#6a5038'; c.fillRect(x, 14, w, H - 20);
      for (let n = 0; n < 26; n++) { const v = r.next(), X = x + r.next() * w; lit.fillStyle = `rgba(${20 + v * 40},${10 + v * 22},${6 + v * 10},0.75)`; const h = 14 + r.next() * H * 0.38; lit.fillRect(X, H - 6 - h, 5 + r.next() * 20, h); } // bottles, chairs, people inside: dark against the light
      for (let n = 0; n < 5; n++) { const X = x + (n + 0.5) * w / 5, q = lit.createRadialGradient(X, 34, 1, X, 34, 16); q.addColorStop(0, '#fff2d0'); q.addColorStop(1, 'rgba(255,190,110,0)'); lit.fillStyle = q; lit.fillRect(X - 16, 18, 32, 32); }
      for (const q of [c, lit]) { q.fillStyle = q === c ? '#201c1a' : '#000'; for (let p = 0; p <= 3; p++) q.fillRect(x + (w - 6) * p / 3, 8, 6, H); q.fillRect(x, 8, w, 7); q.fillRect(x, H * 0.27, w, 5); } } }, 1024, 1);
}

/** The avenue on the land side of the beach straight from s0 to s1 (s0 may be negative), in two rows. `front(s)` = how far back the first row stands. */
export function seafront(k: CityKit, s0: number, s1: number, front: (s: number) => number): void {
  const L = k.track.length, r = k.rng, style = looks(k.aniso), cafe = [cafes(k.aniso).mat], at = (s: number, lat: number) => k.frame(((s % L) + L) % L, -1, lat); let grand = 0;
  for (let row = 0; row < 2; row++) for (let s = s0 + row * 9; s < s1;) {
    const big = row === 0 && grand === 0 && s > s0 + 60 && s < s0 + 220, bays = big ? 19 : 4 + Math.floor(r.next() * 5), w = bays * BAY, mid = s + w / 2, lat = front(mid) + row * 40 + r.next() * 2, d = 15 + r.next() * 3;
    if (mid + w / 2 > s1 + 6) break;
    const f = at(mid, lat), ok = [[-w / 2, 2], [w / 2, 2], [-w / 2, -d], [w / 2, -d], [0, 0]].every(([x, z]) => { const p = V(x, 0, z).applyMatrix4(f); return k.free(p.x, p.z, 1); }) && !k.footprints.some((o) => o.side === -1 && o.latMax > lat - 3 && [mid - w / 2, mid, mid + w / 2].some((q) => { const u = ((q % L) + L) % L; return o.s0 <= o.s1 ? u >= o.s0 - 2 && u <= o.s1 + 2 : u >= o.s0 - 2 || u <= o.s1 + 2; }));
    if (!ok) { s += 8; continue; }
    if (big) { grand = 1; palace(k, f, style[1], cafe); } else tower(k, f, bays, row ? 11 + Math.floor(r.next() * 6) : 7 + Math.floor(r.next() * 6), d, style[Math.floor(r.next() * 3)], Math.floor(r.next() * 4), cafe);
    s += w + (r.next() < 0.3 ? 5 : 1.2);
  }
}

const GNEISS: RockLook = { name: 'gneiss', dark: [0.150, 0.130, 0.128], light: [0.52, 0.455, 0.42], low: [0.014, 0.034, 0.012], high: [0.045, 0.085, 0.024] };
export interface Morro { x: number; z: number; r: number; h: number; lean: number; /** 1 = a steep bare dome, 0 = a wooded hill. */ steep: number }
/** Rio's mountains: fluted granite with hanging ledges, forest climbing from the foot and capping the top. Trees go into their own group. */
export function morros(k: CityKit, list: Morro[]): { rock: THREE.Group; trees: THREE.Group } {
  const rock = new THREE.Group(), bushes: THREE.Vector4[] = [], mat = rockMaterial(false, 1, GNEISS), r = k.rng, M = 150, N = 90;
  for (const { x, z, r: R, h, lean, steep } of list) {
    const pos: number[] = [], idx: number[] = [];
    for (let i = 0; i <= N; i++) for (let j = 0; j <= M; j++) { const t = i / N, a = (j / M) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a), n = fbm(c * 1.5 + x * 0.01, s * 1.5 + z * 0.01 + t * 0.9, 4) - 0.5, flute = Math.abs(fbm(c * 5.5 + x, s * 5.5 + t * 0.7, 3) - 0.5) * 2, ledge = fbm(c * 3 + 40, t * 13 + s * 3, 3) - 0.5;
      const dome = Math.pow(Math.max(0, 1 - Math.pow(t, 1.25 + steep * 1.35)), 0.62 - steep * 0.1), soft = Math.pow(1 - t, 0.72), foot = 0.75 * Math.max(0, 0.24 - t) ** 1.4 * 5, w = R * ((dome * steep + soft * (1 - steep)) * (1 + n * 0.55 + (flute - 0.3) * 0.13 * steep + ledge * 0.13) + foot * steep * (1 + n)), y = t * h * (1 + n * 0.22 * (1 - t));
      pos.push(x + c * w * 1.12 + lean * h * t * t, y - 4, z + s * w * 0.92); if (i < N && j < M) { const q = i * (M + 1) + j; idx.push(q, q + M + 1, q + 1, q + 1, q + M + 1, q + M + 2); } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals(); const nm = g.getAttribute('normal'); if (nm.getY(Math.floor(N * 0.8) * (M + 1) + 10) < 0) { for (let i = 0; i < idx.length; i += 3) { const q = idx[i]; idx[i] = idx[i + 1]; idx[i + 1] = q; } g.setIndex(idx); g.computeVertexNormals(); }
    const m = still(new THREE.Mesh(g, mat)); m.receiveShadow = true; m.name = 'morro'; rock.add(m);
    const nn = g.getAttribute('normal'); let left = Math.round(R * (steep > 0.5 ? 3.0 : 4.2)); for (let tries = 0; tries < 9000 && left > 0; tries++) { const i = Math.floor(r.next() ** (steep > 0.5 ? 1.7 : 1.15) * N), q = i * (M + 1) + Math.floor(r.next() * M), y = pos[q * 3 + 1], ny = nn.getY(q); if (y < 0 || ny < 0.36 + 0.18 * steep * (i > N * 0.3 ? 1 : 0) || k.distance(pos[q * 3], pos[q * 3 + 2]) < k.B + 6) continue; left--; bushes.push(new THREE.Vector4(pos[q * 3], y + 1.5, pos[q * 3 + 2], 5.5 + r.next() * 5)); }
  }
  return { rock, trees: still(jungle(k, [], bushes, () => 0, RIO_LEAF)) };
}

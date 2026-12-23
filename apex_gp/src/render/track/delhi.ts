import * as THREE from 'three';
import { createProjection, type TrackModel } from '../../sim/track/trackModel';
import { CityKit, facadeBox, train } from './cityKit';
import { trainCar } from './mumbai';
import { campusFacades, mural, prism, roof } from './delhiFacades';
import { buildCrowd, type Seat } from './crowd';
import MAP from './delhiMap.json';
import type { Footprint } from './scenery';
import { broadleafCrown, treeMaterials } from './trees';

/**
 * IIT Delhi campus, PROTOTYPE (visual only). Every building stands on its real OpenStreetMap outline
 * (© OpenStreetMap contributors, ODbL), nudged back where the racing road needs the room.
 * Built in detail: the main building with the Wind Tunnel and the café, Dogra Hall, the Central Library
 * with its footbridge over the road, Red Square with the Amul and Nescafe kiosks. Everything else is a plain block.
 * Map coordinates: x east, y north in metres; the world has z = -y.
 */

type Pt = [number, number];
interface MapBuilding { n: string; k: string; l: number | null; p: Pt[]; d: number }
interface MapArea { n: string; k: string; p: Pt[] }

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const box = (w: number, h: number, d: number) => new THREE.BoxGeometry(w, h, d);
const cyl = (r0: number, r1: number, h: number, n = 14) => new THREE.CylinderGeometry(r0, r1, h, n);
const I = new THREE.Matrix4();

/**
 * Real brand signs, by the owner's choice (2026-12-21). All of them are drawn here and nowhere else.
 * CrazyGames asks for original names only, so its build has made-up shops instead (owner, 2026-12-24):
 * these, the Bharti, Rajdhani and Delhi Metro signs below, and its own menu pictures (tools/worldtour/portal).
 */
const PORTAL = import.meta.env.MODE === 'crazygames';
const LOGOS = PORTAL ? {
  amul: { text: 'Milk Bar', bg: '#1d5c48', fg: '#ffffff' },
  ccd: { text: 'Campus Brew', bg: '#234a5e', fg: '#ffffff' },
  nescafe: { text: 'HOT CHAI', bg: '#c47a1c', fg: '#ffffff' },
  canara: { text: 'ATM  24 HOURS', bg: '#3d4550', fg: '#ffffff' },
} : {
  amul: { text: 'Amul', bg: '#d0202a', fg: '#ffffff' },
  ccd: { text: 'Café Coffee Day', bg: '#a5162a', fg: '#ffffff' },
  nescafe: { text: 'NESCAFÉ', bg: '#b3261e', fg: '#ffffff' },
  canara: { text: 'Canara Bank  ATM', bg: '#1f6fc0', fg: '#ffffff' },
};

/** A flat sign: lines of text on a coloured board, facing local +z. `font` holds `{px}` for the size. */
function board(k: CityKit, lines: string[], bg: string, fg: string, font: string, w: number, h: number): [THREE.Material, THREE.BufferGeometry] {
  const cv = document.createElement('canvas'); cv.width = 1024; cv.height = Math.max(64, Math.round(1024 * h / w));
  const c = cv.getContext('2d', { willReadFrequently: true });
  if (c) {
    c.fillStyle = bg; c.fillRect(0, 0, cv.width, cv.height); c.fillStyle = fg; c.textAlign = 'center'; c.textBaseline = 'middle';
    const px = Math.round(cv.height / lines.length * 0.7);
    lines.forEach((t, i) => { c.font = font.replace('{px}', `${px}px`); c.fillText(t, 512, cv.height / lines.length * (i + 0.53), 990); });
  }
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = k.aniso;
  return [new THREE.MeshStandardMaterial({ map: t, roughness: 0.7 }), new THREE.PlaneGeometry(w, h)];
}
/** Brushed-silver capitals on a charcoal board. */
function silver(k: CityKit, text: string, w: number, h: number): [THREE.Material, THREE.BufferGeometry] {
  const cv = document.createElement('canvas'); cv.width = 1024; cv.height = Math.round(1024 * h / w);
  const c = cv.getContext('2d', { willReadFrequently: true });
  if (c) {
    c.fillStyle = '#23272c'; c.fillRect(0, 0, 1024, cv.height);
    const g = c.createLinearGradient(0, cv.height * 0.1, 0, cv.height * 0.9); g.addColorStop(0, '#ffffff'); g.addColorStop(0.45, '#cfd6dc'); g.addColorStop(0.52, '#9aa4ad'); g.addColorStop(1, '#eef2f5');
    c.font = `bold ${Math.round(cv.height * 0.95)}px "Segoe UI", Arial, sans-serif`; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.fillStyle = '#0b0d0f'; c.fillText(text, 518, cv.height * 0.55, 970); c.fillStyle = g; c.fillText(text, 512, cv.height * 0.53, 970);
  }
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = k.aniso;
  return [new THREE.MeshStandardMaterial({ map: t, roughness: 0.45, metalness: 0.1, emissive: 0xffffff, emissiveMap: t, emissiveIntensity: 0.28 }), new THREE.PlaneGeometry(w, h)];
}
/** The institute's round seal, redrawn from the owner's photo (gear rim, two rings of lettering, inner gear and stupa); swap for the official file when there is one. */
function seal(k: CityKit, d: number): [THREE.Material, THREE.BufferGeometry] {
  const cv = document.createElement('canvas'); cv.width = cv.height = 512;
  const c = cv.getContext('2d', { willReadFrequently: true });
  if (c) {
    const ink = '#15171c', paper = '#f3efe6';
    c.fillStyle = paper; c.fillRect(0, 0, 512, 512); c.translate(256, 256);
    const disc = (r: number, f: string) => { c.fillStyle = f; c.beginPath(); c.arc(0, 0, r, 0, Math.PI * 2); c.fill(); };
    const teeth = (n: number, r: number, size: number) => { c.fillStyle = ink; for (let i = 0; i < n; i++) { c.beginPath(); c.arc(Math.cos(i / n * Math.PI * 2) * r, Math.sin(i / n * Math.PI * 2) * r, size, 0, Math.PI * 2); c.fill(); } };
    teeth(40, 240, 13); disc(236, ink); disc(222, paper);
    const arc = (text: string, r: number, px: number, from: number, to: number, inward: boolean) => {
      const Seg = (Intl as unknown as { Segmenter?: new (l: string, o: object) => { segment(t: string): Iterable<{ segment: string }> } }).Segmenter;
      const g = Seg ? [...new Seg('hi', { granularity: 'grapheme' }).segment(text)].map((x) => x.segment) : [...text];
      c.fillStyle = ink; c.font = `bold ${px}px "Nirmala UI", "Segoe UI", sans-serif`; c.textAlign = 'center'; c.textBaseline = 'middle';
      g.forEach((ch, i) => { const a = from + (to - from) * (i + 0.5) / g.length; c.save(); c.rotate(a); c.translate(0, inward ? r : -r); c.fillText(ch, 0, 0); c.restore(); });
    };
    arc('भारतीय प्रौद्योगिकी संस्थान दिल्ली', 193, 38, -1.15, 1.15, false);
    arc('INDIAN INSTITUTE OF TECHNOLOGY DELHI', 194, 30, 1.5, -1.5, true);
    teeth(14, 146, 13); disc(142, ink); disc(126, paper);
    c.strokeStyle = ink; c.lineWidth = 5; for (const r of [86, 46]) { c.beginPath(); c.arc(0, -22, r, 0, Math.PI * 2); c.stroke(); }
    c.fillStyle = paper; c.beginPath(); c.moveTo(-28, -8); c.lineTo(28, -8); c.lineTo(88, 104); c.quadraticCurveTo(0, 150, -88, 104); c.closePath(); c.fill(); c.lineWidth = 7; c.stroke();
    c.beginPath(); c.arc(0, -22, 24, Math.PI, 0); c.closePath(); c.fillStyle = ink; c.fill(); for (const x of [-40, 0, 40]) { c.beginPath(); c.arc(x, 74, 13, 0, Math.PI * 2); c.fill(); }
  }
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = k.aniso;
  return [new THREE.MeshStandardMaterial({ map: t, roughness: 0.6 }), new THREE.CircleGeometry(d / 2, 40)];
}
/** Lettering fixed straight to a wall: only the letters are drawn. */
function letters(k: CityKit, lines: string[], fg: string, w: number, h: number): [THREE.Material, THREE.BufferGeometry] {
  const cv = document.createElement('canvas'); cv.width = 2048; cv.height = Math.round(2048 * h / w);
  const c = cv.getContext('2d', { willReadFrequently: true });
  if (c) { c.fillStyle = fg; c.textAlign = 'center'; c.textBaseline = 'middle'; lines.forEach((t, i) => { c.font = `bold ${Math.round(cv.height / lines.length * 0.78)}px "Nirmala UI", "Segoe UI", sans-serif`; c.fillText(t, 1024, cv.height / lines.length * (i + 0.53), 2000); }); }
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = k.aniso;
  return [new THREE.MeshStandardMaterial({ map: t, alphaTest: 0.35, roughness: 0.6 }), new THREE.PlaneGeometry(w, h)];
}
/** A royal palm's crown: drooping fronds round one point, seen from both sides. */
function palmCrown(): THREE.BufferGeometry {
  const pos: number[] = [], N = 13;
  for (let i = 0; i < N; i++) {
    const a = i / N * Math.PI * 2 + (i % 2) * 0.2, up = i % 2 ? 1.5 : 0.6, L = 3.6, at = (t: number, e: number) => { const r = L * t, w = 0.55 * Math.sin(Math.PI * Math.min(1, t * 0.85 + 0.12)) * e; return [Math.cos(a) * r - Math.sin(a) * w, up * t * 1.6 - 3.1 * t * t - Math.abs(e) * 0.22, Math.sin(a) * r + Math.cos(a) * w]; };
    for (let j = 0; j < 5; j++) for (const e of [-1, 1]) { const p = at(j / 5, 0), q = at((j + 1) / 5, 0), u = at(j / 5, e), v = at((j + 1) / 5, e); pos.push(...p, ...q, ...v, ...p, ...v, ...u, ...p, ...v, ...q, ...p, ...u, ...v); }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(new Array(pos.length / 3 * 2).fill(0), 2));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(pos.map((_, i) => i % 3 === 1 ? 0.8 : pos[i] * 0.16), 3)); return g;
}
const LOGOS_FONT = { amul: 'italic bold {px} Georgia, serif', ccd: 'bold {px} "Segoe UI", sans-serif', nescafe: 'bold {px} "Segoe UI", sans-serif', canara: 'bold {px} "Segoe UI", sans-serif' };
const logo = (k: CityKit, l: keyof typeof LOGOS, w: number, h: number) => board(k, [LOGOS[l].text], LOGOS[l].bg, LOGOS[l].fg, LOGOS_FONT[l], w, h);

/** Sandstone cladding: pink-buff slabs in uneven shades, textured in metres. */
function sandstone(k: CityKit, base: [number, number, number]): THREE.MeshStandardMaterial {
  const cv = document.createElement('canvas'); cv.width = cv.height = 512;
  const c = cv.getContext('2d', { willReadFrequently: true });
  if (c) for (let y = 0; y < 8; y++) for (let x = -1; x < 5; x++) {
    const v = 0.86 + k.rng.next() * 0.2, w = (k.rng.next() - 0.5) * 14, X = x * 104 + (y % 2) * 52;
    c.fillStyle = `rgb(${base[0] * v + w},${base[1] * v},${base[2] * v - w})`; c.fillRect(X, y * 64, 103, 63);
  }
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(1 / 6.5, 1 / 6.4); t.anisotropy = k.aniso;
  return new THREE.MeshStandardMaterial({ map: t, roughness: 0.93, side: THREE.DoubleSide });
}

export function buildDelhi(track: TrackModel, footprints: Footprint[], aniso: number): THREE.Group {
  const k = new CityKit(track, footprints, aniso, 1961), B = k.B, rng = k.rng;
  k.hazyLights = true;
  /** Places are noted in metres from the first draft's start line on the ring road; this turns them into metres from the line at the main gate. */
  const from = (s: number) => s + 300 - track.def.startFinishS;
  const pr = createProjection();
  const lat = (p: Pt) => { track.project(p[0], p[1], pr); return pr.lateral; };
  const sAt = (p: Pt) => { track.project(p[0], p[1], pr); return pr.s; };
  const stone = sandstone(k, [205, 168, 136]), pinkStone = sandstone(k, [214, 160, 146]);
  const glass = k.paint(0x262f36, 0.9), pink = k.paint(0xd8a596, 0.95), white = k.paint(0xeeeae2, 0.85);
  const dark = k.paint(0x26231f, 0.95), yellow = k.paint(0xdcae3a, 0.85), red = k.paint(0xc8202a, 0.8), steel = k.paint(0x8d969c, 0.5, 0.6), concrete = k.paint(0xa8a196, 0.95);
  const { buildings, areas } = MAP as unknown as { buildings: MapBuilding[]; areas: MapArea[] };
  const named = (n: string) => buildings.find((b) => b.n === n)!.p;
  const centre = (p: Pt[]): Pt => [p.reduce((a, q) => a + q[0], 0) / p.length, p.reduce((a, q) => a + q[1], 0) / p.length];

  /** Split long edges, then push any point that is too close to the road back to `margin` from the centreline. */
  const clear = (poly: Pt[], margin: number): Pt[] => {
    const out: Pt[] = [];
    poly.forEach((a, i) => { const b = poly[(i + 1) % poly.length], n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 3)); for (let j = 0; j < n; j++) out.push([a[0] + (b[0] - a[0]) * j / n, a[1] + (b[1] - a[1]) * j / n]); });
    return out.map((p) => { const l = lat(p); if (Math.abs(l) >= margin) return p; const q = track.poseAt(pr.s, Math.sign(l || 1) * margin); return [q.x, q.y] as Pt; });
  };
  /** How close an outline comes to the road: 0 if the road runs inside it. */
  const gap = (poly: Pt[]): number => {
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity; for (const p of poly) { x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); y0 = Math.min(y0, p[1]); y1 = Math.max(y1, p[1]); }
    let best = Infinity;
    for (const q of line) {
      if (q[0] < x0 - 40 || q[0] > x1 + 40 || q[1] < y0 - 40 || q[1] > y1 + 40) continue;
      if (inside(q, poly)) return 0;
      for (let i = 0; i < poly.length; i++) { const a = poly[i], b = poly[(i + 1) % poly.length], dx = b[0] - a[0], dy = b[1] - a[1], t = Math.max(0, Math.min(1, ((q[0] - a[0]) * dx + (q[1] - a[1]) * dy) / (dx * dx + dy * dy || 1))); best = Math.min(best, Math.hypot(q[0] - a[0] - t * dx, q[1] - a[1] - t * dy)); }
    }
    return best;
  };
  /** An outline kept at least `margin` from the road: cleared if that works, else shrunk towards its middle; null if nothing fits. */
  const fit = (poly: Pt[], margin: number): Pt[] | null => {
    const c = clear(poly, margin); if (gap(c) >= margin - 0.5) return c;
    for (let f = 0.95; f > 0.3; f -= 0.05) { const s = scaled(poly, f); if (gap(s) >= margin - 0.5) return s; }
    return null;
  };
  /** A wall-and-roof block from an outline, `y0` to `y0 + h`. */
  const extrude = (mat: THREE.Material, poly: Pt[], h: number, y0 = 0, cast = true) => {
    const shape = new THREE.Shape(poly.map((p) => new THREE.Vector2(p[0], p[1])));
    k.put(mat, new THREE.ExtrudeGeometry(shape, { depth: h, bevelEnabled: false }).rotateX(-Math.PI / 2), I, 0, y0, 0, 0, cast);
  };
  const scaled = (poly: Pt[], f: number): Pt[] => { const c = centre(poly); return poly.map((p) => [c[0] + (p[0] - c[0]) * f, c[1] + (p[1] - c[1]) * f]); };
  const inside = (p: Pt, poly: Pt[]) => { let r = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const a = poly[i], b = poly[j]; if ((a[1] > p[1]) !== (b[1] > p[1]) && p[0] < (b[0] - a[0]) * (p[1] - a[1]) / (b[1] - a[1]) + a[0]) r = !r; } return r; };
  const solid: Pt[][] = [];
  /** Open views from the road to a sign or landmark: no tree is planted across them. */
  const views: [Pt, Pt, number][] = [];
  const inView = (x: number, y: number) => views.some(([a, b, w]) => { const dx = b[0] - a[0], dy = b[1] - a[1], t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy))); return Math.hypot(x - a[0] - t * dx, y - a[1] - t * dy) < w; });
  const planted: THREE.Matrix4[] = []; // trees set by hand
  const lively: { poly: Pt[]; hostel: boolean }[] = []; // buildings near the track that get paths, cycles and people
  // Stretches (lap position from, to, side) kept open so the driver sees what is behind: no trees, stalls or brick wall, and only a low hedge.
  const opens: [number, number, 1 | -1][] = [[650, 748, -1], [700, 925, 1], [830, 912, -1], [1128, 1186, 1]];
  const opened = (s: number, side: number) => opens.some(([a, b, o]) => o === side && s >= a && s <= b);
  const inOpen = (x: number, y: number) => { const l = lat([x, y]); return Math.abs(l) < B + 45 && opened(pr.s, Math.sign(l)); };
  const seats: Seat[] = [], walkers: Seat[] = [];
  // Cafe Coffee Day stands on the right just before the Wind Tunnel (owner's map, 2026-12-22).
  const cafeS = from(1075), cafeF = k.frame(cafeS, -1, B + 8.5);
  const crownPalm = palmCrown(), palmLeaf = k.paint(0x4c7d34, 0.9), palmTrunk = k.paint(0xb9b0a2, 0.95);
  const palm = (x: number, y: number, h = 9) => { k.put(palmTrunk, cyl(0.2, 0.36, h, 9), I, x, h / 2, -y); k.put(k.paint(0x7f9a4a, 0.9), cyl(0.17, 0.24, 1.3, 8), I, x, h + 0.5, -y, 0, false); k.put(palmLeaf, crownPalm, I, x, h + 1, -y, x * 7 + y); };
  const line: Pt[] = []; for (let s = 0; s < track.length; s += 3) { const q = track.poseAt(s, 0); line.push([q.x, q.y]); }

  /* ------------------------------------------------ every other building: a plain block on its real outline */
  const HOSPITAL_S = 883; // lap position of the IIT Hospital: change this one number to move it
  const HERO = new Set(['Mathematics Department', 'Admin Building', 'Academic Complex East', 'Student Activity Centre', 'Students Activity Center', 'Bharti School of Telecom Technology and Management', 'Main Building', 'Dogra Hall', 'Central Library', 'HPMC', 'Nescafe', 'Cafe Coffee Day']); // built by hand below
  const W = campusFacades(k.aniso), roofMat = k.paint(0x9d978c, 0.95), tank = k.paint(0x22262a, 0.8);
  for (const b of buildings) {
    if (HERO.has(b.n) || b.p.length < 3) continue;
    const c = centre(b.p); if (Math.abs(lat(c)) < B + 6) continue;
    // Leave out blocks the road would run through (both sides of the road inside one outline).
    if (line.some((q) => inside(q, b.p))) continue;
    const poly = fit(b.p, B + 2.5); if (!poly) continue;
    const hostel = b.k === 'hostel' || /Hostel|House|giri|Shivalik|Kumaon|Aravali|Karakoram|Nilgiri|Udaigiri|Girnar|Sahyadri|Satpura|Vindhyachal|Himadri|Kailash/.test(b.n);
    const floors = b.l ?? (hostel ? 6 : b.k === 'house' ? 2 : 3);
    // Older hostels in red brick with slit windows (owner, 2026-12-21: "any hostel"), the rest plastered.
    const oldBrick = hostel && !/Shivalik|Vindhyachal|Himadri|Kailash|Sahyadri/.test(b.n) && (b.n.length % 2 === 0 || b.n === '');
    const fac = /Dronagiri|Saptagiri/.test(b.n) ? W.brick : oldBrick ? W.slit : hostel ? W.plaster : b.k === 'house' ? W.house : W.academic;
    let tint = Math.floor(rng.next() * fac.mats.length); if (/Shivalik|Vindhyachal/.test(b.n)) tint = 1; else if (fac === W.plaster && tint === 1) tint = 0;
    const h = floors * 3.4;
    k.put(fac.mats[tint % fac.mats.length], prism(poly, h + 0.9, fac), I); if (b.d < 160) lively.push({ poly, hostel }); k.put(roofMat, roof(poly, h), I, 0, 0, 0, 0, false); solid.push(poly);
    // White stair towers at the corners of the brick and plastered hostels, a little taller than the rooms.
    if (hostel && b.d < 500) for (let i = 0; i < b.p.length && i < 10; i++) { const a = b.p[i], q = b.p[(i + 1) % b.p.length]; if (Math.hypot(q[0] - a[0], q[1] - a[1]) < 14 || Math.abs(lat(a)) < B + 6) continue; k.put(W.house.mats[2], facadeBox(4.5, h + 3, 4.5, W.house), I, a[0], (h + 3) / 2, -a[1]); }
    // Graffiti on the hostel's ground floor where it faces the road.
    if (hostel && b.d < 90) {
      let best = 0, bl = Infinity; for (let i = 0; i < poly.length; i++) { const a = poly[i], q = poly[(i + 1) % poly.length], m: Pt = [(a[0] + q[0]) / 2, (a[1] + q[1]) / 2], l = Math.abs(lat(m)); if (Math.hypot(q[0] - a[0], q[1] - a[1]) > 9 && l < bl) { bl = l; best = i; } }
      const a = poly[best], q = poly[(best + 1) % poly.length], len = Math.min(14, Math.hypot(q[0] - a[0], q[1] - a[1]) - 1), ang = Math.atan2(q[1] - a[1], q[0] - a[0]);
      const mx = (a[0] + q[0]) / 2, my = (a[1] + q[1]) / 2, ctr = centre(poly), nx = -(q[1] - a[1]), ny = q[0] - a[0], nl = Math.hypot(nx, ny), out = ((mx - ctr[0]) * nx + (my - ctr[1]) * ny) > 0 ? 1 : -1;
      const fm = new THREE.Matrix4().compose(V(mx + nx / nl * out * 0.12, 0, -(my + ny / nl * out * 0.12)), new THREE.Quaternion().setFromAxisAngle(V(0, 1, 0), ang + (out > 0 ? Math.PI : 0)), V(1, 1, 1));
      if (len > 6) k.put(new THREE.MeshStandardMaterial({ map: mural(b.p.length + Math.round(b.d)), roughness: 0.9 }), new THREE.PlaneGeometry(len, 3), fm, 0, 1.6, 0, 0, false);
    }
    // The hostel's name in big silver letters along the top of the wall the driver sees first.
    const name = /Dronagiri|Saptagiri|Satpura|Vindhyachal(?= Hostel)|Sahyadri|Shivalik|Himadri|Udaigiri|Girnar|Aravali|Karakoram|Nilgiri|Kumaon|Nalanda/.exec(b.n)?.[0];
    if (hostel && name && b.d < 200) {
      // The walls as built (the outline may have been pushed back from the road), short pieces in line joined up.
      const dir = (i: number) => { const a = poly[(i + poly.length) % poly.length], q = poly[(i + 1 + poly.length) % poly.length]; return Math.atan2(q[1] - a[1], q[0] - a[0]); };
      const walls = poly.filter((_, i) => Math.abs(Math.sin(dir(i) - dir(i - 1))) > 0.06);
      const mid = centre(poly), s0 = sAt(mid), eye = track.poseAt(s0 - 70, 0), eye2 = track.poseAt(s0 - 25, 0), turn = walls.reduce((t, a, i) => { const q = walls[(i + 1) % walls.length]; return t + a[0] * q[1] - q[0] * a[1]; }, 0) > 0 ? 1 : -1;
      let best: { m: Pt; n: Pt; len: number } | null = null, score = 0;
      walls.forEach((a, i) => {
        const q = walls[(i + 1) % walls.length], len = Math.hypot(q[0] - a[0], q[1] - a[1]); if (len < 3) return;
        const n: Pt = [(q[1] - a[1]) / len * turn, -(q[0] - a[0]) / len * turn], m: Pt = [(a[0] + q[0]) / 2, (a[1] + q[1]) / 2];
        if (Math.abs(lat(m)) < B + 2) return;
        const see = [eye, eye2].reduce((t, e) => { const dx = e.x - m[0], dy = e.y - m[1], d = Math.hypot(dx, dy); return t + Math.max(0, (dx * n[0] + dy * n[1]) / d) / (d + 30); }, 0) * Math.min(len, 20);
        if (see > score) { score = see; best = { m, n, len }; }
      });
      if (best) {
        const { m, n, len } = best as { m: Pt; n: Pt; len: number }, w = Math.max(15, Math.min(28, len)), hh = Math.min(4.4, w / name.length * 1.35);
        const [sm, sg] = silver(k, name.toUpperCase(), w, hh), sf = k.at(m[0] + n[0] * 2.4, -(m[1] + n[1] * 2.4), Math.atan2(n[1], n[0]) + Math.PI / 2);
        k.put(k.paint(0x23272c, 0.7), box(w + 0.6, hh + 0.5, 2.6), sf, 0, h - hh / 2 + 1.6, -1.1); k.put(sm, sg, sf, 0, h - hh / 2 + 1.6, 0.24, 0, false);
        const eye3 = track.poseAt(s0 - 48, 0); for (const e of [eye, eye2, eye3]) views.push([[e.x, e.y], m, 9]);
      }
    }
    // Water tanks on the hostel roofs.
    if (hostel && b.d < 400) { const c2 = centre(poly); for (let i = 0; i < 3; i++) k.put(tank, cyl(0.9, 0.9, 1.6, 10), I, c2[0] + (i - 1) * 3, h + 0.8, -c2[1] + 2); }
  }

  /* ------------------------------------------------ main building and the Wind Tunnel */
  {
    // The slab's axis runs from its north end (59, 37) to its south end (99, -69); the Wind Tunnel crosses it.
    const a: Pt = [59, 37], b: Pt = [99, -69], c: Pt = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]), ang = Math.atan2(b[1] - a[1], b[0] - a[0]), D = 21, f = k.at(c[0], -c[1], ang);
    const world = (x: number, z: number): Pt => { const v = V(x, 0, z).applyMatrix4(f); return [v.x, -v.z]; };
    const open = (x: number, z: number) => Math.abs(lat(world(x, z))) < B + 1.5; // the road passes here
    const G = 7.2, H = 8 * 4.1;
    // Ground floor: lobby walls where the road is not, columns along both faces (yellow below, white above).
    for (let x = -len / 2; x < len / 2 - 1; x += 4) if (!open(x + 2, 0) && !open(x + 2, D / 2 - 3) && !open(x + 2, -D / 2 + 3)) k.put(W.slab.mat, facadeBox(4, G, D - 6, W.slab), f, x + 2, G / 2, 0);
    for (let x = -len / 2 + 1; x <= len / 2 - 1; x += 6.3) for (const z of [-D / 2 + 1, D / 2 - 1]) if (!open(x, z)) { k.put(yellow, box(1.3, 3.2, 1.3), f, x, 1.6, z); k.put(white, box(1.3, G - 3.2, 1.3), f, x, 3.2 + (G - 3.2) / 2, z); }
    k.put(concrete, box(len, 0.6, D), f, 0, G - 0.3, 0); // the tunnel's ceiling
    // The slab: eight floors of windows behind full-height stone fins, blank stone at the ends, a stone crown.
    k.put(W.slab.mat, facadeBox(len - 2, H, D - 1, W.slab), f, 0, G + H / 2, 0);
    // The building's mark: tall pale fins from the first floor to the roof, one per window bay.
    const fin = k.paint(0xe9ddc6, 0.9), finSide = k.paint(0x8f8069, 0.95);
    for (let x = -len / 2 + 2; x < len / 2 - 1.5; x += 2.1) for (const e of [-1, 1]) { k.put(finSide, box(0.36, H, 1.4), f, x, G + H / 2, e * (D / 2 + 0.05)); k.put(fin, box(0.62, H, 0.3), f, x, G + H / 2, e * (D / 2 + 0.85)); }
    for (const e of [-1, 1]) { k.put(fin, box(2, H + 1.4, D + 1.6), f, e * (len / 2 - 1), G + H / 2 + 0.3, 0); for (let i = 0; i < 6; i++) for (const z of [-5.5, -2.5]) k.put(dark, box(0.2, 1.6, 1.7), f, e * (len / 2 + 0.03), G + 3 + i * 4.1, z, 0, false); } // plain ends with one column of paired windows
    k.put(fin, box(len + 1, 1.3, D + 2.4), f, 0, G + H + 0.6, 0); k.put(fin, box(len + 0.4, 0.9, D + 2.2), f, 0, G - 0.1, 0);
    // Two penthouses with slanted fins and the round water tank between them.
    for (const c0 of [-26, 24]) { k.put(W.slab.mat, facadeBox(26, 5, 13, W.slab), f, c0, G + H + 3.6, 0); k.put(fin, box(27, 0.6, 14), f, c0, G + H + 6.3, 0); for (let x = -12; x <= 12; x += 4) for (const e of [-1, 1]) k.put(fin, box(0.5, 6.4, 3).rotateX(e * 0.42), f, c0 + x, G + H + 4.2, e * 7.6); }
    k.put(fin, cyl(2.4, 2.4, 8, 20), f, 1, G + H + 5, 2);
    // Lights along the tunnel's ceiling.
    for (let x = -len / 2 + 6; x < len / 2 - 5; x += 6) for (const z of [-6, 0, 6]) if (open(x, z)) k.put(k.paint(0xfff0cc, 0.6, 0, 1.5), box(2.6, 0.12, 0.35), f, x, G - 0.68, z, 0, false);
    // India's flag on the roof.
    k.put(steel, cyl(0.08, 0.1, 9, 6), f, -6, G + H + 12, 0);
    ([[0xf08a2a, 15.8], [0xf4f4f0, 15], [0x2a8a3a, 14.2]] as const).forEach(([cl, y]) => k.put(k.paint(cl, 0.9), box(3.6, 0.8, 0.05), f, -4.1, G + H + y, 0, 0, false));
    solid.push([world(-len / 2, -D / 2), world(len / 2, -D / 2), world(len / 2, D / 2), world(-len / 2, D / 2)]);
    // Round planters by the tunnel mouths, as in the photo.
    for (const p of [[118, -14], [100, -50]] as Pt[]) if (Math.abs(lat(p)) > B + 4) { k.put(white, cyl(3.2, 3.2, 0.5, 24), I, p[0], 0.25, -p[1]); k.put(k.paint(0x4f7f34, 0.95), cyl(2.8, 2.8, 0.5, 24), I, p[0], 0.55, -p[1]); }
  }

  /* ------------------------------------------------ the logo building (Admin Building; owner's photos and map, 2026-12-22): on the left of the lane, name and seal towards the road */
  {
    const body = fit([[72, -45], [115, -26], [138, -81], [114, -90], [103, -95], [91, -100]], B + 3.5)! /* the map's outline also covers Dogra Hall; this is the part east of it */, H = 14, sandS = sandstone(k, [220, 199, 178]), trim = k.paint(0xe2cfbb, 0.92), louvre = k.paint(0x2c3a63, 0.6), step = k.paint(0xe3c3b1, 0.92);
    k.put(W.admin.mat, prism(body, H, W.admin), I); k.put(roofMat, roof(body, H - 0.4), I, 0, 0, 0, 0, false); k.put(trim, prism(scaled(body, 1.006), 0.7, W.house, H - 0.5), I, 0, 0, 0, 0, false); solid.push(body);
    // The name wall is the straight side along the lane. Local x runs with the cars, z towards the road.
    const a: Pt = [138, -81], b: Pt = [115, -26], L = Math.hypot(b[0] - a[0], b[1] - a[1]), n: Pt = [(b[1] - a[1]) / L, -(b[0] - a[0]) / L], m: Pt = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    // It is one straight block standing 1.6 m proud of the outline, which is cut into short pieces near the road.
    const f = k.at(m[0] + n[0] * 1.6, -(m[1] + n[1] * 1.6), Math.atan2(n[1], n[0]) + Math.PI / 2);
    k.put(W.admin.mat, facadeBox(46, H + 0.4, 5, W.admin), f, -6.5, (H + 0.4) / 2, -2.5); k.put(trim, box(46.6, 0.7, 5.6), f, -6.5, H + 0.6, -2.5);
    k.put(sandS, facadeBox(46.2, 9, 0.8, { ...W.admin, w: 1, h: 1 }), f, -6.5, 4.5, 0.35);
    const [nm, ng] = letters(k, ['भारतीय प्रौद्योगिकी संस्थान दिल्ली', 'INDIAN INSTITUTE OF TECHNOLOGY DELHI'], '#1c1a18', 27, 3); k.put(nm, ng, f, -7, 5.45, 0.8, 0, false);
    const [sm, sg] = seal(k, 2.1); k.put(steel, cyl(1.15, 1.15, 0.12, 28).rotateX(Math.PI / 2), f, -7, 8, 0.8, 0, false); k.put(sm, sg, f, -7, 8, 0.89, 0, false);
    k.put(louvre, box(20, 3.1, 0.2), f, -7, 1.95, 0.85, 0, false); for (let x = -17; x <= 3.01; x += 1) k.put(trim, box(0.09, 3.1, 0.12), f, x, 1.95, 1, 0, false); k.put(trim, box(20.6, 0.25, 0.5), f, -7, 3.6, 0.95, 0, false);
    // The outside staircase to the first-floor door, right of the name.
    k.put(dark, box(1.8, 2.6, 0.2), f, 13, 5.9, 0.85, 0, false); k.put(step, box(5, 0.5, 4), f, 13, 4.3, 2.4); k.put(step, box(5, 1.2, 0.3), f, 13, 5.1, 4.3); k.put(step, box(0.5, 4.2, 3.4), f, 15.2, 2.1, 2.4);
    for (let i = 0; i < 10; i++) k.put(step, box(0.75, 0.45 + i * 0.43, 2.4), f, 3.4 + i * 0.75, (0.45 + i * 0.43) / 2, 3); k.put(step, box(8.8, 0.9, 0.25).rotateZ(0.51), f, 7, 3.2, 4.3);
    // The lawn in front: hedge with a yellow top, rubble planter with white flowers, palms, the 60-years sign.
    const lawn: Pt[] = [], out: Pt[] = []; for (let s = from(990); s <= from(1034); s += 4) { const q = track.poseAt(s, B + 2); lawn.push([q.x, q.y]); const t = (q.x - m[0]) * n[0] + (q.y - m[1]) * n[1]; out.unshift([q.x - n[0] * (t - 0.6), q.y - n[1] * (t - 0.6)]); }
    lawn.push(...out); k.put(k.paint(0x6aa53f, 0.95), roof(lawn, 0.05), I, 0, 0, 0, 0, false); solid.push(lawn);
    const hedgeG = k.paint(0x47702e, 0.95), top = k.paint(0xb3bd3c, 0.95), bloom = k.paint(0xf4f1ea, 0.9), rubble = sandstone(k, [132, 118, 100]);
    for (let s = from(992); s < from(1034); s += 2) { const h = k.frame(s, 1, B + 2.8); k.put(hedgeG, box(2.1, 0.6, 0.8), h, 0, 0.3, 0, 0, false); k.put(top, box(2.1, 0.14, 0.85), h, 0, 0.66, 0, 0, false); }
    k.put(rubble, facadeBox(26, 0.7, 0.5, { ...W.admin, w: 0.5, h: 0.5 }), f, -7, 0.35, 4.4); for (let i = 0; i < 40; i++) k.put(i % 3 ? bloom : hedgeG, new THREE.IcosahedronGeometry(0.3, 0), f, -19.5 + i * 0.64, 0.8, 3.9 + rng.next() * 0.4, 0, false);
    const spot = (x: number, z: number): Pt => { const p = V(x, 0, z).applyMatrix4(f); return [p.x, -p.z]; };
    for (const [x, z, h] of [[-24, 5, 9], [18.5, 5.4, 10], [-21.5, 1.8, 7]] as const) { const q = spot(x, z); if (Math.abs(lat(q)) > B + 2) palm(q[0], q[1], h); }
    { const [gm, gg] = board(k, ['60', 'IIT DELHI'], '#f3f1ea', '#23307a', 'bold {px} "Segoe UI", sans-serif', 2.6, 2.2); k.put(concrete, box(3.8, 0.4, 1.1), f, 9, 0.2, 5.6); k.put(white, box(2.8, 2.3, 0.2), f, 9.4, 1.55, 5.6); k.put(gm, gg, f, 9.4, 1.55, 5.72, 0, false); k.put(k.paint(0x1f8a5b, 0.7), new THREE.OctahedronGeometry(0.95).scale(1, 1.3, 0.25), f, 7.5, 1.6, 5.6); }
    for (const [s, x] of [[960, -7], [975, -14], [985, 0], [1000, -7], [1010, 2]]) { const e = track.poseAt(from(s), 0), t = spot(x, 0); views.push([[e.x, e.y], t, 9]); }
  }

  /* ------------------------------------------------ the Biotech garden on the right of the turn (Bio-Tech Lawns on the map) */
  {
    const raw = areas.find((a) => a.n === 'Bio-Tech Lawns')!.p, lawn = clear(raw, B + 2), c = centre(lawn), grass = k.paint(0x67a63d, 0.95), hedgeG = k.paint(0x3f7030, 0.95), soil = k.paint(0x7a5237, 0.95);
    k.put(grass, roof(lawn, 0.045), I, 0, 0, 0, 0, false); solid.push(lawn);
    const inner = (p: Pt, d: number) => inside(p, lawn) && Math.abs(lat(p)) > B + d;
    const petals = [0xe23b2e, 0xf4b41c, 0xef6fae, 0xffffff, 0x8a4fc0, 0xf27a1f].map((x) => k.paint(x, 0.9)), petal = new THREE.IcosahedronGeometry(0.26, 0);
    // Garden paths crossing in a round bed, a clipped hedge and a flower border along the road.
    const ax = Math.atan2(31, 80), P = k.paint(0xcbbfa9, 0.95), g0 = k.at(c[0], -c[1], ax);
    k.put(P, box(64, 0.05, 2.4), g0, 0, 0.07, 0, 0, false); k.put(P, box(2.4, 0.05, 56), g0, 0, 0.075, 0, 0, false); k.put(P, new THREE.RingGeometry(6.5, 9, 40).rotateX(-Math.PI / 2), g0, 0, 0.11, 0, 0, false);
    const bed = (p: Pt, r: number, mix: number) => { k.put(soil, cyl(r, r + 0.2, 0.3, 24), I, p[0], 0.15, -p[1], 0, false); k.put(hedgeG, new THREE.TorusGeometry(r, 0.24, 6, 28).rotateX(Math.PI / 2), I, p[0], 0.32, -p[1], 0, false); for (let i = 0, nF = Math.round(r * r * 5); i < nF; i++) { const q = Math.sqrt((i + 0.5) / nF) * (r - 0.3), a = i * 2.4; k.put(petals[(Math.floor(q / r * 3) + mix) % 6], petal, I, p[0] + Math.cos(a) * q, 0.45, -p[1] + Math.sin(a) * q, 0, false); } };
    bed(c, 4.6, 0);
    for (let i = 0; i < 8; i++) { const w = V(-28 + (i % 4) * 18.6, 0, i < 4 ? -15 : 15).applyMatrix4(g0), p: Pt = [w.x, -w.z]; if (inner(p, 5)) bed(p, 2.3, i); }
    for (let s = from(872); s < from(1042); s += 1.1) {
      const e = track.poseAt(s, -(B + 2.8)); if (!inside([e.x, e.y], lawn)) continue; const f = k.frame(s, -1, B + 2.8);
      k.put(hedgeG, box(1.2, 0.5, 0.7), f, 0, 0.25, 0, 0, false); for (let j = 0; j < 2; j++) k.put(petals[Math.floor(s / 7) % 6], petal, f, j * 0.5 - 0.25, 0.42, -0.85 - j * 0.45, 0, false);
    }
    // Garden trees, palms, benches with students, and its name at both sides of the corner.
    for (let i = 0; i < 26; i++) { const w = V(-36 + rng.next() * 72, 0, -34 + rng.next() * 68).applyMatrix4(g0), p: Pt = [w.x, -w.z]; if (!inner(p, 12) || Math.hypot(p[0] - c[0], p[1] - c[1]) < 13) continue; if (i % 4 === 0) palm(p[0], p[1], 7 + rng.next() * 3); else { const h = 0.5 + rng.next() * 0.35; planted.push(new THREE.Matrix4().compose(V(p[0], 0, -p[1]), new THREE.Quaternion().setFromAxisAngle(V(0, 1, 0), rng.next() * 6), V(h * 1.2, h, h * 1.2))); } }
    for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2, x = Math.cos(a) * 10.2, z = Math.sin(a) * 10.2; k.put(concrete, box(2, 0.12, 0.5), g0, x, 0.45, z, Math.PI / 2 - a); k.put(concrete, box(1.6, 0.4, 0.3), g0, x, 0.2, z, Math.PI / 2 - a, false); for (const e of [-0.45, 0.45]) if (rng.next() < 0.7) { const w = V(x - Math.sin(a) * e, 0, z + Math.cos(a) * e).applyMatrix4(g0); seats.push({ x: w.x, z: w.z, y: 0.05, facing: 0, light: 1 }); } }
    for (let i = 0; i < 14; i++) { const w = V(-24 + rng.next() * 48, 0, -20 + rng.next() * 40).applyMatrix4(g0); if (inner([w.x, -w.z], 4)) (i % 3 ? walkers : seats).push({ x: w.x, z: w.z, y: i % 3 ? 0 : -0.35, facing: 0, light: 1 }); }
    const sign = (s: number, turn: number) => { const f = k.frame(from(s), -1, B + 5), [bm, bg] = board(k, ['जैव प्रौद्योगिकी उद्यान', 'BIOTECH GARDEN'], '#2f6b34', '#fdf8e6', 'bold {px} "Nirmala UI", "Segoe UI", sans-serif', 6, 1.7); k.put(concrete, box(6.4, 2.5, 0.35).rotateY(turn), f, 0, 1.25, 0); k.put(bm, bg.translate(0, 0, 0.2).rotateY(turn), f, 0, 1.5, 0, 0, false); };
    sign(915, 0.9); sign(1012, 0.9);
    for (const s of [860, 885, 910]) { const e = track.poseAt(from(s), 0); views.push([[e.x, e.y], c, 9]); }
  }

  /* ------------------------------------------------ Cafe Coffee Day, before the tunnel: glass cafe, terrace with umbrellas, students studying */
  {
    const f = cafeF, W2 = 9, brown = k.paint(0x4a2c20, 0.85), wood = k.paint(0x9a6a42, 0.9), ccd = k.paint(new THREE.Color(LOGOS.ccd.bg).getHex(), 0.7), glow = k.paint(0xffe0ae, 0.8, 0, 0.95), pane = k.paint(0x27343a, 0.25, 0.2), chair = k.paint(0x7a1522, 0.85), cream = k.paint(0xf3e9d8, 0.9);
    // Back and side walls lit warm inside, a counter with the menu, a slim-framed glass front left mostly open, the red roof band.
    k.put(brown, box(W2 * 2, 0.15, 8), f, 0, 0.08, -4, 0, false); k.put(cream, box(W2 * 2, 4.2, 0.3), f, 0, 2.1, -8); k.put(glow, box(W2 * 2 - 0.6, 3.4, 0.1), f, 0, 2.2, -7.8, 0, false);
    for (const e of [-1, 1]) k.put(pane, box(0.2, 4.2, 8), f, e * W2, 2.1, -4);
    k.put(wood, box(8, 1.1, 0.9), f, 0, 0.6, -6.3); for (let i = 0; i < 4; i++) k.put(dark, box(1.8, 1, 0.08), f, -3 + i * 2, 3, -7.7, 0, false); for (const x of [-2.6, -1.2, 2.4]) k.put(steel, box(0.8, 0.6, 0.6), f, x, 1.45, -6.3, 0, false);
    for (let x = -W2; x <= W2 + 0.01; x += 3) k.put(brown, box(0.18, 4.2, 0.18), f, x, 2.1, 0);
    k.put(ccd, box(W2 * 2 + 1.4, 1.9, 9.4), f, 0, 5.1, -3.9); k.put(brown, box(W2 * 2 + 2, 0.25, 10.4), f, 0, 6.15, -3.8);
    const [lm, lg] = logo(k, 'ccd', 11, 1.7); k.put(lm, lg, f, 1.6, 5.1, 0.84, 0, false); k.put(lm, lg.clone().scale(0.6, 0.8, 1).rotateY(-Math.PI / 2), f, -W2 - 0.74, 5.1, -3.9, 0, false); k.put(lm, lg.clone().scale(0.6, 0.8, 1).rotateY(Math.PI / 2), f, W2 + 0.74, 5.1, -3.9, 0, false);
    // The white speech-mark badge beside the name.
    k.put(white, box(1.5, 1.2, 0.1), f, -5.4, 5.2, 0.86, 0, false); k.put(white, new THREE.ConeGeometry(0.3, 0.6, 3).rotateZ(Math.PI), f, -5.7, 4.4, 0.86, 0, false); { const [qm, qg] = board(k, [PORTAL ? 'CB' : 'CCD'], '#ffffff', LOGOS.ccd.bg, 'bold {px} "Segoe UI", sans-serif', 1.3, 0.8); k.put(qm, qg, f, -5.4, 5.2, 0.93, 0, false); }
    // Terrace: decking, tables with books and laptops, red umbrellas over every second one.
    k.put(wood, box(W2 * 2 + 5, 0.1, 5.8), f, 0, 0.05, 3.1, 0, false);
    const tableAt = (x: number, z: number, shade: boolean, i: number) => {
      k.put(cream, cyl(0.62, 0.62, 0.07, 14), f, x, 0.78, z, 0, false); k.put(steel, cyl(0.05, 0.05, 0.75, 6), f, x, 0.38, z, 0, false);
      if (shade) { k.put(steel, cyl(0.04, 0.04, 2.7, 6), f, x, 1.4, z, 0, false); k.put(i % 2 ? cream : ccd, new THREE.ConeGeometry(1.75, 0.65, 8), f, x, 2.85, z); }
      // An open laptop on some tables, open books and a cup on the others.
      if (i % 2) { k.put(steel, box(0.42, 0.03, 0.3), f, x + 0.12, 0.83, z, 0.3, false); k.put(dark, box(0.42, 0.3, 0.03), f, x + 0.12, 0.98, z - 0.15, 0, false); } else for (const e of [-0.13, 0.13]) k.put(white, box(0.25, 0.04, 0.34), f, x + e, 0.83, z + 0.05, 0, false);
      k.put(ccd, cyl(0.06, 0.05, 0.13, 8), f, x - 0.35, 0.87, z + 0.1, 0, false);
      for (const [dx, dz] of [[-1, 0.1], [1, -0.1], [0.1, -0.95]]) { k.put(chair, box(0.46, 0.06, 0.46), f, x + dx, 0.45, z + dz, 0, false); k.put(chair, box(0.46, 0.5, 0.05), f, x + dx * 1.2, 0.75, z + dz * 1.2, dx ? Math.PI / 2 : 0, false); k.put(steel, box(0.3, 0.42, 0.3), f, x + dx, 0.22, z + dz, 0, false); if (rng.next() < 0.82) { const p = V(x + dx, 0, z + dz).applyMatrix4(f); seats.push({ x: p.x, z: p.z, y: 0.08, facing: 0, light: 1 }); } }
    };
    for (let i = 0; i < 6; i++) tableAt(-9.5 + i * 3.8, 1.9 + (i % 2) * 2, true, i); for (let i = 0; i < 4; i++) tableAt(-6.6 + i * 4.4, -2.6, false, i + 1);
    for (const x of [-1.5, 0.2, 1.6]) { const p = V(x, 0, -5.2).applyMatrix4(f); walkers.push({ x: p.x, z: p.z, y: 0.1, facing: 0, light: 0.9 }); }
    for (let i = 0; i < 6; i++) k.put(k.paint(0x4f8a35, 0.95), new THREE.IcosahedronGeometry(0.5, 1), f, i < 3 ? -11 : 11, 0.75, 0.6 + (i % 3) * 2, 0, false);
    const corner = (x: number, z: number): Pt => { const p = V(x, 0, z).applyMatrix4(f); return [p.x, -p.z]; };
    solid.push([corner(-12.5, -9), corner(12.5, -9), corner(12.5, 6.3), corner(-12.5, 6.3)]);
    for (const s of [1015, 1030, 1045, 1060]) { const e = track.poseAt(from(s), 0); for (const x of [-7, 7]) views.push([[e.x, e.y], corner(x, 0), 7]); }
  }

  /* ------------------------------------------------ Dogra Hall (owner's photos 10 and 11): sandstone body with two window strips, the great roof sweeping up to a point at the library-road corner */
  {
    const body: Pt[] = [[44, -59], [67, -51.5], [86, -101], [54, -113]], H = 11.2, c = centre(body), under = k.paint(0x9a9183, 0.95), rib = k.paint(0xc9bda9, 0.95), pinkWall = sandstone(k, [226, 190, 168]);
    k.put(W.admin.mat, prism(body, H, W.admin), I); k.put(roofMat, roof(body, H), I, 0, 0, 0, 0, false); k.put(pink, prism(scaled(body, 1.012), 0.9, W.house, H - 0.5), I, 0, 0, 0, 0, false); solid.push(body);
    // Roof corners: low along the lane, highest over the south-west corner.
    const eaves = scaled(body, 1.13), top = [15.5, 14, 16, 35], R = eaves.map((q, i) => V(q[0], top[i], -q[1]));
    /** Roof height over a point: two flat sheets folded along the line between the north-west and south-east corners. */
    const roofY = (q: Pt): number => {
      const [a, b, d] = [R[0], R[2], (q[0] - R[0].x) * (-R[2].z + R[0].z) - (q[1] + R[0].z) * (R[2].x - R[0].x) > 0 ? R[3] : R[1]], at = (o: THREE.Vector3) => { const den = (b.z - d.z) * (a.x - d.x) + (d.x - b.x) * (a.z - d.z), l1 = ((b.z - d.z) * (o.x - d.x) + (d.x - b.x) * (o.z - d.z)) / den, l2 = ((d.z - a.z) * (o.x - d.x) + (a.x - d.x) * (o.z - d.z)) / den; return l1 * a.y + l2 * b.y + (1 - l1 - l2) * d.y; };
      return at(V(q[0], 0, -q[1]));
    };
    const sheet = (idx: number[], dy: number, mat: THREE.Material) => { const g = new THREE.BufferGeometry().setFromPoints(idx.map((i) => V(R[i].x, R[i].y + dy, R[i].z))); g.setAttribute('uv', new THREE.Float32BufferAttribute(new Array(idx.length * 2).fill(0), 2)); g.computeVertexNormals(); k.put(mat, g, I); };
    sheet([0, 2, 1, 0, 3, 2], 0.5, k.paint(0x77716a, 0.95)); sheet([0, 1, 2, 0, 2, 3], 0.5, k.paint(0x77716a, 0.95)); sheet([0, 1, 2, 0, 2, 3], -0.5, under); sheet([0, 2, 1, 0, 3, 2], -0.5, under);
    for (let i = 0; i < 4; i++) k.rod(rib, I, R[i], R[(i + 1) % 4], 0.62, 6);
    // Ribs crossing under the raised half.
    for (let i = 1; i < 9; i++) { const t = i / 9, dn = (v: THREE.Vector3) => v.setY(v.y - 0.75); k.rod(rib, I, dn(R[0].clone().lerp(R[3], t)), dn(R[0].clone().lerp(R[2], t)), 0.24, 4); k.rod(rib, I, dn(R[2].clone().lerp(R[3], t)), dn(R[2].clone().lerp(R[0], t)), 0.24, 4); }
    // The hall under it, set back, with its wall running up to the roof and struts along the edge.
    const hall = scaled(body, 0.86), pos: number[] = [], uv: number[] = [];
    for (let e = 0; e < 4; e++) for (let i = 0; i < 10; i++) {
      const P = (t: number): Pt => [hall[e][0] + (hall[(e + 1) % 4][0] - hall[e][0]) * t, hall[e][1] + (hall[(e + 1) % 4][1] - hall[e][1]) * t], a = P(i / 10), b = P((i + 1) / 10), ya = roofY(a) - 0.5, yb = roofY(b) - 0.5, L = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const quad = [[a[0], H, -a[1], i * L, 0], [b[0], H, -b[1], (i + 1) * L, 0], [b[0], yb, -b[1], (i + 1) * L, yb - H], [a[0], ya, -a[1], i * L, ya - H]];
      for (const q of [0, 1, 2, 0, 2, 3, 0, 2, 1, 0, 3, 2]) { pos.push(quad[q][0], quad[q][1], quad[q][2]); uv.push(quad[q][3], quad[q][4]); }
      const o: Pt = [c[0] + (a[0] - c[0]) * 1.12, c[1] + (a[1] - c[1]) * 1.12]; if (i % 2 === 0) k.rod(rib, I, V(o[0], H, -o[1]), V(o[0], roofY(o) - 0.6, -o[1]), 0.32, 6);
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.computeVertexNormals(); k.put(pinkWall, g, I);
    // Its name on the lane corner, on both walls the driver faces.
    for (const [a, b, t] of [[body[1], body[0], 0.62], [body[0], body[3], 0.2]] as [Pt, Pt, number][]) {
      const L = Math.hypot(b[0] - a[0], b[1] - a[1]), ux = (b[0] - a[0]) / L, uy = (b[1] - a[1]) / L, f = k.at(a[0] + (b[0] - a[0]) * t, -(a[1] + (b[1] - a[1]) * t), Math.atan2(uy, ux)), [nm, ng] = letters(k, ['डोगरा हॉल  DOGRA HALL'], '#1c1a18', 11, 1.2);
      k.put(nm, ng, f, 0, 7.9, 0.14, 0, false);
    }
    // The stacked pink landings beside the bridge.
    const d = centre(named('Dogra Hall')), l = centre(named('Central Library')), bs = sAt([(l[0] + d[0]) / 2, (l[1] + d[1]) / 2]), fr = k.frame(bs, 1, B + 5);
    for (let i = 0; i < 3; i++) { const y = 3.1 + i * 3.3; k.put(pink, box(11 - i, 0.4, 4.4), fr, -1, y, -1); k.put(pink, box(11 - i, 1.1, 0.25), fr, -1, y + 0.7, 1.1); for (const e of [-1, 1]) k.put(pink, box(0.25, 1.1, 4.4), fr, -1 + e * (5.4 - i / 2), y + 0.7, -1); }
    for (const x of [-5.4, 3.4]) k.put(pink, box(0.7, 10, 0.9), fr, x, 5, -1.8);
    const [am, ag] = logo(k, 'canara', 3.4, 0.8); k.put(am, ag, fr, -1, 2.3, 1.26, 0, false);
    // Keep trees out of the way from the tunnel to the bridge.
    for (const s of [1125, 1140, 1155, 1165, 1175, 1185, 1200, 1215]) { const e = track.poseAt(from(s), 0); for (const q of [body[0], c, body[3]]) views.push([[e.x, e.y], q, 8]); }
  }

  /* ------------------------------------------------ Central Library, its stepped pink balconies and the footbridge */
  {
    const raw = named('Central Library'), body = fit(raw, B + 6)!;
    extrude(stone, body, 7); extrude(glass, scaled(body, 0.9), 16);
    [1, 0.94, 0.86].forEach((f, i) => { extrude(pinkStone, scaled(body, f), 2.4, 7 + i * 3); extrude(glass, scaled(body, f - 0.05), 0.6, 9.4 + i * 3, false); });
    solid.push(body);
    // The bridge from the library to Dogra Hall, over the road: pink deck, rail, V legs, the blue sign.
    const d = centre(named('Dogra Hall')), l = centre(raw), mid: Pt = [(l[0] + d[0]) / 2, (l[1] + d[1]) / 2];
    const f = k.frame(sAt(mid), 1, 0), half = B + 4;
    k.put(pink, box(3.2, 1.2, half * 2), f, 0, 6.9, 0); k.put(pink, box(3.2, 0.9, 0.2), f, 0, 7.95, 0, 0, false);
    for (const x of [-1.5, 1.5]) k.rod(steel, f, V(x, 8.4, -half), V(x, 8.4, half), 0.05, 4, false);
    for (const z of [-(B + 1.2), B + 1.2]) for (const e of [-1, 1]) k.put(pink, box(1, 7, 0.9).rotateX(e * 0.42), f, 0, 3.3, z + e * 1.4);
    const [sm, sg] = board(k, ['केन्द्रीय पुस्तकालय', '←  CENTRAL LIBRARY'], '#1f5fb8', '#ffffff', 'bold {px} "Nirmala UI", sans-serif', 6, 1.3);
    k.put(sm, sg.rotateY(-Math.PI / 2), f, -1.65, 5.7, 3, 0, false);
  }

  /* ------------------------------------------------ Main gate = the start/finish line (owner's photos): beam, tall pillar on the right, round guard booth on the left, the name on the stone wall */
  {
    // Local x runs into the campus, z to the driver's right; signs are turned to face the cars coming in.
    const f = k.frame(0, 1, 0), half = B + 1.6, plaster = k.paint(0xe9e2d6, 0.9), orange = k.paint(0xf08a1c, 0.95), stoneW = sandstone(k, [128, 124, 118]), face = -Math.PI / 2;
    const sign = ([m, g]: [THREE.Material, THREE.BufferGeometry], x: number, y: number, z: number) => k.put(m, g.rotateY(face), f, x, y, z, 0, false);
    // Beam right across and past the pillar; the tall pillar carries the seal and the gate number.
    k.put(plaster, box(2.6, 2.5, half * 2 + 11), f, 0, 8.2, 1.5);
    k.put(plaster, box(2.2, 16, 4), f, -0.5, 8, half + 1.7);
    sign(board(k, ['IIT DELHI'], '#e9e2d6', '#26221e', 'bold {px} "Segoe UI", Arial, sans-serif', 14, 2.3), -1.33, 8.2, 1.2);
    sign(seal(k, 3.6), -1.64, 13, half + 1.7);
    sign(board(k, ['1'], '#1f4fa8', '#ffffff', 'bold {px} "Segoe UI", sans-serif', 1.9, 1.7), -1.64, 4.6, half + 1.7);
    // Guard booth with a rounded end under the beam.
    k.put(plaster, box(4.4, 4.4, 5), f, 0, 2.2, -half - 3); k.put(plaster, cyl(2.2, 2.2, 4.4, 18), f, 0, 2.2, -half - 0.6); k.put(plaster, cyl(2.6, 2.6, 0.35, 18), f, 0, 4.55, -half - 0.6); k.put(plaster, box(5.2, 0.35, 6), f, 0, 4.55, -half - 3);
    k.put(dark, box(4.5, 1.1, 2.6), f, 0, 2.8, -half - 2.6, 0, false);
    sign(board(k, ['प्रवेश निषेध', 'ENTRY RESTRICTED'], '#ffffff', '#1a1a1a', 'bold {px} "Nirmala UI", sans-serif', 2.8, 1.5), -2.32, 1.9, -half - 4);
    // Grey rubble walls either side; on the left the institute's name on a cream band, plants at its foot.
    k.put(stoneW, box(0.9, 5, 27), f, 0, 2.5, -half - 19); k.put(stoneW, box(0.9, 3.4, 22), f, 0, 1.7, half + 14.5);
    k.put(plaster, box(0.3, 3.3, 23), f, -0.55, 3, -half - 18.5);
    sign(board(k, ['भारतीय प्रौद्योगिकी संस्थान दिल्ली', 'INDIAN INSTITUTE OF TECHNOLOGY DELHI'], '#efe6d6', '#2a2420', 'bold {px} "Nirmala UI", "Segoe UI", sans-serif', 22, 3), -0.72, 3, -half - 18.5);
    // Marigold strings, flower pots, the raised boom.
    for (const z of [half - 0.1, -half + 1.7]) for (let i = 0; i < 5; i++) k.put(orange, cyl(0.12, 0.12, 3.4, 6), f, -0.9 + i * 0.45, 1.8, z, 0, false);
    for (let i = 0; i < 12; i++) { k.put(k.paint(0xb5583a, 0.9), cyl(0.38, 0.28, 0.6, 8), f, -1.8, 0.3, -half - 7.5 - i * 1.9, 0, false); k.put(k.paint(0x3f7a33, 0.95), new THREE.SphereGeometry(0.55, 7, 5), f, -1.8, 0.95, -half - 7.5 - i * 1.9, 0, false); }
    k.put(k.paint(0xd8202a, 0.8), box(0.15, 5, 0.15).rotateX(-0.15), f, 1.4, 3.6, half - 0.6);
    { const a = track.poseAt(-22, 0), l = track.poseAt(0, half + 18), r = track.poseAt(0, -half - 4); views.push([[a.x, a.y], [l.x, l.y], 11], [[a.x, a.y], [r.x, r.y], 5]); }
  }

  /* ------------------------------------------------ Himadri Circle: lawn island, stone kerb, the big coloured letters */
  {
    const T3: Pt = [285, -65], s = from(850), side = (Math.sign(lat(T3)) * -1 || 1) as 1 | -1;
    const R = 13, f = k.frame(s, side, B + 1.4), grass = k.paint(0x5b9a3c, 0.95);
    // The road round the island, the low rubble-stone wall, the lawn.
    k.put(k.paint(0x4a4a4c, 0.95), new THREE.RingGeometry(R + 0.4, R + 6.5, 56).rotateX(-Math.PI / 2), f, 0, 0.035, -R, 0, false);
    k.put(sandstone(k, [142, 128, 108]), cyl(R + 0.5, R + 0.5, 0.75, 48), f, 0, 0.375, -R);
    k.put(grass, cyl(R, R, 0.8, 48), f, 0, 0.42, -R);
    for (let i = 0; i < 16; i++) { const a = i / 16 * Math.PI * 2; k.put(k.paint(0x3f6f2c, 0.95), new THREE.SphereGeometry(0.9, 7, 5), f, Math.cos(a) * (R - 1.6), 0.9, -R + Math.sin(a) * (R - 1.6)); }
    // The letters stand in an arc facing the road, each a different bright colour.
    const word = 'IIT DELHI', cols = ['#e0457b', '#f08a1c', '#d8202a', '#ffffff', '#f2b92e', '#e0457b', '#d8202a', '#f08a1c', '#7b3fb0'];
    for (let i = 0; i < word.length; i++) {
      if (word[i] === ' ') continue;
      const cv = document.createElement('canvas'); cv.width = 128; cv.height = 160; const c = cv.getContext('2d', { willReadFrequently: true });
      if (c) { c.fillStyle = cols[i]; c.font = 'bold 150px "Segoe UI", sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.lineWidth = 8; c.strokeStyle = '#4a3020'; c.strokeText(word[i], 64, 86); c.fillText(word[i], 64, 86); }
      const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace;
      const m = new THREE.MeshStandardMaterial({ map: t, alphaTest: 0.5, transparent: false, side: THREE.DoubleSide, roughness: 0.6 });
      const x = (i - (word.length - 1) / 2) * 2.3;
      k.put(m, new THREE.PlaneGeometry(2.2, 2.8), f, x, 2.1, -R * 0.55 - Math.abs(x) * 0.12, 0, false);
    }
    { const o = V(0, 0, -R).applyMatrix4(f), ring: Pt[] = []; for (let i = 0; i < 16; i++) ring.push([o.x + Math.cos(i / 16 * Math.PI * 2) * (R + 6.6), -o.z + Math.sin(i / 16 * Math.PI * 2) * (R + 6.6)]); solid.push(ring); }
    for (const d of [775, 800, 825]) { const e = track.poseAt(from(d), 0), o = V(0, 0, -R * 0.6).applyMatrix4(f); views.push([[e.x, e.y], [o.x, -o.z], 10]); }
    // The tall white flag mast.
    k.put(white, cyl(0.16, 0.34, 32, 10), f, 3, 16, -R);
  }

  /* ------------------------------------------------ Academic Complex East behind Himadri Circle (owner's photo, 2026-12-21) */
  {
    const poly = named('Academic Complex East'), wall = k.paint(0xe6d2c5, 0.9), rim = k.paint(0xd9c3b4, 0.9);
    // Local x runs west along the front (the driver's right, seen from the road), z towards the road; the origin is the middle of the round corner.
    const C: Pt = [281, -123], f = k.at(C[0], -C[1], -24 * Math.PI / 180 + Math.PI);
    k.put(W.cream.mat, prism(poly, 23, W.cream), I); k.put(roofMat, roof(poly, 22.6), I, 0, 0, 0, 0, false); solid.push(poly);
    const slab = (x0: number, x1: number, h: number, z0: number, z1: number) => { k.put(W.cream.mat, facadeBox(x1 - x0, h, z1 - z0, W.cream), f, (x0 + x1) / 2, h / 2, (z0 + z1) / 2); k.put(rim, box(x1 - x0 + 0.5, 0.5, z1 - z0 + 0.5), f, (x0 + x1) / 2, h + 0.2, (z0 + z1) / 2, 0, false); };
    // The long wing stepping down to the east, one long blue window high up, small teeth along the parapet.
    slab(-73, -52, 22, -2, 9.6); slab(-54, -13, 26, 0, 12.2); slab(-16, -9, 28.5, 0, 14);
    k.put(W.ribbon.mat, facadeBox(34, 4.4, 0.7, W.ribbon), f, -35, 20.4, 12.3, 0, false); k.put(W.ribbon.mat, facadeBox(15, 3, 0.7, W.ribbon), f, -62.5, 17, 9.7, 0, false);
    for (let i = 0; i < 9; i++) k.put(wall, box(0.9, 1.6, 0.9), f, -52 + i * 4.4, 27, 11.6, 0, false);
    // The round corner: plain base with blue bands, the name, curved glass, the flying-saucer roof.
    const R = 12, tube = (r: number, h: number, fc: typeof W.ribbon) => { const g = cyl(r, r, h, 40), uv = g.getAttribute('uv'), n = Math.round(2 * Math.PI * r / fc.w); for (let q = 0; q < uv.count; q++) uv.setXY(q, uv.getX(q) * n, uv.getY(q) * h / fc.h); return g; };
    k.put(wall, cyl(R, R, 17, 40), f, 0, 8.5, 1.5);
    for (const y of [4.6, 8.4, 12]) k.put(W.ribbon.mat, tube(R + 0.15, 1.9, W.ribbon), f, 0, y, 1.5, 0, false);
    k.put(W.ribbon.mat, tube(R - 0.6, 6.4, W.ribbon), f, 0, 20, 1.5); k.put(rim, cyl(R + 0.4, R + 0.4, 0.7, 40), f, 0, 16.9, 1.5);
    k.put(wall, cyl(R + 4, R - 0.4, 2.6, 44), f, 0, 24.4, 1.5); k.put(rim, cyl(R + 4.2, R + 4.2, 1.5, 44), f, 0, 26.4, 1.5); k.put(wall, cyl(R - 4, R - 4, 3.2, 36), f, 0, 28.6, 1.5); k.put(rim, cyl(R - 3.4, R - 3.4, 0.5, 36), f, 0, 30.3, 1.5);
    for (let i = 0; i < 18; i++) { const a = i / 18 * Math.PI * 2; k.put(rim, box(0.5, 2.4, 0.5), f, Math.cos(a) * (R - 3.8), 28.6, 1.5 + Math.sin(a) * (R - 3.8), 0, false); }
    const [nm, ng] = board(k, ['शैक्षणिक परिसर पूर्व', 'ACADEMIC COMPLEX EAST'], '#e6d2c5', '#33302c', 'bold {px} "Nirmala UI", "Segoe UI", sans-serif', 14, 2.7);
    k.put(wall, box(15, 3.2, 1.6), f, 0, 14.9, 13, 0, false); k.put(nm, ng, f, 0, 14.9, 13.85, 0, false);
    // The low round trees along its front, and nothing taller in the view from the road.
    for (let x = -66; x < 16; x += 7.5) { const p = V(x + rng.next() * 3, 0, 23 + rng.next() * 5).applyMatrix4(f), h = 0.55 + rng.next() * 0.18; if (Math.abs(lat([p.x, -p.z])) > B + 7) planted.push(new THREE.Matrix4().compose(p, new THREE.Quaternion().setFromAxisAngle(V(0, 1, 0), rng.next() * 6.28), V(h * 1.35, h, h * 1.35))); }
    for (const [d, x] of [[755, -6], [790, -20], [815, -35], [840, -50], [860, 5]]) { const e = track.poseAt(from(d), 0), t = V(x, 0, 12).applyMatrix4(f); views.push([[e.x, e.y], [t.x, -t.z], 9]); }
  }

  /* ------------------------------------------------ Red Square: red paving, Amul, Nescafe, benches and students */
  {
    const sq = areas.find((a) => a.n === 'Red Square')!.p, pave = fit(sq, B + 2.4) ?? [];
    if (pave.length) k.put(k.paint(0x9a5444, 0.95), new THREE.ShapeGeometry(new THREE.Shape(pave.map((p) => new THREE.Vector2(p[0], p[1])))).rotateX(-Math.PI / 2), I, 0, 0.04, 0, 0, false);
    const kiosk = (s: number, side: 1 | -1, off: number, which: 'amul' | 'nescafe') => {
      const f = k.frame(s, side, off);
      if (which === 'amul') {
        // The round red kiosk from the owner's photo: a drum roof with the name all round, red posts with white panels, glass counters.
        const C = -5, R = 4.6, cool = k.paint(0xfff2dc, 0.7, 0, 0.7), panel = k.paint(0xf6f3ec, 0.7);
        k.put(concrete, cyl(R + 1.6, R + 1.6, 0.16, 32), f, 0, 0.08, C, 0, false); k.put(red, cyl(R - 1.6, R - 1.6, 3.6, 20), f, 0, 1.8, C); k.put(cool, cyl(R - 1.55, R - 1.55, 1.3, 20), f, 0, 2.3, C, 0, false);
        k.put(panel, cyl(R - 0.6, R - 0.6, 1.05, 24), f, 0, 0.6, C); k.put(dark, cyl(R - 0.55, R - 0.55, 0.45, 24), f, 0, 0.72, C, 0, false);
        for (let i = 0; i < 8; i++) { const a = (i + 0.5) / 8 * Math.PI * 2, x = Math.cos(a) * R, z = C + Math.sin(a) * R; k.put(red, box(0.55, 3.7, 0.55), f, x, 1.85, z, -a); for (let y = 0.6; y < 3.4; y += 0.75) k.put(panel, box(0.6, 0.5, 0.42), f, x, y, z, -a, false); }
        k.put(red, cyl(R + 1, R + 1, 1.5, 40), f, 0, 4.4, C); k.put(white, cyl(R + 1.05, R + 1.05, 0.16, 40), f, 0, 3.72, C, 0, false); k.put(white, cyl(R + 0.9, R + 1.05, 0.2, 40), f, 0, 5.2, C, 0, false);
        for (const a of [0, -1.25, 1.25]) { const [lm, lg] = logo(k, 'amul', 4.6, 1.35), g = lg.translate(0, 0, R + 1.06).rotateY(a); k.put(red, box(4.8, 1.45, 0.4).translate(0, 0, R + 0.82).rotateY(a), f, 0, 4.42, C, 0, false); k.put(lm, g, f, 0, 4.42, C, 0, false); }
        k.put(k.paint(0xe8e8f2, 0.6), box(1.5, 0.95, 0.8), f, -3.8, 0.55, 0.6); k.put(k.paint(0x2f6fd0, 0.6), box(1.52, 0.3, 0.82), f, -3.8, 0.7, 0.6, 0, false); k.put(k.paint(0x1f5fc0, 0.7), cyl(0.4, 0.34, 1, 10), f, 7.2, 0.5, 0.3);
      } else {
        k.put(k.paint(0xa8241c, 0.85), box(3.4, 2.7, 2.6), f, 0, 1.35, -1.3); k.put(dark, box(2.4, 1.1, 0.1), f, 0, 1.5, 0, 0, false);
        const [lm, lg] = logo(k, 'nescafe', 3, 0.6); k.put(lm, lg, f, 0, 2.4, 0.02, 0, false);
      }
      k.detail = true; for (const x of [-6, 6]) { k.put(k.paint(0x7a4a30, 0.9), box(2, 0.12, 0.5), f, x, 0.45, 0.4); for (const e of [-0.8, 0.8]) k.put(steel, box(0.08, 0.45, 0.4), f, x + e, 0.22, 0.4); } k.detail = false;
      for (let i = 0; i < 16; i++) { const p = V(-7 + rng.next() * 14, 0, 0.8 + rng.next() * 1.6).applyMatrix4(f); walkers.push({ x: p.x, z: p.z, y: 0, facing: track.poseAt(s, 0).heading + (side > 0 ? 0 : Math.PI), light: 0.95 }); }
    };
    // Amul on the left after Dogra Hall and its bridge (owner's map); Nescafe on the library side.
    kiosk(from(1240), 1, B + 5.5, 'amul');
    { const n = centre(named('Nescafe')); kiosk(sAt(n), -1, Math.max(Math.abs(lat(n)), B + 5), 'nescafe'); }
    { const o = V(0, 0, -5).applyMatrix4(k.frame(from(1240), 1, B + 5.5)); solid.push(Array.from({ length: 12 }, (_, i) => [o.x + Math.cos(i / 6 * Math.PI) * 8, -o.z + Math.sin(i / 6 * Math.PI) * 8] as Pt)); for (const s of [1180, 1195, 1210, 1225]) { const e = track.poseAt(from(s), 0); views.push([[e.x, e.y], [o.x, -o.z], 8]); } }
  }

  /* ------------------------------------------------ Bharti School (owner's photos 2026-12-21): sandstone slab, deep window recesses, round bay, porch, name board */
  {
    const raw = named('Bharti School of Telecom Technology and Management'), body = fit(raw, B + 6);
    if (body) {
      const H = 6 * 3.6, bs = k.paint(0xe6cbb8, 0.92);
      k.put(W.bharti.mat, prism(body, H, W.bharti), I); k.put(roofMat, roof(body, H + 1.2), I, 0, 0, 0, 0, false);
      k.put(bs, prism(scaled(body, 1.035), 1.3, W.bharti, H), I); k.put(bs, roof(scaled(body, 1.035), H + 1.3), I, 0, 0, 0, 0, false); // thick roof edge
      solid.push(body);
      // Its long front looks towards the oncoming cars. Local x runs along it (left to right as you face it), z out of the wall.
      const a: Pt = [-122, -77], b: Pt = [-64, -55], L = Math.hypot(b[0] - a[0], b[1] - a[1]), f = k.at(a[0], -a[1], Math.atan2(b[1] - a[1], b[0] - a[0]));
      const shade = k.paint(0x5a4438, 0.95), glowIn = k.paint(0xffdfae, 0.8, 0, 0.8), pave = k.paint(0xcdbfae, 0.95), lawnG = k.paint(0x5a8a3a, 0.95), clip = k.paint(0x3f7030, 0.95);
      // Deep ledges over the windows of every floor, in broken lengths, and the round bay at the left end.
      for (let fl = 1; fl < 6; fl++) for (let x = 8; x < L - 6; x += 9.5) { if (fl < 3 && x > 28 && x < 48) continue; k.put(bs, box(7.6, 0.75, 1), f, x + ((fl * 3) % 5) * 0.6, fl * 3.6 + 0.2, 0.4); }
      for (let fl = 1; fl < 6; fl++) { k.put(bs, cyl(3.6, 3.6, 1.7, 24), f, 2.4, fl * 3.6 + 0.5, 0); k.put(shade, cyl(3.3, 3.3, 1.9, 24), f, 2.4, fl * 3.6 + 2.2, 0, 0, false); }
      k.put(bs, cyl(3.7, 3.7, 1.2, 24), f, 2.4, H + 0.3, 0);
      // The entrance: a tall sandstone portal with a dark recess, lit glass doors, slim columns, steps and a ramp wall.
      const X = 38;
      k.put(shade, box(15, 8.4, 0.4), f, X, 4.6, 0.3, 0, false);
      for (const x of [-8, 1.6]) k.put(bs, box(2.4, 9.4, 7), f, X + x, 4.7, 3.4);
      k.put(bs, box(19.6, 2.4, 7.6), f, X + 0.8, 10.4, 3.6); k.put(bs, box(20.6, 0.5, 8.4), f, X + 0.8, 11.8, 3.6);
      for (const x of [4.6, 6.8, 9]) k.put(bs, box(0.9, 9.4, 1.4), f, X + x, 4.7, 6.2);
      k.put(glowIn, box(6.8, 4.6, 0.2), f, X - 3.2, 3.2, 0.7, 0, false); for (let x = 0; x <= 4; x++) k.put(dark, box(0.14, 4.6, 0.2), f, X - 6.6 + x * 1.7, 3.2, 0.9, 0, false); k.put(dark, box(6.8, 0.16, 0.2), f, X - 3.2, 3.6, 0.9, 0, false);
      for (let i = 0; i < 4; i++) k.put(pave, box(17, 0.22, 1.2), f, X, 0.11 + i * 0.22, 9.6 - i * 0.8, 0, false);
      k.put(bs, box(13, 1.7, 0.6), f, X - 16, 0.85, 10.5); k.put(bs, box(13, 1.7, 0.6), f, X + 16, 0.85, 10.5);
      const [em, eg] = letters(k, [PORTAL ? 'TELECOM SCHOOL' : 'BHARTI SCHOOL'], '#3a2f2a', 13, 1.5); k.put(em, eg, f, X + 0.8, 10.4, 7.45, 0, false);
      // Forecourt: a paved way from the road to the doors, clipped hedges along it, globe lamps, people.
      const spot = (x: number, z: number): Pt => { const p = V(x, 0, z).applyMatrix4(f); return [p.x, -p.z]; };
      for (let z = 11; z < 70; z += 2) for (let x = -7; x < 8; x += 2) if (Math.abs(lat(spot(X + x, z))) > B + 1.6) k.put(pave, box(2, 0.06, 2), f, X + x, 0.05, z, 0, false);
      for (let z = 12; z < 70; z += 2) for (const x of [-9.4, 9.4]) if (Math.abs(lat(spot(X + x, z))) > B + 4) k.put(clip, box(1, 0.55, 2.05), f, X + x, 0.27, z, 0, false);
      for (const z of [14, 24, 34]) for (const x of [-10.8, 10.8]) if (Math.abs(lat(spot(X + x, z))) > B + 4) { k.put(steel, cyl(0.07, 0.09, 4.2, 6), f, X + x, 2.1, z, 0, false); k.put(k.paint(0xfff1d0, 0.7, 0, 1.2), new THREE.SphereGeometry(0.42, 10, 8), f, X + x, 4.4, z, 0, false); }
      for (let i = 0; i < 16; i++) { const q = spot(X - 6 + rng.next() * 12, 11 + rng.next() * 30); if (Math.abs(lat(q)) > B + 3) walkers.push({ x: q[0], z: -q[1], y: 0, facing: rng.next() * 6, light: 1 }); }
      // The grey name board, large, on its lawn beside the road and turned to the cars.
      const bf = k.frame(716, -1, B + 9.5).multiply(new THREE.Matrix4().makeRotationY(0.95)), grey = k.paint(0xc3c4c2, 0.8);
      k.put(lawnG, box(19, 0.08, 9), bf, 0, 0.05, 0, 0, false); k.put(grey, box(14, 5, 0.9), bf, 0, 2.7, 0); k.put(bs, box(14.6, 0.4, 1.8), bf, 0, 0.2, 0);
      const cv = document.createElement('canvas'); cv.width = 2048; cv.height = 730; const c2 = cv.getContext('2d', { willReadFrequently: true });
      if (c2) { c2.fillStyle = '#c9cac8'; c2.fillRect(0, 0, 2048, 730); c2.fillStyle = '#23262b'; c2.textBaseline = 'middle'; c2.font = '92px "Segoe UI", sans-serif'; if (!PORTAL) c2.fillText('bharti', 70, 100); c2.font = 'bold 252px Arial, sans-serif'; c2.fillText(PORTAL ? 'Telecom School' : 'Bharti School', 200, 350, 1780); c2.font = 'bold 74px Arial, sans-serif'; c2.fillText('of Telecommunication Technology and Management', 200, 570, 1780); c2.strokeStyle = '#d23a4a'; c2.lineWidth = 9; if (!PORTAL) { c2.beginPath(); c2.arc(1990, 110, 70, 1.5, 4.8); c2.stroke(); } }
      const bt = new THREE.CanvasTexture(cv); bt.colorSpace = THREE.SRGBColorSpace; bt.anisotropy = aniso; k.put(new THREE.MeshStandardMaterial({ map: bt, roughness: 0.6 }), new THREE.PlaneGeometry(13.7, 4.85), bf, 0, 2.72, 0.47, 0, false);
      for (let i = 0; i < 24; i++) k.put(i % 2 ? white : dark, box(1, 0.3, 0.3), k.frame(704 + i, -1, B + 2.3), 0, 0.15, 0, 0, false);
      for (const s of [640, 660, 680, 700]) { const e = track.poseAt(s, 0); for (const q of [spot(X, 6), spot(10, 2), spot(L - 4, 2)]) views.push([[e.x, e.y], q, 7]); }
    }
  }

  /* ------------------------------------------------ SAC, SAC Circle with the fest stage, and the Open Air Theatre (owner: SAC at B6, OAT next to it) */
  {
    const sacA = named('Student Activity Centre'), sacB = named('Students Activity Center');
    // Red brick in a white frame, two storeys; the main hall taller under a curved white roof.
    k.put(W.brick.mats[0], prism(sacA, 7.4, W.brick), I); k.put(roofMat, roof(sacA, 7.4), I, 0, 0, 0, 0, false);
    k.put(W.brick.mats[1], prism(sacB, 11, W.brick), I); k.put(roofMat, roof(sacB, 11), I, 0, 0, 0, 0, false);
    solid.push(sacA, sacB);
    const hb = centre(sacB), vault = new THREE.CylinderGeometry(13, 13, 36, 24, 1, false, -Math.PI / 2, Math.PI).rotateZ(Math.PI / 2).scale(1, 0.32, 1);
    k.put(white, vault, I, hb[0], 11, -hb[1]);
    const sacC: Pt = [-505, 12], toTrack = Math.atan2(66 - sacC[1], -470 - sacC[0]);
    const [nm, ng] = board(k, ['STUDENT ACTIVITY CENTRE', 'छात्र गतिविधि केंद्र'], '#7a2a22', '#ffffff', 'bold {px} "Nirmala UI", sans-serif', 10, 2.2);
    k.put(nm, ng.rotateY(Math.PI / 2), I, -541.6, 8.6, -2, 0, false);

    // SAC Circle: a round ground ringed by a road, like Himadri Circle but with a field in the middle.
    const asphalt = k.paint(0x3d3d40, 0.95), grassC = k.paint(0x5d8f3c, 0.95);
    k.put(asphalt, new THREE.RingGeometry(23, 30, 48).rotateX(-Math.PI / 2), I, sacC[0], 0.03, -sacC[1], 0, false);
    k.put(concrete, new THREE.CylinderGeometry(23.4, 23.4, 0.3, 48), I, sacC[0], 0.15, -sacC[1], 0, false);
    k.put(grassC, new THREE.CylinderGeometry(23, 23, 0.34, 48), I, sacC[0], 0.17, -sacC[1], 0, false);
    solid.push(Array.from({ length: 20 }, (_, i) => [sacC[0] + Math.cos(i / 20 * Math.PI * 2) * 31, sacC[1] + Math.sin(i / 20 * Math.PI * 2) * 31] as Pt));
    // The fest stage on the far side of the ground, facing the track: deck, truss, screens, speaker stacks, banner.
    const sf = k.at(sacC[0] - Math.cos(toTrack) * 15, -(sacC[1] - Math.sin(toTrack) * 15), toTrack + Math.PI / 2);
    const black = k.paint(0x161616, 0.7), truss = k.paint(0xb8bec4, 0.4, 0.7), glowP = k.paint(0xff4fa0, 0.6, 0, 1.6), glowC = k.paint(0x4fd8ff, 0.6, 0, 1.6);
    k.put(black, box(18, 1.4, 8), sf, 0, 0.7, 0);
    for (const x of [-9, 9]) for (const z of [-4, 4]) k.put(truss, box(0.5, 9, 0.5), sf, x, 4.5, z);
    k.put(truss, box(19, 0.6, 0.6), sf, 0, 9, -4); k.put(truss, box(19, 0.6, 0.6), sf, 0, 9, 4);
    k.put(black, box(16, 6.5, 0.4), sf, 0, 4.9, -3.9);
    for (const x of [-12, 12]) { k.put(black, box(3, 7, 3), sf, x, 3.5, 0); k.put(x < 0 ? glowP : glowC, box(3.2, 4.2, 0.2), sf, x, 7.5, 1.6, 0, false); }
    for (let i = 0; i < 8; i++) k.put(i % 2 ? glowP : glowC, cyl(0.25, 0.35, 0.6, 8), sf, -7.5 + i * 2.1, 8.4, 4);
    const [fm, fg] = board(k, ['RENDEZVOUS'], '#1a0f2e', '#ffcf3a', 'bold italic {px} "Segoe UI", sans-serif', 14, 2.6); k.put(fm, fg, sf, 0, 4.9, -3.65, 0, false);
    // The crowd on the ground, facing the stage.
    for (let i = 0; i < 70; i++) { const a = rng.next() * Math.PI * 2, r = Math.sqrt(rng.next()) * 16; const x = sacC[0] + Math.cos(toTrack) * 5 + Math.cos(a) * r, y = sacC[1] + Math.sin(toTrack) * 5 + Math.sin(a) * r * 0.7; seats.push({ x, z: -y, y: 0.34, facing: Math.atan2(-Math.cos(toTrack), Math.sin(toTrack)), light: 1 }); }

    // The Open Air Theatre just south of SAC: stepped half-round seating round a stage with a graffiti back wall.
    const oat: Pt = [-592, -42], step: THREE.Vector2[] = [];
    for (let i = 0; i < 8; i++) { const r = 8 + i * 1.8, y = i * 0.5; step.push(new THREE.Vector2(r, y), new THREE.Vector2(r, y + 0.5)); }
    step.push(new THREE.Vector2(22.6, 4), new THREE.Vector2(22.8, 0));
    k.put(concrete, new THREE.LatheGeometry(step, 28, Math.PI / 2, Math.PI), I, oat[0], 0, -oat[1]);
    k.put(concrete, new THREE.CylinderGeometry(8, 8, 0.1, 28, 1, false, Math.PI / 2, Math.PI), I, oat[0], 0.05, -oat[1], 0, false);
    k.put(concrete, box(14, 1, 6), I, oat[0], 0.5, -oat[1] + 3.5);
    const [wm] = [new THREE.MeshStandardMaterial({ map: mural(7), roughness: 0.9 })];
    k.put(concrete, box(16, 5, 0.6), I, oat[0], 2.5, -oat[1] + 6.8);
    k.put(wm, new THREE.PlaneGeometry(15, 4.4), I, oat[0], 2.6, -oat[1] + 7.15, 0, false);
    k.put(wm, new THREE.PlaneGeometry(15, 4.4).rotateY(Math.PI), I, oat[0], 2.6, -oat[1] + 6.45, 0, false);
    solid.push(Array.from({ length: 16 }, (_, i) => [oat[0] + Math.cos(i / 16 * Math.PI * 2) * 24, oat[1] + Math.sin(i / 16 * Math.PI * 2) * 24] as Pt));
    for (let i = 0; i < 40; i++) { const a = Math.PI * (0.05 + rng.next() * 0.9), t = Math.floor(rng.next() * 8), r = 8.6 + t * 1.8; seats.push({ x: oat[0] + Math.cos(a) * r, z: -(oat[1] + Math.sin(a) * r), y: t * 0.5 + 0.5, facing: Math.atan2(-Math.cos(a), Math.sin(a)), light: 1 }); }
  }

  /* ------------------------------------------------ from the owner's vlog notes (2026-12-21) */
  const paving = k.paint(0xb9b2a6, 0.95), hedge = k.paint(0x3d6b2c, 0.95), brickRed = k.paint(0xa5503a, 0.95), grille = k.paint(0xe8e6e0, 0.6, 0.3);
  // Q1: the tree avenues (main gate to Himadri and on to the Dogra lane; past the sports ground to Hostel Road):
  // big old trees leaning over the road, a clipped hedge with black-and-white kerb stones, a paved footpath.
  const avenue: [number, number][] = [[from(702), from(970)], [from(1335), from(1800)]];
  const big: THREE.Matrix4[] = [];
  for (const [s0, s1] of avenue) for (const side of [1, -1] as const) {
    for (let s = s0; s < s1; s += 4) {
      const f = k.frame(s, side, B + 0.6), o = V(0, 0, 0).applyMatrix4(f); if (solid.some((p) => inside([o.x, -o.z], p))) continue;
      for (let i = 0; i < 4; i++) k.put(i % 2 ? white : dark, box(1, 0.25, 0.2), f, -1.5 + i, 0.12, 0.62, 0, false);
      k.put(paving, box(4.1, 0.06, 2.4), f, 0, 0.03, -2.1, 0, false);
    }
    for (let s = s0 + rng.next() * 6; s < s1; s += 8 + rng.next() * 4) { const p = track.poseAt(s, side * (B + 5.2 + rng.next() * 1.5)); if (!inView(p.x, p.y) && !inOpen(p.x, p.y) && k.free(p.x, -p.y, 1) && !solid.some((q) => inside([p.x, p.y], q))) { const h = 1.45 + rng.next() * 0.45; big.push(new THREE.Matrix4().compose(V(p.x, 0, -p.y), new THREE.Quaternion().setFromAxisAngle(V(0, 1, 0), rng.next() * 6.28), V(h, h * 1.1, h))); } }
  }

  // Q2: by Red Square, the sandstone block with its round pink stair tower, students sitting along the kerb.
  {
    const c6: Pt = [20, -46];
    let best: Pt[] | null = null, bd = Infinity; for (const p of solid) { const c = centre(p), d = Math.hypot(c[0] - c6[0], c[1] - c6[1]); if (p.length > 4 && d < bd && d > 10) { bd = d; best = p; } }
    if (best) {
      const corner = best.reduce((a, q) => Math.abs(lat(q)) < Math.abs(lat(a)) ? q : a), cc = centre(best), dir = Math.hypot(corner[0] - cc[0], corner[1] - cc[1]) || 1;
      const tx = corner[0] + (corner[0] - cc[0]) / dir * 3.5, ty = corner[1] + (corner[1] - cc[1]) / dir * 3.5;
      if (Math.abs(lat([tx, ty])) > B + 5) {
        const pinkStair = k.paint(0xe2a99b, 0.9);
        k.put(white, cyl(1.3, 1.3, 15, 12), I, tx, 7.5, -ty);
        for (let i = 0; i < 9; i++) k.put(pinkStair, cyl(3.4, 3.4, 0.95, 24), I, tx, 1.4 + i * 1.65, -ty);
        k.put(pinkStair, cyl(3.5, 3.5, 0.4, 24), I, tx, 15.4, -ty);
      }
      const s = sAt(c6), side = Math.sign(lat(cc)) as 1 | -1;
      for (let i = 0; i < 18; i++) { const p = V(0, 0, 0).applyMatrix4(k.frame(s - 30 + i * 2.2 + rng.next(), side, B + 3.2)); seats.push({ x: p.x, z: p.z, y: 0.35, facing: track.poseAt(s, 0).heading + (side > 0 ? -Math.PI / 2 : Math.PI / 2), light: 0.9 }); }
    }
  }

  // Q5: the Sports Complex gate on the left; Q6: the Research Park behind the ground. The gate is turned to the oncoming cars.
  {
    const sg = from(1470), slate = k.paint(0x4a4f55, 0.8), f = k.frame(764, 1, B + 10.5).multiply(new THREE.Matrix4().makeRotationY(-0.62));
    for (const x of [-7, 7]) k.put(slate, box(1.7, 6.6, 1.7), f, x, 3.3, 0);
    k.put(slate, box(18, 2.3, 1.5), f, 0, 7, 0);
    const [gm, gg] = board(k, ['SPORTS COMPLEX IIT DELHI', 'खेल परिसर आईआईटी दिल्ली'], '#3f444a', '#ffffff', 'bold {px} "Nirmala UI", sans-serif', 17.4, 2.1); k.put(gm, gg, f, 0, 7, 0.78, 0, false);
    k.put(slate, cyl(3.4, 3.4, 1, 28).rotateX(Math.PI / 2), f, -11, 3.2, 0); k.put(k.paint(0xe0457b, 0.8), cyl(0.7, 0.7, 1.05, 16).rotateX(Math.PI / 2), f, -11, 3.2, 0, 0, false);
    k.put(white, new THREE.SphereGeometry(0.85, 12, 8), f, 7, 8.9, 0);
    for (const x of [-5.6, 5.6]) k.put(grille, box(2.2, 2.4, 0.1).rotateY(x > 0 ? 1.1 : -1.1), f, x * 0.93, 1.3, -1.2, 0, false); // gates standing open

    // The ground itself. It lies flat in real life, where a driver this low would only see its edge, so it rises gently away from the road.
    const raw = areas.filter((a) => a.k === 'pitch').map((a) => a.p).reduce((a, q) => { const n = (o: Pt[]) => Math.hypot(centre(o)[0] + 247, centre(o)[1] + 138); return n(q) < n(a) ? q : a; });
    const oval = clear(raw, B + 6), c = centre(oval), rd = track.poseAt(825, 0), nx = -Math.sin(rd.heading), ny = Math.cos(rd.heading), tx = Math.cos(rd.heading), ty = Math.sin(rd.heading);
    const high = (x: number, y: number) => 0.12 + Math.max(0, ((x - rd.x) * nx + (y - rd.y) * ny - B - 4) * 0.042);
    const P3 = (q: Pt, up: number) => V(q[0], high(q[0], q[1]) + up, -q[1]);
    const surface = (mat: THREE.Material, tris: THREE.Vector3[]) => { const g = new THREE.BufferGeometry().setFromPoints(tris); g.setAttribute('uv', new THREE.Float32BufferAttribute(new Array(tris.length * 2).fill(0), 2)); g.setAttribute('normal', new THREE.Float32BufferAttribute(tris.flatMap(() => [0, 1, 0]), 3)); k.put(mat, g, I, 0, 0, 0, 0, false); };
    /** One triangle, wound to face up (upright ones get both faces). */
    const both = (a: THREE.Vector3, b: THREE.Vector3, d: THREE.Vector3) => { const n = b.clone().sub(a).cross(d.clone().sub(a)); return Math.abs(n.y) < n.length() * 0.2 ? [a, b, d, a, d, b] : n.y > 0 ? [a, b, d] : [a, d, b]; };
    const ring = (f0: number, f1: number, up: number) => { const A = scaled(oval, f0), Bq = scaled(oval, f1), t: THREE.Vector3[] = []; A.forEach((q, i) => { const n = (i + 1) % A.length; t.push(...both(P3(q, up), P3(A[n], up), P3(Bq[n], up)), ...both(P3(q, up), P3(Bq[n], up), P3(Bq[i], up))); }); return t; };
    const redTrack = k.paint(0xb5452f, 0.95), turf = k.paint(0x5fa03a, 0.95), turf2 = k.paint(0x6fb045, 0.95), lineW = k.paint(0xf6f6f0, 0.9);
    surface(turf, ring(1, 0.001, 0)); surface(redTrack, ring(0.97, 0.8, 0.05)); for (const r of [0.97, 0.936, 0.902, 0.868, 0.834, 0.8]) surface(lineW, ring(r + 0.003, r, 0.09));
    surface(turf, oval.flatMap((q, i) => { const n = oval[(i + 1) % oval.length]; return [...both(P3(q, 0), P3(n, 0), V(n[0], -0.2, -n[1])), ...both(P3(q, 0), V(n[0], -0.2, -n[1]), V(q[0], -0.2, -q[1]))]; })); // its sides
    solid.push(oval);
    // Football pitch in the middle: mown stripes, white lines, goals and players.
    const at = (u: number, v: number): Pt => [c[0] + tx * u + nx * v, c[1] + ty * u + ny * v];
    const quad = (mat: THREE.Material, u0: number, u1: number, v0: number, v1: number, up: number) => { const q = [at(u0, v0), at(u1, v0), at(u1, v1), at(u0, v1)].map((o) => P3(o, up)); surface(mat, [...both(q[0], q[1], q[2]), ...both(q[0], q[2], q[3])]); };
    for (let i = 0; i < 8; i++) quad(i % 2 ? turf : turf2, -44 + i * 11, -33 + i * 11, -29, 29, 0.05);
    for (const v of [-29, 29]) quad(lineW, -44, 44, v - 0.2, v + 0.2, 0.09); for (const u of [-44, 0, 44]) quad(lineW, u - 0.2, u + 0.2, -29, 29, 0.09);
    for (const e of [-1, 1]) { quad(lineW, e * 31 - 0.2, e * 31 + 0.2, -15, 15, 0.09); for (const v of [-15, 15]) quad(lineW, Math.min(e * 31, e * 44), Math.max(e * 31, e * 44), v - 0.2, v + 0.2, 0.09); const g0 = P3(at(e * 44, -4), 0), g1 = P3(at(e * 44, 4), 0), up = (v: THREE.Vector3) => v.clone().setY(v.y + 2.8); k.rod(white, I, g0, up(g0), 0.12, 6); k.rod(white, I, g1, up(g1), 0.12, 6); k.rod(white, I, up(g0), up(g1), 0.12, 6); }
    { const t: THREE.Vector3[] = []; for (let i = 0; i < 28; i++) { const o = (r: number, j: number) => P3(at(Math.cos(j / 14 * Math.PI) * r, Math.sin(j / 14 * Math.PI) * r), 0.09); t.push(...both(o(8, i), o(8, i + 1), o(7.6, i + 1)), ...both(o(8, i), o(7.6, i + 1), o(7.6, i))); } surface(lineW, t); }
    const stand = (q: Pt) => walkers.push({ x: q[0], z: -q[1], y: high(q[0], q[1]) + 0.05, facing: rng.next() * 6.28, light: 1.05 });
    for (let i = 0; i < 24; i++) stand(at(-40 + rng.next() * 80, -26 + rng.next() * 52)); for (let i = 0; i < 12; i++) { const q = scaled([oval[Math.floor(rng.next() * oval.length)], c], 1)[0]; stand([c[0] + (q[0] - c[0]) * 0.89, c[1] + (q[1] - c[1]) * 0.89]); }
    // Concrete steps with spectators on the far side, floodlights at the corners.
    const far = 66, base = P3(at(0, far), 0).y, sf = k.at(at(0, far)[0], -at(0, far)[1], Math.atan2(ty, tx));
    for (let i = 0; i < 6; i++) { k.put(concrete, box(76, base + 0.7 + i * 0.7, 1.4), sf, 0, (base + 0.7 + i * 0.7) / 2, -i * 1.4); for (let j = 0; j < 13; j++) { const p = V(-36 + rng.next() * 72, 0, -i * 1.4).applyMatrix4(sf); seats.push({ x: p.x, z: p.z, y: base + 0.7 + i * 0.7, facing: 0, light: 1 }); } }
    for (const [u, v] of [[-66, -50], [66, -50], [-58, 62], [58, 62]] as const) { const q = at(u, v); if (Math.abs(lat(q)) < B + 4) continue; const y0 = high(q[0], q[1]); k.put(steel, cyl(0.25, 0.4, 24, 8), I, q[0], y0 + 12, -q[1]); k.put(k.paint(0xfff6dc, 0.6, 0, 1.3), box(4, 2.2, 0.5), I, q[0], y0 + 24.5, -q[1], Math.atan2(ty, tx)); }
    // The Research and Innovation Park: a long glass block with white frames, far behind the ground.
    const rp = track.poseAt(sg + 40, 235), rf = k.at(rp.x, -rp.y, track.poseAt(sg + 40, 0).heading);
    k.put(W.slab.mat, facadeBox(110, 26, 30, W.slab), rf, 0, 13, 0);
    for (const y of [9, 18, 26.5]) k.put(white, box(112, 1.4, 31), rf, 0, y, 0);
    for (const x of [-40, 0, 40]) k.put(white, box(6, 30, 32), rf, x, 15, 0);
    const [rm, rg] = board(k, ['RESEARCH AND INNOVATION PARK'], '#f2f2ee', '#3a3f46', 'bold {px} "Segoe UI", sans-serif', 26, 2.2); k.put(rm, rg, rf, 10, 24, 16, 0, false);
  }

  // Delhi Metro, Magenta Line: a viaduct over the back straight just before the grid (owner, 2026-12-22). Trains run from the driver's
  // left to right into the IIT Delhi station. This line across the campus misses every building on the map.
  {
    const q = track.poseAt(2684, 0), f = k.at(q.x, -q.y, -70 * Math.PI / 180), Y = 10.6, x0 = -260, x1 = 136, magenta = k.paint(0xc2187a, 0.55, 0, 0.12), conc = k.paint(0xcfcbc2, 0.85), edge = k.paint(0xe0dcd3, 0.8), steelW = k.paint(0xeceae4, 0.6);
    for (let x = x0 + 10; x <= x1; x += 25) { const w = V(x, 0, 0).applyMatrix4(f); if (Math.abs(lat([w.x, -w.z])) < B + 3.5) continue; k.put(conc, cyl(1.15, 1.3, Y - 1, 14), f, x, (Y - 1) / 2, 0); k.put(conc, box(2.6, 1.7, 8.6), f, x, Y - 1.5, 0); }
    k.put(conc, box(x1 - x0, 1.4, 9), f, (x0 + x1) / 2, Y, 0);
    for (const z of [-4.5, 4.5]) { k.put(edge, box(x1 - x0, 1.4, 0.35), f, (x0 + x1) / 2, Y + 1.1, z); k.put(magenta, box(x1 - x0, 0.55, 0.42), f, (x0 + x1) / 2, Y + 0.95, z, 0, false); }
    for (let x = x0; x < 72; x += 25) { k.put(steel, box(0.2, 6, 0.2), f, x, Y + 3.6, -4.2, 0, false); k.put(steel, box(0.12, 0.12, 4.4), f, x, Y + 6.3, -2.1, 0, false); }
    const [bm, bg] = board(k, PORTAL ? ['शहर मेट्रो  CITY METRO', 'CAMPUS LINE'] : ['दिल्ली मेट्रो  DELHI METRO', 'MAGENTA LINE'], '#b0146c', '#ffffff', 'bold {px} "Nirmala UI", "Segoe UI", sans-serif', 17, 2.5); k.put(magenta, box(17.6, 3, 0.3), f, 2, Y + 0.1, 4.75); k.put(bm, bg, f, 2, Y + 0.1, 4.95, 0, false);
    // The station: a long shed on the viaduct, open at the end the trains enter.
    for (const z of [-7, 7]) { k.put(conc, box(64, 1.4, 5.4), f, 104, Y + 0.6, z); k.put(steelW, box(64, 6.6, 0.4), f, 104, Y + 4.2, z * 1.38); k.put(magenta, box(64.2, 1.1, 0.46), f, 104, Y + 6.4, z * 1.38, 0, false); }
    for (const x of [80, 104, 128]) for (const z of [-8, 8]) k.put(conc, box(1.6, Y, 1.6), f, x, Y / 2, z);
    k.put(steelW, box(0.5, 8, 19), f, 136, Y + 4, 0); k.put(steelW, new THREE.CylinderGeometry(11.5, 11.5, 66, 20, 1, false, -1.05, 2.1).rotateZ(Math.PI / 2).rotateY(0).scale(1, 0.55, 1), f, 104, Y + 4.6, 0);
    const [im, ig] = board(k, ['आई आई टी दिल्ली   IIT DELHI  METRO'], '#1f2a5c', '#ffffff', 'bold {px} "Nirmala UI", "Segoe UI", sans-serif', 26, 2.2); k.put(im, ig, f, 104, Y + 4, 9.9, 0, false); k.put(im, ig.clone().rotateY(Math.PI), f, 104, Y + 4, -9.9, 0, false);
    k.keep(f, 262, 9);
    const a = V(x0, Y + 0.7, 0).applyMatrix4(f), b = V(x1 - 1, Y + 0.7, 0).applyMatrix4(f);
    k.group.add(train([a, a.clone().lerp(b, 0.5), b], trainCar(0xdfe3e6, 0xc2187a, 0xb9c1c7, 4, 21), 6, 21, 17, 0.3, 215));
    for (const s of [2560, 2600, 2640]) { const e = track.poseAt(s, 0), w = V(-14, 0, 0).applyMatrix4(f), u = V(26, 0, 0).applyMatrix4(f); views.push([[e.x, e.y], [w.x, -w.z], 9], [[e.x, e.y], [u.x, -u.z], 9]); }
  }

  /* ------------------------------------------------ the back straight (owner's picks 2026-12-22: footbridge, road signs, painted wall, fest banners) */
  {
    const blue = k.paint(0x1f5fb8, 0.6, 0.3), green = k.paint(0x14703a, 0.7), grey = k.paint(0x7c8288, 0.6, 0.5);
    // 1. Foot-overbridge over the straight, blue steel, stairs both sides, people crossing.
    { const f = k.frame(1800, 1, 0), half = B + 7;
      k.put(blue, box(3.2, 0.5, half * 2 + 3), f, 0, 6.6, 0); k.put(k.paint(0x9aa3a8, 0.8), box(2.8, 0.06, half * 2 + 3), f, 0, 6.88, 0, 0, false);
      for (const x of [-1.6, 1.6]) { k.put(blue, box(0.2, 0.2, half * 2 + 3), f, x, 8.2, 0); for (let z = -half; z <= half; z += 2.4) k.put(blue, box(0.12, 1.6, 0.12).rotateX(0.5), f, x, 7.5, z, 0, false); }
      k.put(blue, box(3.4, 0.25, half * 2 + 3), f, 0, 9.4, 0); const [bm, bg] = board(k, ['हौज़ ख़ास  ·  आई आई टी दिल्ली', 'HAUZ KHAS  ·  IIT DELHI'], '#1f5fb8', '#ffffff', 'bold {px} "Nirmala UI", "Segoe UI", sans-serif', 14, 2); k.put(bm, bg.rotateY(-Math.PI / 2), f, -1.72, 8.2, 0, 0, false);
      for (const e of [-1, 1]) { for (const z of [half - 0.5, half + 2.5]) for (const x of [-2, 2]) k.put(blue, box(0.4, 6.6, 0.4), f, x, 3.3, e * z); k.put(blue, box(14, 0.5, 2.6).rotateZ(-0.43), f, -7.5, 3.4, e * (half + 3.6)); }
      for (let i = 0; i < 9; i++) { const p = V(-0.8 + (i % 2) * 1.6, 0, -half + i * (half * 2 / 8)).applyMatrix4(f); walkers.push({ x: p.x, z: p.z, y: 6.9, facing: 0, light: 1 }); }
      for (const e of [-1, 1]) solid.push([[-16, half - 1], [3, half - 1], [3, half + 5], [-16, half + 5]].map(([x, z]) => { const q = V(x, 0, e * z).applyMatrix4(f); return [q.x, -q.z] as Pt; })); }
    // 2. Big green road signs on cantilevers from the left, counting down to the main gate; large enough to read at speed.
    for (const [s0, d] of [[2050, 900], [2450, 500]] as const) { const f = k.frame(s0, 1, B + 3);
      k.put(grey, cyl(0.45, 0.6, 12, 12), f, 0, 6, 0); k.put(grey, box(0.7, 0.8, 18), f, 0, 12.75, 8.2); k.put(grey, cyl(0.45, 0.45, 1.4, 10), f, 0, 12.4, 0); k.put(grey, box(0.5, 0.5, 9), f, 0, 8.4, 4.4, 0, false);
      const [gm, gg] = board(k, ['आई आई टी दिल्ली मुख्य द्वार', `IIT DELHI MAIN GATE  ${d} m  ↑`, 'Hauz Khas  ·  Munirka  →'], '#14703a', '#ffffff', 'bold {px} "Nirmala UI", "Segoe UI", sans-serif', 17, 5.6); k.put(green, box(0.3, 5.9, 17.4), f, 0.35, 9.4, 11); k.put(gm, gg.rotateY(-Math.PI / 2), f, 0.18, 9.4, 11, 0, false);
      solid.push([0, 1, 2, 3].map((i) => { const q = V((i < 2 ? -1 : 1) * 2, 0, (i % 3 ? 1 : -1) * 2).applyMatrix4(f); return [q.x, -q.z] as Pt; })); }
    // 5. Painted boundary wall on the campus side (right), where the pit lane is not.
    const murals = [0, 1, 2, 3, 4, 5].map((i) => new THREE.MeshStandardMaterial({ map: mural(i * 37 + 5), roughness: 0.9 }));
    for (const [a, b] of [[1680, 1940], [2590, 2655], [2715, 2860]]) for (let s0 = a; s0 < b; s0 += 6) { const f = k.frame(s0, -1, B + 12); k.put(k.paint(0xe6dccb, 0.95), box(6, 3.4, 0.4), f, 0, 1.7, -0.25); k.put(murals[Math.floor(s0 / 6) % 6], new THREE.PlaneGeometry(6, 3.2), f, 0, 1.7, -0.04, 0, false); }
    // 6. Fest banners on every lamp post down the straight, and strings of lights.
    const banners = [['RENDEZVOUS', '#d8262a'], ['TRYST', '#6a1fa0'], ['IIT DELHI GP', '#0d0d0d']].map(([t, c]) => { const cv = document.createElement('canvas'); cv.width = 128; cv.height = 512; const x = cv.getContext('2d', { willReadFrequently: true }); if (x) { x.fillStyle = c; x.fillRect(0, 0, 128, 512); x.fillStyle = '#ffffff'; x.font = 'bold 60px "Segoe UI", sans-serif'; x.translate(64, 256); x.rotate(-Math.PI / 2); x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(t, 0, 0, 480); } const tx = new THREE.CanvasTexture(cv); tx.colorSpace = THREE.SRGBColorSpace; return new THREE.MeshStandardMaterial({ map: tx, roughness: 0.8, side: THREE.DoubleSide }); });
    for (let s0 = Math.ceil(1660 / 42) * 42; s0 < 2860; s0 += 42) for (const side of [1, -1] as const) k.put(banners[(s0 / 42 + (side > 0 ? 0 : 1)) % 3], new THREE.PlaneGeometry(1, 3.6), k.frame(s0, side, B + 1.9), 0.65, 5.6, 0.25, Math.PI / 2, false);
  }

  // IIT Hospital (owner's photos 27 and 28): one storey of red brick under a deep cream roof band, a rubble-stone wall by the entrance,
  // the yellow sign on the roof, a round marigold garden with an ashoka tree. On the right where the owner stopped to point it out.
  {
    const f = k.frame(HOSPITAL_S, -1, B + 24).multiply(new THREE.Matrix4().makeRotationY(0.42)), cream = k.paint(0xeadfc0, 0.9), brick = k.paint(0xa83a2b, 0.95), joint = k.paint(0x8c2e22, 0.95), frameW = k.paint(0xf2f0ea, 0.7), pane = k.paint(0x2b3338, 0.3, 0.2), tar = k.paint(0x55565a, 0.95), rubble = sandstone(k, [150, 128, 100]), metal = k.paint(0xd9d9d4, 0.6);
    const spot = (x: number, z: number): Pt => { const p = V(x, 0, z).applyMatrix4(f); return [p.x, -p.z]; };
    // Walls, brick courses and the cream band all along the roof.
    k.put(brick, box(42, 4, 13), f, 0, 2, -6.5); for (let y = 0.5; y < 4; y += 0.5) k.put(joint, box(42.04, 0.05, 13.04), f, 0, y, -6.5, 0, false);
    k.put(cream, box(44, 2.1, 14.6), f, 0, 5, -6.4); k.put(roofMat, box(43, 0.1, 13.6), f, 0, 6.08, -6.4, 0, false);
    // The covered way at the left end, then tall white-framed windows, high window strips and air conditioners.
    k.put(dark, box(6, 3.7, 0.3), f, -17.6, 1.85, 0.05, 0, false); k.put(frameW, box(0.5, 4, 1.2), f, -14.4, 2, 0.4);
    for (const x of [-12.6, -3.6, 0.8]) { k.put(frameW, box(1.3, 3.1, 0.14), f, x, 2.3, 0.05, 0, false); k.put(pane, box(0.95, 2.75, 0.16), f, x, 2.3, 0.07, 0, false); }
    k.put(frameW, box(1.2, 3.1, 0.14), f, -8.3, 2.3, 0.05, 0, false);
    for (const x of [-10.5, -6, -1.4]) { k.put(frameW, box(2.7, 1.15, 0.14), f, x, 3.25, 0.05, 0, false); for (const e of [-0.64, 0.64]) k.put(pane, box(1.1, 0.85, 0.16), f, x + e, 3.25, 0.07, 0, false); }
    for (const [x, y] of [[-10.6, 1.7], [-5.8, 2.1], [-1.4, 1.5]]) { k.put(metal, box(1.25, 0.8, 0.6), f, x, y, 0.35); k.put(pane, cyl(0.28, 0.28, 0.05, 14).rotateX(Math.PI / 2), f, x + 0.15, y, 0.67, 0, false); }
    // The entrance: white glazed screens, open doors, a thin canopy, green mat.
    k.put(frameW, box(11, 4, 0.2), f, 8, 2, 0.05, 0, false); for (let c = 0; c < 6; c++) for (const y of [0.95, 2.5]) if (c < 4) k.put(pane, box(1.5, 1.25, 0.12), f, 3.5 + c * 1.75, y, 0.12, 0, false);
    k.put(dark, box(3.2, 3.2, 0.14), f, 11.8, 1.6, 0.13, 0, false); k.put(k.paint(0xfff0d0, 0.8, 0, 0.6), box(2.8, 0.25, 0.1), f, 11.8, 2.9, 0.22, 0, false);
    k.put(frameW, box(10, 0.28, 3.4), f, 10.6, 3.75, 1.7); k.put(k.paint(0x2f8a4c, 0.95), box(3, 0.05, 2), f, 11.8, 0.08, 1.4, 0, false);
    k.put(rubble, facadeBox(8, 6.6, 1.1, { ...W.admin, w: 1, h: 1 }), f, 19.2, 3.3, 0.7); k.put(rubble, facadeBox(1.1, 6.6, 6, { ...W.admin, w: 1, h: 1 }), f, 23.2, 3.3, 3.6);
    // The sign on the roof, larger than life so it reads from the car.
    const cv = document.createElement('canvas'); cv.width = 1536; cv.height = 512; const c = cv.getContext('2d', { willReadFrequently: true });
    if (c) { c.fillStyle = '#ead98a'; c.fillRect(0, 0, 1536, 512); c.strokeStyle = '#a8763a'; c.lineWidth = 16; c.strokeRect(8, 8, 1520, 496); c.fillStyle = '#1f55a5'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.font = 'bold 165px "Nirmala UI", sans-serif'; c.fillText('अस्पताल', 768, 115); c.font = 'bold 185px "Segoe UI", Arial, sans-serif'; c.fillText('HOSPITAL', 768, 280, 960); c.font = 'bold 230px "Segoe UI", Arial, sans-serif'; c.fillText('H', 145, 260); c.fillText('H', 1391, 260); c.fillStyle = '#33363a'; c.font = 'bold 90px "Segoe UI", Arial, sans-serif'; c.fillText('IIT, DELHI', 768, 430); }
    const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = aniso;
    k.put(k.paint(0x9a5a2c, 0.8), box(12.5, 4.3, 0.7), f, -2, 9, -1); k.put(new THREE.MeshStandardMaterial({ map: t, emissive: 0xffffff, emissiveMap: t, emissiveIntensity: 0.25, roughness: 0.6 }), new THREE.PlaneGeometry(12.2, 4.05), f, -2, 9, -0.63, 0, false);
    for (const x of [-6, 2]) k.put(dark, box(0.2, 1.4, 0.2), f, x, 6.6, -1, 0, false); k.put(steel, cyl(0.06, 0.09, 8, 6), f, -11, 10, -4, 0, false);
    // Forecourt with the round garden: black-and-white kerb, marigolds, lawn, one ashoka tree.
    for (let x = -21; x < 24; x += 2) for (let z = 1; z < 34; z += 2) if (Math.abs(lat(spot(x, z))) > B + 1.6) k.put(tar, box(2, 0.05, 2), f, x, 0.085, z, 0, false);
    const gx = -7.5, gz = 11, R = 6.2, marigold = [k.paint(0xf08a1c, 0.9), k.paint(0xf5b51f, 0.9), k.paint(0xe2601a, 0.9)], leafy = k.paint(0x3f6b2c, 0.95), fl = new THREE.IcosahedronGeometry(0.2, 0);
    k.put(k.paint(0x7f9a45, 0.95), cyl(R - 0.2, R, 0.35, 36), f, gx, 0.2, gz, 0, false);
    for (let i = 0; i < 44; i++) { const a = i / 44 * Math.PI * 2; k.put(i % 2 ? white : dark, box(0.9, 0.5, 0.4), f, gx + Math.cos(a) * R, 0.25, gz + Math.sin(a) * R, Math.PI / 2 - a, false); }
    for (let i = 0; i < 170; i++) { const a = i * 2.4, r = R - 0.45 - (i % 3) * 0.38; k.put(i % 6 === 0 ? leafy : marigold[i % 3], fl, f, gx + Math.cos(a) * r, 0.5 + (i % 2) * 0.1, gz + Math.sin(a) * r, 0, false); }
    k.put(k.paint(0x5a4634, 1), cyl(0.12, 0.16, 1.2, 6), f, gx + 1, 0.8, gz); for (let i = 0; i < 6; i++) k.put(leafy, new THREE.ConeGeometry(1.35 - i * 0.19, 1.5, 9), f, gx + 1, 1.7 + i * 0.58, gz, i);
    // The white ambulance van, side on to the road.
    const van = f.clone().multiply(new THREE.Matrix4().makeRotationY(0.12).setPosition(6, 0, 8.5)), rim = cyl(0.4, 0.4, 0.24, 14).rotateX(Math.PI / 2);
    k.put(frameW, box(4.6, 1.15, 1.9), van, 0, 0.95, 0); k.put(frameW, box(3.7, 0.95, 1.8), van, 0.4, 1.95, 0); k.put(frameW, box(1.1, 0.8, 1.75).rotateZ(0.62), van, -1.5, 1.7, 0);
    for (const x of [-0.9, 0.45, 1.7]) k.put(pane, box(1.05, 0.62, 1.84), van, x, 1.95, 0, 0, false); k.put(pane, box(0.1, 0.65, 1.5).rotateZ(-0.7), van, -1.9, 1.85, 0, 0, false);
    for (const x of [-1.45, 1.45]) for (const z of [-0.9, 0.9]) k.put(dark, rim, van, x, 0.4, z, 0, false); k.put(red, box(0.45, 0.25, 0.9), van, -0.6, 2.55, 0, 0, false);
    const [am, ag] = letters(k, ['PATIENT TRANSPORT AMBULANCE', 'IIT DELHI'], '#c8321e', 4.3, 0.62); k.put(am, ag, van, 0, 1.18, 0.97, 0, false);
    // A motorbike by the wall, people at the door, a wheelchair.
    const moto = f.clone().multiply(new THREE.Matrix4().setPosition(-11.5, 0, 2.4)); for (const x of [-0.65, 0.65]) k.put(dark, cyl(0.33, 0.33, 0.12, 14).rotateX(Math.PI / 2), moto, x, 0.33, 0, 0, false); k.put(k.paint(0x7a1420, 0.5), box(0.6, 0.35, 0.3), moto, -0.15, 0.85, 0, 0, false); k.put(dark, box(0.75, 0.14, 0.3), moto, 0.45, 0.88, 0, 0, false); k.put(steel, box(0.5, 0.35, 0.28), moto, 0, 0.48, 0, 0, false);
    const chair = f.clone().multiply(new THREE.Matrix4().setPosition(7.4, 0, 2.6)); for (const z of [-0.32, 0.32]) k.put(dark, new THREE.TorusGeometry(0.32, 0.04, 6, 16), chair, 0, 0.36, z, 0, false); k.put(k.paint(0x2a4a8a, 0.8), box(0.5, 0.08, 0.5), chair, 0, 0.55, 0, 0, false);
    { const w = spot(7.4, 2.6); seats.push({ x: w[0], z: -w[1], y: 0.15, facing: 0, light: 1 }); }
    for (const [x, z] of [[10.8, 3], [12.4, 3.4], [5.6, 2.4], [9.2, 5], [-4, 3.4], [15, 6]]) { const q = spot(x, z); if (Math.abs(lat(q)) > B + 3) walkers.push({ x: q[0], z: -q[1], y: 0, facing: rng.next() * 6, light: 1 }); }
    solid.push([spot(-23, -15), spot(25, -15), spot(25, 18), spot(-23, 18)]);
    // Big trees behind it.
    for (const [x, z] of [[-20, -19], [-11, -21], [-1, -20], [9, -21], [19, -19]]) { const q = spot(x, z); if (Math.abs(lat(q)) > B + 6 && !solid.some((o) => inside(q, o))) big.push(new THREE.Matrix4().compose(V(q[0], 0, -q[1]), new THREE.Quaternion().setFromAxisAngle(V(0, 1, 0), x), V(1.3, 1.15, 1.3))); }
  }

  // Rajdhani (owner's photos, 2026-12-22): an open dining hall under a black roof, the big lit sign on two sides, low white wall with a black railing.
  {
    const f = k.frame(from(1858), 1, B + 5.5), black = k.paint(0x17181b, 0.7, 0.3), brickW = k.paint(0x7a4335, 0.95), low = k.paint(0xe6e2da, 0.95), bulb = k.paint(0xfff0cf, 0.5, 0, 2.2), wood = k.paint(0x3a2a22, 0.9), floor = k.paint(0x8c7f72, 0.95), HW = 14, DP = 13;
    const sign = (w: number, h: number): [THREE.Material, THREE.BufferGeometry] => {
      const cv = document.createElement('canvas'); cv.width = 2048; cv.height = Math.round(2048 * h / w); const c = cv.getContext('2d', { willReadFrequently: true }), q = cv.height;
      if (c) { c.fillStyle = '#0c0c0e'; c.fillRect(0, 0, 2048, q); c.textBaseline = 'middle'; c.textAlign = 'center'; c.fillStyle = '#ffffff'; c.font = `bold ${Math.round(q * 0.6)}px Georgia, "Times New Roman", serif`; c.fillText(PORTAL ? 'NIGHT MESS' : 'RAJDHANI', 1024, q * 0.34, 1980); c.font = `bold ${Math.round(q * 0.15)}px "Segoe UI", sans-serif`; c.fillText(PORTAL ? 'OPEN TILL LATE' : 'CHATKARE FOOD', 1000, q * 0.71, 760); c.fillStyle = '#ff2b2b'; c.textAlign = 'left'; c.fillText('MULTI CUISINE', 40, q * 0.88, 800); c.textAlign = 'right'; c.fillText('IIT DELHI', 2010, q * 0.71, 520); c.fillText('CATERING', 2010, q * 0.88, 560); }
      const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = aniso;
      return [new THREE.MeshStandardMaterial({ map: t, emissive: 0xffffff, emissiveMap: t, emissiveIntensity: 1.1, roughness: 0.6 }), new THREE.PlaneGeometry(w, h)];
    };
    k.put(floor, box(HW * 2, 0.3, DP), f, 0, 0.15, -DP / 2, 0, false);
    // Roof on black posts and beams; a brick back wall with the kitchen counter and lit menus.
    k.put(black, box(HW * 2 + 2, 0.35, DP + 2), f, 0, 5.9, -DP / 2); for (let x = -HW; x <= HW + 0.1; x += 5.6) for (const z of [0, -DP / 2]) k.put(black, box(0.22, 5.7, 0.22), f, x, 2.95, z); for (let z = 0; z >= -DP; z -= 2.6) k.put(black, box(HW * 2, 0.18, 0.12), f, 0, 5.6, z, 0, false);
    k.put(brickW, box(HW * 2, 5.6, 0.4), f, 0, 2.9, -DP); k.put(brickW, box(0.4, 5.6, DP), f, HW, 2.9, -DP / 2); k.put(wood, box(15, 1.2, 1), f, 2, 0.9, -DP + 2);
    const menu: [number, string, string][] = [[-9, 'NORTH INDIAN', '#c8261e'], [-2.5, 'CHINESE', '#1f7a3c'], [4, 'SOUTH INDIAN', '#d98414'], [10.2, 'ROLLS & SHAKES', '#7a2fa0']];
    for (const [x, t, bg] of menu) { const [mm, mg] = board(k, [t], bg, '#fff6dc', 'bold {px} "Segoe UI", sans-serif', 5, 0.9); (mm as THREE.MeshStandardMaterial).emissive.set(bg); (mm as THREE.MeshStandardMaterial).emissiveIntensity = 0.8; k.put(mm, mg, f, x, 3.9, -DP + 0.25, 0, false); k.put(k.paint(0xffdca0, 0.7, 0, 1), box(5, 1.2, 0.08), f, x, 2.7, -DP + 0.25, 0, false); }
    // Low white wall and the black railing, with the entrance gap at the right.
    const fence = (g: THREE.Matrix4, L: number) => { k.put(low, box(L, 0.75, 0.35), g, 0, 0.38, 0); for (const y of [0.95, 1.75]) k.put(black, box(L, 0.07, 0.07), g, 0, y, 0, 0, false); for (let x = -L / 2; x <= L / 2; x += 0.7) k.put(black, box(0.05, 1, 0.05), g, x, 1.3, 0, 0, false); };
    fence(f.clone().multiply(new THREE.Matrix4().setPosition(-2.5, 0, 0.7)), HW * 2 - 5); fence(f.clone().multiply(new THREE.Matrix4().makeRotationY(-Math.PI / 2).setPosition(-HW - 0.3, 0, -DP / 2)), DP);
    // Rows of dark tables and chairs with people eating, bulbs on strings above them.
    for (let r = 0; r < 3; r++) for (let i = 0; i < 7; i++) {
      const x = -11.8 + i * 3.7, z = -1.9 - r * 3; k.put(wood, box(1.7, 0.08, 0.95), f, x, 1.08, z, 0, false); k.put(black, box(0.1, 0.78, 0.6), f, x, 0.68, z, 0, false); k.put(low, cyl(0.17, 0.17, 0.05, 10), f, x - 0.35, 1.15, z, 0, false); k.put(brickW, cyl(0.17, 0.17, 0.05, 10), f, x + 0.35, 1.15, z, 0, false);
      for (const e of [-0.5, 0.5]) for (const d of [-0.85, 0.85]) { k.put(black, box(0.42, 0.06, 0.42), f, x + e, 0.75, z + d, 0, false); k.put(black, box(0.42, 0.5, 0.05), f, x + e, 1.02, z + d * 1.24, 0, false); if (rng.next() < 0.62) { const p = V(x + e, 0, z + d).applyMatrix4(f); seats.push({ x: p.x, z: p.z, y: 0.36, facing: 0, light: 1.15 }); } }
      k.put(black, box(0.02, 1.1, 0.02), f, x, 5, z, 0, false); k.put(bulb, new THREE.SphereGeometry(0.17, 8, 6), f, x, 4.4, z, 0, false);
    }
    for (let i = 0; i < 40; i++) k.put(bulb, new THREE.SphereGeometry(0.09, 6, 4), f, -HW + i * (HW * 2 / 39), 5.45 - Math.abs(Math.sin(i * 0.42)) * 0.45, 0.75, 0, false);
    // The sign: huge, over the front, and again on the end the cars come from.
    const [sm, sgm] = sign(19, 5); k.put(black, box(19.5, 5.4, 0.4), f, -3.5, 7, 1.1); k.put(sm, sgm, f, -3.5, 7, 1.34, 0, false);
    const [em2, eg2] = sign(12.4, 4); k.put(black, box(0.4, 4.4, 12.9), f, -HW - 1.2, 6.9, -DP / 2 + 0.4); k.put(em2, eg2.rotateY(-Math.PI / 2), f, -HW - 1.44, 6.9, -DP / 2 + 0.4, 0, false);
    // The pink banner on the railing, brass pots, plants, the blue no-parking sign.
    const [pm, pg] = board(k, PORTAL ? ['Night Mess', 'Open till late'] : ['Rajdhani', 'Chatkare Food · IIT DELHI'], '#c23a6a', '#fff2f6', 'bold {px} "Segoe UI", sans-serif', 4.6, 1.3); k.put(pm, pg, f, 5, 1.35, 0.95, 0, false);
    for (const x of [-5.4, -4.3]) k.put(k.paint(0xc9983a, 0.35, 0.7), new THREE.SphereGeometry(0.45, 12, 8), f, x, 1.2, 0.1, 0, false); for (let i = 0; i < 7; i++) k.put(hedge, new THREE.IcosahedronGeometry(0.42, 1), f, -12.5 + i * 2.5, 0.95, 0.35, 0, false);
    { const [nm, ng] = board(k, ['P', 'NO PARKING'], '#1f5fc0', '#ffffff', 'bold {px} "Segoe UI", sans-serif', 1.3, 1.5); k.put(steel, cyl(0.05, 0.05, 2.6, 6), f, 9.5, 1.3, 2.6, 0, false); k.put(nm, ng, f, 9.5, 2.5, 2.66, 0, false); k.put(k.paint(0xd8262a, 0.7), new THREE.TorusGeometry(0.36, 0.06, 6, 20), f, 9.5, 2.85, 2.7, 0, false); }
    const spot = (x: number, z: number): Pt => { const p = V(x, 0, z).applyMatrix4(f); return [p.x, -p.z]; };
    for (let i = 0; i < 8; i++) { const q = spot(9 + rng.next() * 5, 1.4 + rng.next() * 1.4); if (Math.abs(lat(q)) > B + 1.5) walkers.push({ x: q[0], z: -q[1], y: 0, facing: rng.next() * 6, light: 1 }); }
    solid.push([spot(-HW - 2, -DP - 1), spot(HW + 1, -DP - 1), spot(HW + 1, 1.6), spot(-HW - 2, 1.6)]);
    // Shade trees behind it, as in the photo.
    for (const [x, z] of [[-10, -17], [-2, -18], [6, -17], [13, -18]]) { const q = spot(x, z); if (Math.abs(lat(q)) > B + 6 && !solid.some((o) => inside(q, o))) big.push(new THREE.Matrix4().compose(V(q[0], 0, -q[1]), new THREE.Quaternion().setFromAxisAngle(V(0, 1, 0), x), V(1.25, 1.2, 1.25))); }
  }

  // Q9: brick-pillar gates with white grilles off Hostel Road.
  for (const [s, side] of [[from(1830), -1], [from(1925), -1], [from(2010), 1], [from(2080), -1]] as const) {
    const f = k.frame(s, side, B + 6), o = V(0, 0, 0).applyMatrix4(f); if (solid.some((p) => inside([o.x, -o.z], p))) continue;
    for (const x of [-3, 3]) k.put(brickRed, box(1, 2.8, 1), f, x, 1.4, 0);
    for (const x of [-1.5, 1.5]) k.put(grille, box(2.8, 1.9, 0.06), f, x, 1.05, -0.8, x > 0 ? 0.5 : -0.5, false);
    for (const x of [-8, 8]) k.put(brickRed, box(10, 1.6, 0.35), f, x, 0.8, 0);
  }

  // The shrub line along the (invisible) track edge, all round the lap except in the pit lane and under buildings.
  {
    const shades = [hedge, k.paint(0x4a7a34, 0.95), k.paint(0x355f27, 0.95)], bush = new THREE.IcosahedronGeometry(1, 1);
    bush.setAttribute('normal', bush.getAttribute('position').clone()); // rounded shading
    for (const side of [1, -1] as const) for (let s = 0; s < track.length; s += 4) {
      if (side === -1 && track.pit) { const d = track.pit.rel(s); if (d > track.pit.def.entryS - 10 && d < track.pit.def.exitS + 10) continue; }
      const f = k.frame(s, side, B + 0.6), o = V(0, 0, 0).applyMatrix4(f); if (solid.some((p) => inside([o.x, -o.z], p))) continue;
      if (Math.abs(lat([o.x, -o.z])) < B + 0.2) continue; // folded inside a tight corner, over the road
      // Two or three rounded bushes per 4 m, about knee high, with small gaps: low enough to see the path and people behind.
      for (let x = -1.6; x < 2; x += 1.3 + rng.next() * 0.5) {
        const r = 0.55 + rng.next() * 0.25, g = bush.clone().scale(r * (1.1 + rng.next() * 0.3), r * (0.75 + rng.next() * 0.2), r);
        if (opened(s, side)) g.scale(1, 0.45, 0.8);
        k.put(shades[Math.floor(rng.next() * 3)], g, f, x, r * (opened(s, side) ? 0.15 : 0.45), (rng.next() - 0.5) * 0.3, rng.next() * 3, false);
      }
    }
  }

  /* ------------------------------------------------ life round the buildings near the track: paths, cycles, bins, people */
  {
    const path = k.paint(0xc4bcae, 0.95), binB = k.paint(0x2f6fb0, 0.8), binG = k.paint(0x3d9a62, 0.8), tyre = k.paint(0x1c1c1c, 0.9);
    const cycleCols = [k.paint(0x222222, 0.6), k.paint(0xb02a2a, 0.6), k.paint(0x2a5ab0, 0.6), k.paint(0x6a6e72, 0.5, 0.5)];
    const wheel = new THREE.CylinderGeometry(0.33, 0.33, 0.05, 10).rotateX(Math.PI / 2);
    for (const { poly, hostel } of lively) {
      // A paved apron round the building, kept off the track.
      const apron = scaled(poly, 1.0 + 6 / Math.max(10, Math.sqrt(Math.abs(poly.reduce((a, q, i) => { const n = poly[(i + 1) % poly.length]; return a + q[0] * n[1] - n[0] * q[1]; }, 0) / 2))));
      if (gap(apron) > B + 2) k.put(path, roof(apron, 0.025), I, 0, 0, 0, 0, false);
      // The longest wall: cycles parked along it, bins at its end, people about.
      let best = 0, bl = 0; for (let i = 0; i < poly.length; i++) { const a = poly[i], q = poly[(i + 1) % poly.length], l = Math.hypot(q[0] - a[0], q[1] - a[1]); if (l > bl) { bl = l; best = i; } }
      const a = poly[best], q = poly[(best + 1) % poly.length], ux = (q[0] - a[0]) / bl, uy = (q[1] - a[1]) / bl, c = centre(poly);
      let nx = -uy, ny = ux; if ((a[0] - c[0]) * nx + (a[1] - c[1]) * ny < 0) { nx = -nx; ny = -ny; }
      const ang = Math.atan2(uy, ux), n = Math.min(hostel ? 22 : 10, Math.floor(bl / 0.8) - 4);
      k.detail = true;
      for (let i = 0; i < n; i++) {
        const t = 2 + i * 0.75 + (rng.next() - 0.5) * 0.2, x = a[0] + ux * t + nx * 2.2, y = a[1] + uy * t + ny * 2.2;
        if (Math.abs(lat([x, y])) < B + 1.5) continue;
        const f = k.at(x, -y, ang + Math.PI / 2 + (rng.next() - 0.5) * 0.2), col = cycleCols[Math.floor(rng.next() * 4)];
        for (const z of [-0.52, 0.52]) k.put(tyre, wheel, f, 0, 0.34, z, Math.PI / 2, false);
        k.put(col, box(0.05, 0.05, 1.05), f, 0, 0.6, 0, 0, false); k.put(col, box(0.05, 0.5, 0.05), f, 0, 0.62, -0.1, 0, false); k.put(col, box(0.5, 0.04, 0.04), f, 0, 0.95, 0.45, 0, false);
      }
      k.detail = false;
      const e = [q[0] + nx * 2.4 - ux * 1.5, q[1] + ny * 2.4 - uy * 1.5] as Pt;
      if (Math.abs(lat(e)) > B + 1.5) { k.put(binB, cyl(0.35, 0.3, 0.9, 8), I, e[0], 0.45, -e[1]); k.put(binG, cyl(0.35, 0.3, 0.9, 8), I, e[0] - ux * 0.9, 0.45, -(e[1] - uy * 0.9)); }
      const people = hostel ? 6 : 4;
      for (let i = 0; i < people; i++) { const t = rng.next() * bl, d = 3 + rng.next() * 5, x = a[0] + ux * t + nx * d, y = a[1] + uy * t + ny * d; if (Math.abs(lat([x, y])) > B + 1.5 && !solid.some((p) => inside([x, y], p))) seats.push({ x, z: -y, y: 0, facing: rng.next() * 6.28, light: 1 }); }
    }
  }

  /* ------------------------------------------------ the roadside as the driver sees it: footpath, people, signs, scooters, stalls, low walls */
  {
    // Between the main gate and Himadri Circle there are only trees and bushes (owner, 2026-12-21).
    const quiet = (s: number) => s < from(900) || s > track.length - 14;
    const isFree = (s: number, side: 1 | -1, l: number) => { const q = track.poseAt(s, side * l); return !solid.some((p) => inside([q.x, q.y], p)) && Math.abs(lat([q.x, q.y])) > l - 1.5; };
    const inAvenue = (s: number) => avenue.some(([a, b]) => s > a && s < b);
    const pitSkip = (s: number, side: number) => side === -1 && !!track.pit && (() => { const d = track.pit!.rel(s); return d > track.pit!.def.entryS - 20 && d < track.pit!.def.exitS + 20; })();
    const signs = [['छात्रावास', 'HOSTELS →'], ['मुख्य भवन', '← MAIN BUILDING'], ['छात्र गतिविधि केंद्र', 'SAC →'], ['व्याख्यान कक्ष', '← LECTURE HALL COMPLEX'], ['अस्पताल', 'HOSPITAL →'], ['पुस्तकालय', '← CENTRAL LIBRARY'], ['धीरे चलें', 'DRIVE SLOW  ·  20'], ['हॉर्न न बजाएं', 'NO HONKING']].map((l) => board(k, l, '#1d4f91', '#ffffff', 'bold {px} "Nirmala UI", "Segoe UI", sans-serif', 3.2, 1.3));
    const pole = k.paint(0x6d7378, 0.5, 0.5), tyreM = k.paint(0x1b1b1b, 0.9), seatM = k.paint(0x2a2622, 0.8), stone = k.paint(0xb3aa98, 0.95);
    const scoot = [0xd8d8d4, 0x1f3c78, 0xb3262b, 0x262626, 0x8a8f94, 0x3a6e44].map((c) => k.paint(c, 0.45, 0.2));
    const rick = k.paint(0x2f8a4a, 0.6), rickRoof = k.paint(0x1a1a1a, 0.8), awning = [k.paint(0xd23b2a, 0.8), k.paint(0x2c6ab0, 0.8), k.paint(0xe0a020, 0.8)];
    const flowers = [k.paint(0xe0412f, 0.9), k.paint(0xf3b51d, 0.9), k.paint(0xf07ab0, 0.9), k.paint(0xf4f0e8, 0.9)];
    const wheelG = new THREE.CylinderGeometry(0.24, 0.24, 0.1, 10).rotateX(Math.PI / 2);
    const walk = (s: number, side: 1 | -1, l: number, n: number) => { for (let i = 0; i < n; i++) { const p = V(0, 0, 0).applyMatrix4(k.frame(s + (rng.next() - 0.5) * 3, side, l + (rng.next() - 0.5) * 1.2)); walkers.push({ x: p.x, z: p.z, y: 0, facing: 0, light: 1 }); } };
    const wild = [0x3d6b2c, 0x4f7f34, 0x5f8a3a, 0x2f5a26].map((c) => k.paint(c, 0.95)), blob = new THREE.IcosahedronGeometry(1, 1); blob.setAttribute('normal', blob.getAttribute('position').clone());
    for (const side of [1, -1] as const) for (let s = 6; s < from(835); s += 1.6) for (let j = 0; j < 2; j++) {
      const l = B + 4.6 + rng.next() * 16; if (!isFree(s, side, l)) continue;
      const r = 0.6 + rng.next() * 0.9, g = blob.clone().scale(r * 1.25, r, r * 1.1), f = k.frame(s + rng.next(), side, l);
      k.put(wild[Math.floor(rng.next() * 4)], g, f, 0, r * 0.55, 0, rng.next() * 6, false);
      if (rng.next() < 0.18) k.put(flowers[Math.floor(rng.next() * 4)], blob.clone().scale(0.3, 0.25, 0.3), f, 0, r * 1.5, 0, 0, false);
    }
    // Flowers along both sides from the gate to the Academic Complex (owner's map), in blocks of one colour.
    const bloomG = new THREE.IcosahedronGeometry(0.27, 0);
    for (const side of [1, -1] as const) for (let s = 8; s < from(872); s += 0.75) { if (!isFree(s, side, B + 1.9)) continue; const f = k.frame(s, side, B + 1.75), c = flowers[Math.floor(s / 9) % 4]; for (let j = 0; j < 2; j++) k.put(c, bloomG, f, j * 0.35, 0.62 + rng.next() * 0.25, -j * 0.4, 0, false); }
    for (const side of [1, -1] as const) {
      // Footpath just behind the hedge (the avenues have their own), with people walking on it.
      for (let s = 0; s < track.length; s += 4) {
        if (pitSkip(s, side) || inAvenue(s) || !isFree(s, side, B + 2.9)) continue;
        k.put(paving, box(4.1, 0.06, 2.2), k.frame(s, side, B + 2.9), 0, 0.03, 0, 0, false);
      }
      // Low brick boundary wall with white coping further back, broken for gates every so often.
      for (let s = 0; s < track.length; s += 4) {
        if (pitSkip(s, side) || quiet(s) || opened(s, side) || Math.floor(s / 60) % 4 === 3 || !isFree(s, side, B + 17) || !isFree(s + 4, side, B + 17)) continue;
        const f = k.frame(s, side, B + 17);
        k.put(brickRed, box(4.05, 0.75, 0.35), f, 0, 0.375, 0); k.put(white, box(4.1, 0.1, 0.45), f, 0, 0.8, 0, 0, false);
      }
      // Something every 20–35 m: a bench, a sign, parked scooters, an e-rickshaw, a chai stall or a flower bed; people on the path.
      for (let s = 10 + rng.next() * 15; s < track.length; s += 20 + rng.next() * 15) {
        if (pitSkip(s, side) || quiet(s) || opened(s, side)) continue;
        if (isFree(s, side, B + 2.9) && rng.next() < 0.75) walk(s, side, B + 2.9, 1 + Math.floor(rng.next() * 3));
        const l = B + 6.5; if (!isFree(s, side, l) || !isFree(s - 3, side, l) || !isFree(s + 3, side, l)) continue;
        const f = k.frame(s, side, l), pick = rng.next();
        if (pick < 0.18) { // bench with people
          k.put(stone, box(2, 0.1, 0.55), f, 0, 0.45, 0); k.put(stone, box(2, 0.5, 0.08), f, 0, 0.75, -0.27); for (const x of [-0.8, 0.8]) k.put(stone, box(0.12, 0.45, 0.5), f, x, 0.22, 0, 0, false);
          for (let i = 0, n = 1 + Math.floor(rng.next() * 2); i < n; i++) { const p = V(-0.5 + i, 0, 0).applyMatrix4(f); seats.push({ x: p.x, z: p.z, y: 0.12, facing: 0, light: 1 }); }
        } else if (pick < 0.36) { // blue campus sign
          const [m, g] = signs[Math.floor(rng.next() * signs.length)];
          for (const x of [-1.3, 1.3]) k.put(pole, box(0.09, 2.6, 0.09), f, x, 1.3, -0.05, 0, false);
          k.put(m, g, f, 0, 2.1, 0.01, 0, false); k.put(pole, box(3.25, 1.35, 0.04), f, 0, 2.1, -0.03, 0, false);
        } else if (pick < 0.58) { // parked scooters and motorbikes
          k.detail = true;
          for (let i = 0, n = 3 + Math.floor(rng.next() * 4); i < n; i++) {
            const x = -3 + i * 0.95, c = scoot[Math.floor(rng.next() * scoot.length)], a = 0.25 * (rng.next() - 0.5);
            const g = k.frame(s + x, side, l); 
            k.put(c, box(0.42, 0.55, 1.35), g, 0, 0.62, 0, Math.PI / 2 + a, false); k.put(seatM, box(0.36, 0.12, 0.6), g, 0, 0.95, 0, Math.PI / 2 + a, false);
            k.put(tyreM, wheelG, g, 0, 0.24, 0, a, false);
          }
          k.detail = false;
        } else if (pick < 0.7) { // e-rickshaw waiting with its driver
          k.put(rick, box(2.6, 1.1, 1.2), f, 0, 0.85, 0); k.put(rickRoof, box(2.8, 0.08, 1.35), f, 0, 1.95, 0, 0, false);
          for (const x of [-1.2, 1.2]) k.put(pole, box(0.05, 0.6, 0.05), f, x, 1.65, 0.55, 0, false);
          for (const x of [-0.9, 0.9]) k.put(tyreM, wheelG, f, x, 0.26, 0.6, Math.PI / 2, false);
          walk(s + 2, side, l + 1.5, 1);
        } else if (pick < 0.84) { // chai stall with an awning and a few people
          const a = awning[Math.floor(rng.next() * 3)];
          k.put(white, box(2.6, 1.1, 1.4), f, 0, 0.55, -0.3); k.put(a, box(3.4, 0.08, 2.4), f, 0, 2.3, 0.2, 0, false);
          for (const x of [-1.5, 1.5]) k.put(pole, box(0.06, 2.3, 0.06), f, x, 1.15, 1.3, 0, false);
          walk(s, side, l + 1.6, 2 + Math.floor(rng.next() * 3));
        } else { // flower bed in a brick border
          k.put(brickRed, box(5, 0.3, 2), f, 0, 0.15, 0); k.put(hedge, box(4.7, 0.36, 1.7), f, 0, 0.2, 0, 0, false);
          k.detail = true; for (let i = 0; i < 18; i++) k.put(flowers[Math.floor(rng.next() * 4)], box(0.3, 0.2, 0.3), f, -2.1 + rng.next() * 4.2, 0.42, -0.7 + rng.next() * 1.4, 0, false); k.detail = false;
        }
      }
    }
  }

  /* ------------------------------------------------ lamps, trees */
  for (let s = 0; s < track.length; s += 42) for (const side of [1, -1] as const) {
    const f = k.frame(s, side, B + 1.9), o = V(0, 0, 0).applyMatrix4(f); if (solid.some((p) => inside([o.x, -o.z], p))) continue;
    k.put(steel, cyl(0.08, 0.15, 9, 7), f, 0, 4.5, 0, 0, false); k.put(steel, box(0.1, 0.1, 2.6), f, 0, 9, 1.2, 0, false); k.light(f, 0, 8.8, 2.4);
  }
  const near: THREE.Matrix4[] = [], far: THREE.Matrix4[] = [];
  const tree = (list: THREE.Matrix4[], x: number, y: number, r: number) => {
    if (inView(x, y) || inOpen(x, y) || !k.free(x, -y, r) || solid.some((p) => inside([x, y], p))) return;
    const h = 0.8 + rng.next() * 0.6; list.push(new THREE.Matrix4().compose(V(x, 0, -y), new THREE.Quaternion().setFromAxisAngle(V(0, 1, 0), rng.next() * 6.28), V(h, h, h)));
  };
  for (let s = 0; s < track.length; s += 11) for (const side of [1, -1] as const) if (rng.next() < 0.75) { const p = track.poseAt(s, side * (B + 4.5 + rng.next() * 5)); tree(near, p.x, p.y, 1.5); }
  for (let i = 0; i < 1400; i++) { const p = track.poseAt(rng.next() * track.length, (rng.next() < 0.5 ? 1 : -1) * (B + 16 + rng.next() * 300)); tree(far, p.x, p.y, 3); }
  const leaf = treeMaterials(aniso).leaf, col = new THREE.Color(), trunk = cyl(0.17, 0.36, 8.6, 7).translate(0, 4.3, 0), crown = broadleafCrown(21);
  const local = new THREE.Matrix4().compose(V(0, 5.1, 0), new THREE.Quaternion(), V(3.9, 3.5, 3.9));
  const plant = (geo: THREE.BufferGeometry, mat: THREE.Material, list: THREE.Matrix4[], loc: THREE.Matrix4 | null, tint: boolean, cast: boolean) => {
    // In tiles, so trees behind the camera are not drawn.
    const tiles = new Map<string, THREE.Matrix4[]>(); for (const x of list) { const key = `${Math.floor(x.elements[12] / 260)}|${Math.floor(x.elements[14] / 260)}`; (tiles.get(key) ?? tiles.set(key, []).get(key)!).push(x); }
    for (const part of tiles.values()) { const im = new THREE.InstancedMesh(geo, mat, part.length), t = new THREE.Matrix4(); part.forEach((x, i) => { im.setMatrixAt(i, loc ? t.multiplyMatrices(x, loc) : x); if (tint) im.setColorAt(i, col.setHSL(0.19 + rng.next() * 0.08, 0.26 + rng.next() * 0.1, 0.28 + rng.next() * 0.1)); }); im.castShadow = cast; im.receiveShadow = true; im.computeBoundingSphere(); k.group.add(im); }
  };
  near.push(...big, ...planted);
  for (const [list, cast] of [[near, true], [far, false]] as const) { plant(trunk, k.paint(0x4d4034, 1), list, null, false, cast); plant(crown, leaf, list, local, true, cast); }

  k.group.add(buildCrowd(seats, aniso, 11, [3, 0.3]));
  k.group.add(buildCrowd(walkers, aniso, 23, undefined, true));
  k.finish();
  return k.group;
}

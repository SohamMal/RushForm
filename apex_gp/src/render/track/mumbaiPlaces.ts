import * as THREE from 'three';
import type { CityKit, Frame } from './cityKit';
import { shivajiSculpture } from './shivajiMaharaj';

/**
 * Mumbai places that need more care than a street block (visual only): the Gateway, the equestrian statue of
 * Chhatrapati Shivaji Maharaj, the Mumba Aai mandir, the vada pav stall and the sea-front tetrapods.
 * The statue and the temple stand back from the road, behind their own garden or steps, with no adverts on them.
 */
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const box = (w: number, h: number, d: number) => new THREE.BoxGeometry(w, h, d);
const cyl = (r0: number, r1: number, h: number, n = 16) => new THREE.CylinderGeometry(r0, r1, h, n);
const ball = (r: number, n = 14) => new THREE.SphereGeometry(r, n, Math.round(n * 0.7));
const dome = (r: number, tall = 1, n = 20) => new THREE.SphereGeometry(r, n, 9, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, tall, 1);

/** Material from a drawn tile that repeats every `size` metres (for geometry whose uv is in metres). */
export function tiled(k: CityKit, size: number, draw: (c: CanvasRenderingContext2D, n: number) => void): THREE.MeshStandardMaterial {
  const cv = document.createElement('canvas'); cv.width = cv.height = 256;
  const c = cv.getContext('2d', { willReadFrequently: true }); if (c) draw(c, 256);
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(1 / size, 1 / size); t.anisotropy = k.aniso;
  return new THREE.MeshStandardMaterial({ map: t, roughness: 0.85, side: THREE.DoubleSide });
}

/** Painted board with one line of lettering. */
export function sign(k: CityKit, f: Frame, text: string, w: number, h: number, x: number, y: number, z: number, bg: string, fg: string, glow = 0.35, ry = 0): void {
  const cv = document.createElement('canvas'); cv.width = 1024; cv.height = Math.round(1024 * h / w);
  const c = cv.getContext('2d', { willReadFrequently: true });
  if (c) {
    c.fillStyle = bg; c.fillRect(0, 0, cv.width, cv.height);
    c.strokeStyle = fg; c.lineWidth = 6; c.strokeRect(9, 9, cv.width - 18, cv.height - 18);
    c.fillStyle = fg; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.font = `bold ${Math.round(cv.height * 0.56)}px "Nirmala UI", "Noto Sans Devanagari", sans-serif`;
    c.fillText(text, cv.width / 2, cv.height * 0.54, cv.width - 60);
  }
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = k.aniso;
  k.put(new THREE.MeshStandardMaterial({ map: t, emissive: 0xffffff, emissiveMap: t, emissiveIntensity: glow, roughness: 0.7 }), new THREE.PlaneGeometry(w, h), f, x, y, z, ry, false);
}

/** Tapered limb between two points, with rounded ends. */
function limb(k: CityKit, m: THREE.Material, f: Frame, a: THREE.Vector3, b: THREE.Vector3, r0: number, r1: number): void {
  const d = b.clone().sub(a), g = cyl(r1, r0, d.length(), 10);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), d.normalize()));
  const c = a.clone().add(b).multiplyScalar(0.5);
  k.put(m, g, f, c.x, c.y, c.z);
  k.put(m, ball(r0, 10), f, a.x, a.y, a.z); k.put(m, ball(r1, 10), f, b.x, b.y, b.z);
}

export const pointed = (x: number, w: number, h: number) => {
  const p = new THREE.Path(); p.moveTo(x - w / 2, 0.01); p.lineTo(x - w / 2, h * 0.6);
  p.quadraticCurveTo(x - w / 2, h * 0.88, x, h); p.quadraticCurveTo(x + w / 2, h * 0.88, x + w / 2, h * 0.6);
  p.lineTo(x + w / 2, 0.01); p.closePath();
  return p;
};

/** The Gateway on the harbour: honey basalt, a deep stepped arch open to the sea, carved bands, screens and four turrets. */
export function gateway(k: CityKit, s: number): void {
  const f = k.frame(s, 1, k.B + 35);
  const stone = tiled(k, 8, (c, n) => {
    c.fillStyle = '#d9ad6c'; c.fillRect(0, 0, n, n);
    for (let r = 0; r < 8; r++) for (let i = -1; i < 5; i++) {
      const v = k.rng.next(), x = i * 64 + (r % 2) * 32;
      c.fillStyle = v < 0.5 ? `rgba(120,76,36,${0.08 + v * 0.3})` : `rgba(255,226,170,${(v - 0.5) * 0.5})`; c.fillRect(x, r * 32, 63, 31);
      c.fillStyle = 'rgba(92,58,28,0.5)'; c.fillRect(x, r * 32, 64, 1.6); c.fillRect(x, r * 32, 1.6, 32);
    }
  });
  const carved = tiled(k, 1.6, (c, n) => { // band of rosettes
    c.fillStyle = '#e9c58c'; c.fillRect(0, 0, n, n); c.fillStyle = '#a8753c'; c.fillRect(0, 0, n, 14); c.fillRect(0, n - 14, n, 14);
    c.translate(n / 2, n / 2);
    for (let i = 0; i < 8; i++) { c.rotate(Math.PI / 4); c.fillStyle = i % 2 ? '#b5824a' : '#95632f'; c.beginPath(); c.ellipse(0, -52, 19, 40, 0, 0, 7); c.fill(); }
    c.fillStyle = '#f5dcae'; c.beginPath(); c.arc(0, 0, 22, 0, 7); c.fill();
  });
  const jali = tiled(k, 1.5, (c, n) => { // pierced stone screen
    c.fillStyle = '#5a3a20'; c.fillRect(0, 0, n, n); c.strokeStyle = '#e8c48a'; c.lineWidth = 26;
    for (const [x, y] of [[0, 0], [n, 0], [0, n], [n, n], [n / 2, n / 2]]) { c.beginPath(); for (let i = 0; i <= 6; i++) c.lineTo(x + Math.cos(i * 1.0472) * 78, y + Math.sin(i * 1.0472) * 78); c.stroke(); }
  });
  const pale = k.paint(0xf0d19a, 0.8), deck = k.paint(0xb9a688, 0.95), shade = k.paint(0xb98549, 0.9), gold = k.paint(0xe9b64a, 0.35, 0.7, 0.25);
  // Box with its uv in metres, so the stone courses stay the same size everywhere.
  const block = (m: THREE.Material, w: number, h: number, d: number, x: number, y: number, z: number, cast = true) => {
    const g = box(w, h, d), uv = g.getAttribute('uv');
    for (let i = 0; i < uv.count; i++) { const n = Math.floor(i / 4); uv.setXY(i, uv.getX(i) * (n < 2 ? d : w), uv.getY(i) * (n === 2 || n === 3 ? d : h)); }
    k.put(m, g, f, x, y, z, 0, cast);
  };
  const wall = (W: number, H: number, d: number, holes: THREE.Path[], x: number, y: number, z: number, m: THREE.Material) => {
    const sh = new THREE.Shape([new THREE.Vector2(-W / 2, 0), new THREE.Vector2(W / 2, 0), new THREE.Vector2(W / 2, H), new THREE.Vector2(-W / 2, H)]);
    sh.holes.push(...holes);
    k.put(m, new THREE.ExtrudeGeometry(sh, { depth: d, bevelEnabled: false, curveSegments: 16 }), f, x, y, z - d / 2);
  };
  // Jetty, steps and plinth.
  k.put(deck, box(104, 0.5, 48), f, 0, 0.15, 0, 0, false);
  for (let i = 0; i < 3; i++) k.put(pale, box(66 - i * 2, 0.5, 25 - i * 2), f, 0, 0.6 + i * 0.5, 0);
  const Y = 1.9;
  // Centre: nested frames make the arch step inwards on both faces.
  wall(25, 31, 12, [pointed(0, 12.5, 21)], 0, Y, 0, stone);
  for (const z of [-1, 1]) {
    wall(25, 31, 1.4, [pointed(0, 14.4, 22.6)], 0, Y, z * 6.7, stone);
    wall(20, 27.4, 0.9, [pointed(0, 16, 24)], 0, Y, z * 7.8, carved);
    wall(18.6, 26.6, 0.5, [pointed(0, 16.4, 24.4)], 0, Y, z * 8.4, pale);
    for (const x of [-11.2, 11.2]) for (const y of [4, 11, 18]) block(jali, 1.7, 4.6, 0.2, x, Y + y + 1, z * 7.5, false);
    for (let i = -4; i <= 4; i++) wall(2, 2.6, 0.3, [pointed(0, 1.3, 2)], i * 2.2, Y + 27.9, z * 7.6, pale);
  }
  block(carved, 26.4, 1.6, 17, 0, Y + 31.4, 0);
  // Deep eaves on brackets, then battlements.
  block(pale, 29, 0.5, 19.6, 0, Y + 32.4, 0);
  for (let x = -12.5; x <= 12.5; x += 1.9) for (const z of [-8.9, 8.9]) block(shade, 0.5, 1.2, 0.9, x, Y + 31.6, z, false);
  const merlon = new THREE.ConeGeometry(0.75, 1.9, 4).rotateY(Math.PI / 4);
  for (let x = -12; x <= 12; x += 1.6) for (const z of [-8, 8]) k.put(pale, merlon, f, x, Y + 33.6, z, 0, false);
  // Side halls: three arches each on the road and sea faces, screens above them.
  for (const side of [-1, 1]) {
    const x = side * 20.5, W = 16;
    wall(W, 18.5, 13, [pointed(-5, 3.6, 9.6), pointed(0, 4.2, 11.4), pointed(5, 3.6, 9.6)], x, Y, 0, stone);
    for (const z of [-1, 1]) {
      wall(W, 13, 0.5, [pointed(-5, 4.2, 10.4), pointed(0, 4.8, 12.2), pointed(5, 4.2, 10.4)], x, Y, z * 6.8, carved);
      for (const dx of [-5, 0, 5]) block(jali, 3.4, 2.8, 0.2, x + dx, Y + 15.4, z * 6.65, false);
    }
    block(carved, W + 0.8, 1.1, 14.2, x, Y + 18.8, 0); block(pale, W + 2.6, 0.45, 16.4, x, Y + 19.6, 0);
    for (let i = -4; i <= 4; i++) for (const z of [-7, 7]) k.put(pale, merlon, f, x + i * 1.75, Y + 20.6, z, 0, false);
  }
  // Four turrets, ringed and fluted, each with an open lantern and dome.
  for (const x of [-12.6, 12.6]) for (const z of [-8, 8]) {
    const around = (r: number, i: number): [number, number] => [x + Math.cos(i * 0.785) * r, z + Math.sin(i * 0.785) * r];
    k.put(stone, cyl(1.9, 2.2, 36, 12), f, x, Y + 18, z);
    for (let i = 0; i < 8; i++) { const [a, b] = around(2.05, i), [p, q] = around(1.6, i); k.put(pale, cyl(0.16, 0.16, 34, 5), f, a, Y + 17.5, b, 0, false); k.put(pale, cyl(0.2, 0.2, 3.2, 6), f, p, Y + 37.9, q, 0, false); }
    for (const y of [1, 8.5, 16, 23.5, 31, 36]) k.put(pale, cyl(2.65, 2.4, 0.7, 12), f, x, Y + y, z, 0, false);
    k.put(pale, cyl(2.7, 2.2, 0.5, 12), f, x, Y + 39.6, z); k.put(stone, dome(1.95, 1.25, 14), f, x, Y + 39.8, z); k.put(gold, new THREE.ConeGeometry(0.22, 2.2, 6), f, x, Y + 43.2, z, 0, false);
  }
}

/** Swallow-tailed or plain saffron pennant flying from (0, 0). */
function pennant(points: number[]): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(new Array(points.length / 3 * 2).fill(0), 2));
  g.computeVertexNormals();
  return g;
}

/** Bronze equestrian statue of Chhatrapati Shivaji Maharaj on a tall stone plinth in a railed garden. */
export function shivajiStatue(k: CityKit, s: number, side: 1 | -1): void {
  const base = k.frame(s, side, k.B + 20), dark = k.paint(0x3b3a3d, 0.85), pale = k.paint(0xe6d8bd, 0.8), gold = k.paint(0xe9b64a, 0.35, 0.7, 0.25);
  const saffron = k.paint(0xe8711c, 0.85, 0, 0.15), orange = k.paint(0xf08a1c, 0.95), yellow = k.paint(0xf2bb35, 0.95);
  k.keep(base, 14, 14);
  k.put(pale, box(34, 0.5, 30), base, 0, 0.2, 0, 0, false); k.put(k.paint(0x4f8a3e, 0.95), box(31, 0.3, 27), base, 0, 0.4, 0, 0, false); k.put(pale, box(6, 0.36, 27), base, 0, 0.42, 0, 0, false);
  // Plinth: stone steps, then a tapering pedestal of dark granite slabs with red stone mouldings.
  for (let i = 0; i < 5; i++) k.put(pale, box(17 - i * 1.3, 0.36, 14 - i * 1.3), base, 0, 0.7 + i * 0.36, 0);
  const slabs = tiled(k, 4, (c, n) => {
    c.fillStyle = '#3a3a3e'; c.fillRect(0, 0, n, n);
    for (let i = 0; i < 2600; i++) { const v = 40 + k.rng.next() * 70; c.fillStyle = `rgba(${v},${v},${v + 4},0.5)`; c.fillRect(k.rng.next() * n, k.rng.next() * n, 1.5, 1.5); }
    c.strokeStyle = 'rgba(12,12,14,0.8)'; c.lineWidth = 1.5; for (let y = 0; y < 4; y++) for (let x = 0; x < 3; x++) c.strokeRect(x * 85.3 + (y % 2) * 42, y * 64, 85.3, 64);
  });
  slabs.roughness = 0.5;
  const taper = new THREE.CylinderGeometry(1, 1.14, 6.4, 4, 1).rotateY(Math.PI / 4).toNonIndexed(), tp = taper.getAttribute('position');
  for (let i = 0; i < tp.count; i++) tp.setXYZ(i, tp.getX(i) / Math.SQRT1_2 * 5, tp.getY(i), tp.getZ(i) / Math.SQRT1_2 * 3);
  taper.computeVertexNormals();
  const tn = taper.getAttribute('normal'), tu = taper.getAttribute('uv');
  for (let i = 0; i < tp.count; i++) tu.setXY(i, Math.abs(tn.getX(i)) > 0.5 ? tp.getZ(i) : tp.getX(i), tp.getY(i));
  k.put(slabs, taper, base, 0, 6.2, 0);
  const brick = k.paint(0x7d3a2c, 0.9);
  for (const [w, d, y, h, m] of [[12.6, 8.6, 2.65, 0.7, dark], [12, 8, 3.15, 0.35, brick], [10.5, 6.5, 9.45, 0.3, brick], [11.4, 7.4, 9.75, 0.4, dark], [10.6, 6.6, 10.1, 0.35, dark], [9, 4.4, 10.4, 0.3, dark]] as const) k.put(m, box(w, h, d), base, 0, y, 0);
  sign(k, base, 'छत्रपती शिवाजी महाराज', 7.4, 1.6, 0, 6.6, 3.42, '#e9e2d0', '#4a1d14', 0.25);
  // Beds of small marigolds, one garland on the plinth, two saffron flags standing well clear, and the garden rail.
  for (const x of [-11.5, 11.5]) { k.put(k.paint(0x3f6b30, 0.95), box(7, 0.4, 22), base, x, 0.7, 0, 0, false); for (let i = 0; i < 260; i++) k.put(i % 3 ? orange : yellow, ball(0.17, 5), base, x + (k.rng.next() - 0.5) * 6.6, 0.95 + k.rng.next() * 0.12, (k.rng.next() - 0.5) * 21.4, 0, false); }
  for (let i = 0; i <= 60; i++) k.put(i % 2 ? orange : yellow, ball(0.15, 6), base, -5 + i / 6, 9.1 - Math.abs(Math.sin(i / 60 * Math.PI * 4)) * 0.9, 3.35, 0, false);
  const bhagwa = pennant([0, 0, 0, 4.6, -0.5, 0.5, 0, -1.7, 0, 0, -1.4, 0, 4.6, -2.7, 0.5, 0, -3.1, 0]);
  for (const x of [-15.6, 15.6]) { k.put(pale, cyl(0.1, 0.14, 12, 8), base, x, 6, -11); k.put(gold, ball(0.24, 8), base, x, 12.2, -11, 0, false); k.put(saffron, bhagwa, base, x, 11.8, -11, 0, false); }
  for (let x = -16; x <= 16; x += 2) k.put(dark, cyl(0.06, 0.06, 1.1, 5), base, x, 0.9, 14.4, 0, false);
  k.put(dark, box(32, 0.08, 0.08), base, 0, 1.4, 14.4, 0, false);

  // The sculpture is life size; enlarged here. He faces the cars coming up the harbour front.
  const f = base.clone()
    .multiply(new THREE.Matrix4().makeTranslation(side > 0 ? -0.4 : 0.4, 10.55, 0))
    .multiply(new THREE.Matrix4().makeRotationY(side > 0 ? -3.0 : -0.14))
    .multiply(new THREE.Matrix4().makeScale(4.3, 4.3, 4.3));
  const sculpture = shivajiSculpture();
  sculpture.applyMatrix4(f); k.group.add(sculpture);
}

/** Curved temple spire in one piece: a stepped star plan (rathas) drawn in to the top, with carved courses. */
function shikhara(r: number, h: number, courses: number): THREE.BufferGeometry {
  const quarter: [number, number][] = [[1, -0.3], [1, 0.3], [0.9, 0.3], [0.9, 0.58], [0.78, 0.58], [0.78, 0.78], [0.58, 0.78], [0.58, 0.9], [0.3, 0.9]], plan: [number, number][] = [];
  for (let q = 0; q < 4; q++) for (const [x, z] of quarter) plan.push(([[x, z], [-z, x], [-x, -z], [z, -x]] as [number, number][])[q]);
  const pos: number[] = [], uv: number[] = [], rings: [number, number][] = [];
  for (let i = 0; i < courses; i++) for (const [u, out] of [[0, 1.05], [0.28, 1.05], [0.34, 0.97], [0.94, 0.97]]) {
    const t = (i + u) / courses;
    rings.push([t * h, r * (Math.pow(1 - t, 0.62) * 0.78 + 0.22) * out]);
  }
  rings.push([h, r * 0.2]);
  for (let i = 0; i < rings.length - 1; i++) for (let j = 0; j < plan.length; j++) {
    const a = plan[j], b = plan[(j + 1) % plan.length], [y0, r0] = rings[i], [y1, r1] = rings[i + 1], L = Math.hypot(b[0] - a[0], b[1] - a[1]) * r;
    const P = [[a[0] * r0, y0, a[1] * r0], [b[0] * r0, y0, b[1] * r0], [b[0] * r1, y1, b[1] * r1], [a[0] * r1, y1, a[1] * r1]], T = [[0, y0], [L, y0], [L, y1], [0, y1]];
    for (const n of [0, 2, 1, 0, 3, 2]) { pos.push(...P[n]); uv.push(...T[n]); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.computeVertexNormals();
  return g;
}

/**
 * Mumba Aai mandir: a solid carved temple on a moulded plinth. A pillared porch leads to the sanctum, whose
 * silver doors stand closed behind garlands and lamps; a tall spire ringed by smaller ones rises over it.
 */
export function mumbaAaiMandir(k: CityKit, s: number, side: 1 | -1): void {
  const f = k.frame(s, side, k.B + 25);
  const carve = (base: string, light: string, dark: string) => tiled(k, 2.4, (c, n) => {
    c.fillStyle = base; c.fillRect(0, 0, n, n);
    for (let y = 0; y < 4; y++) { // courses of petals, beads and blocks
      const Y = y * 64; c.fillStyle = dark; c.fillRect(0, Y, n, 5); c.fillStyle = light; c.fillRect(0, Y + 5, n, 4);
      for (let i = 0; i < 8; i++) {
        const x = i * 32 + (y % 2) * 16;
        c.fillStyle = dark; c.beginPath(); if (y % 2) c.ellipse(x % n, Y + 38, 12, 20, 0, 0, 7); else { c.moveTo(x + 4, Y + 60); c.lineTo(x + 4, Y + 30); c.quadraticCurveTo(x + 16, Y + 8, x + 28, Y + 30); c.lineTo(x + 28, Y + 60); } c.fill();
        c.fillStyle = light; c.beginPath(); c.arc((x + 16) % n, Y + 40, 5, 0, 7); c.fill();
      }
    }
    for (let i = 0; i < 260; i++) { c.fillStyle = `rgba(70,45,25,${k.rng.next() * 0.12})`; c.fillRect(k.rng.next() * n, k.rng.next() * n, 2 + k.rng.next() * 8, 2 + k.rng.next() * 14); }
  });
  const wall = carve('#d9b98a', '#efd9b2', '#9a7148'), tower = carve('#cf9a5c', '#f0cf95', '#8f5a30');
  for (const m of [wall, tower]) m.roughness = 0.95;
  const pale = k.paint(0xe2c99f, 0.95), red = k.paint(0x9c3a28, 0.95), stone = k.paint(0xa89880, 0.95), gold = k.paint(0xd9a13a, 0.42, 0.75), silver = k.paint(0xb9bcc0, 0.42, 0.8), shade = k.paint(0x5a3d28, 0.95);
  const saffron = k.paint(0xe8711c, 0.85, 0, 0.15), flame = k.paint(0xffb55a, 0.6, 0, 1.1), orange = k.paint(0xf08a1c, 0.95), yellow = k.paint(0xf2bb35, 0.95), maroon = k.paint(0x7a1e20, 0.95);
  const solid = (m: THREE.Material, w: number, h: number, d: number, x: number, y: number, z: number, cast = true) => { // uv in metres
    const g = box(w, h, d), uv = g.getAttribute('uv');
    for (let i = 0; i < uv.count; i++) { const n = Math.floor(i / 4); uv.setXY(i, uv.getX(i) * (n < 2 ? d : w), uv.getY(i) * (n === 2 || n === 3 ? d : h)); }
    k.put(m, g, f, x, y, z, 0, cast);
  };
  k.keep(f, 20, 20);
  solid(stone, 44, 0.4, 42, 0, 0.15, 0, false);
  // Moulded plinth, 2.6 m high, with a broad stair.
  for (const [w, d, y, h, m] of [[30, 34, 0.6, 0.6, stone], [29, 33, 1.1, 0.5, pale], [27.6, 31.6, 1.7, 0.8, wall], [28.8, 32.8, 2.3, 0.4, pale]] as const) solid(m, w, h, d, 0, y, -3);
  for (let i = 0; i < 8; i++) solid(stone, 9, 0.32, 0.6, 0, 0.45 + i * 0.3, 17.6 - i * 0.55);
  for (const x of [-5.2, 5.2]) solid(pale, 1.2, 2.6, 5, x, 1.3, 15.6);
  const Y = 2.5;
  // Sanctum: solid walls stepped back in planes, with pilasters, shrines in the niches and deep eaves.
  solid(wall, 17, 9.5, 15, 0, Y + 4.75, -10); solid(wall, 18.2, 9.5, 11, 0, Y + 4.75, -10); solid(wall, 12.5, 9.5, 16.6, 0, Y + 4.75, -10);
  for (const sx of [-1, 1]) for (const z of [-14.4, -10, -5.6]) {
    for (const dz of [-1.5, 1.5]) solid(pale, 0.7, 8.4, 0.5, sx * 9.2, Y + 4.6, z + dz);
    solid(shade, 0.3, 3.6, 1.7, sx * 9.15, Y + 4, z, false); k.put(gold, new THREE.ConeGeometry(0.9, 1.3, 4).rotateY(Math.PI / 4), f, sx * 9.3, Y + 6.5, z, 0, false); solid(pale, 1, 0.4, 2.4, sx * 9.4, Y + 2, z);
  }
  for (const [w, d, y, h, m] of [[19.4, 18, 9.6, 0.5, pale], [21, 19.6, 10.1, 0.35, red], [18.6, 17, 10.6, 0.7, wall]] as const) solid(m, w, h, d, 0, Y + y, -10);
  // Assembly hall: closed side walls with stone screens, then the open porch on carved pillars.
  for (const sx of [-1, 1]) { solid(wall, 1.2, 7.2, 10, sx * 8.6, Y + 3.6, 1); for (const z of [-1.6, 3.4]) { solid(shade, 0.2, 3.4, 2.6, sx * 9.25, Y + 4, z, false); for (let i = 0; i < 5; i++) solid(pale, 0.3, 3.4, 0.18, sx * 9.3, Y + 4, z - 1.1 + i * 0.55, false); for (let i = 0; i < 4; i++) solid(pale, 0.3, 0.18, 2.6, sx * 9.3, Y + 2.8 + i * 0.8, z, false); } }
  // Back wall of the hall with the sanctum doorway: stepped frame, closed silver doors.
  solid(wall, 17, 7.2, 1, 0, Y + 3.6, -2);
  for (const [w, h, z, m] of [[6.4, 6.4, -1.4, pale], [5.5, 5.9, -1.25, gold], [4.9, 5.5, -1.1, red], [4.2, 5.1, -0.95, silver]] as const) solid(m, w, h, 0.3, 0, Y + h / 2, z, false);
  solid(shade, 0.08, 5.1, 0.1, 0, Y + 2.55, -0.78, false);
  for (const x of [-1.05, 1.05]) for (let i = 0; i < 4; i++) { solid(gold, 1.6, 0.95, 0.08, x, Y + 0.75 + i * 1.2, -0.78, false); k.put(silver, ball(0.28, 10).scale(1, 1, 0.5), f, x, Y + 0.75 + i * 1.2, -0.72, 0, false); }
  for (const x of [-3.9, 3.9]) { k.put(gold, cyl(0.12, 0.3, 2.4, 10), f, x, Y + 1.2, 0.4); k.put(flame, ball(0.22, 8).scale(1, 1.6, 1), f, x, Y + 2.7, 0.4, 0, false); k.light(f, x, Y + 2.8, 0.5); }
  k.light(f, 0, Y + 5.4, 2);
  // Turned pillars in three rows: square foot, ringed shaft, bracket capital.
  const pillar = new THREE.LatheGeometry([[0.62, 0], [0.62, 0.5], [0.46, 0.7], [0.5, 1.1], [0.4, 1.3], [0.42, 2.6], [0.52, 2.75], [0.42, 2.9], [0.38, 4.1], [0.54, 4.3], [0.4, 4.5], [0.74, 5], [0.74, 5.2]].map(([a, b]) => new THREE.Vector2(a, b)), 12);
  for (const z of [2.2, 6.6, 11]) for (const x of [-7.6, -3.6, 3.6, 7.6]) { if (z < 3 && Math.abs(x) > 5) continue; solid(red, 1.5, 0.4, 1.5, x, Y + 0.2, z); k.put(pale, pillar, f, x, Y + 0.3, z); solid(wall, 1.9, 0.55, 1.9, x, Y + 5.75, z); }
  // Cusped arches between the front pillars.
  const arch = (x: number, w: number) => {
    const sh = new THREE.Shape(); sh.moveTo(-w / 2, 0); sh.lineTo(-w / 2, 2.2); sh.lineTo(w / 2, 2.2); sh.lineTo(w / 2, 0);
    const n = 7; for (let i = 0; i < n; i++) { const a = (i + 1) / n, X = w / 2 - a * w, e = 1.55 * Math.sqrt(Math.max(0, 1 - (1 - 2 * a) ** 2)), M = w / 2 - (i + 0.5) / n * w, m = 1.55 * Math.sqrt(1 - (1 - 2 * (i + 0.5) / n) ** 2); sh.quadraticCurveTo(M, m + 0.45, X, e); }
    k.put(pale, new THREE.ExtrudeGeometry(sh, { depth: 0.5, bevelEnabled: false }), f, x, Y + 4.1, 10.9);
  };
  arch(0, 6.2); arch(-5.6, 3); arch(5.6, 3);
  solid(wall, 18.6, 1, 15, 0, Y + 6.5, 4.4); solid(pale, 20, 0.35, 16.4, 0, Y + 7.1, 4.4); solid(red, 21.4, 0.28, 17.8, 0, Y + 7.45, 4.4); solid(wall, 18, 0.9, 14.4, 0, Y + 8, 4.4);
  // Stepped pyramid roof over the hall.
  for (let i = 0; i < 6; i++) { const w = 15.6 - i * 2.3; solid(i % 2 ? pale : tower, w, 0.75, w * 0.8, 0, Y + 8.8 + i * 0.75, 3.6); }
  k.put(gold, ball(0.7, 14), f, 0, Y + 13.5, 3.6); k.put(gold, new THREE.ConeGeometry(0.25, 1.5, 8), f, 0, Y + 14.7, 3.6, 0, false);
  // Spires: the great one, with smaller ones climbing its faces and corners.
  const spire = (x: number, y: number, z: number, r: number, h: number, n: number) => {
    k.put(tower, shikhara(r, h, n), f, x, y, z);
    const disc = new THREE.TorusGeometry(r * 0.25, r * 0.11, 8, 20).rotateX(Math.PI / 2);
    k.put(pale, cyl(r * 0.2, r * 0.22, r * 0.2, 14), f, x, y + h + r * 0.06, z); k.put(pale, disc, f, x, y + h + r * 0.22, z); k.put(gold, ball(r * 0.17, 12), f, x, y + h + r * 0.46, z); k.put(gold, new THREE.ConeGeometry(r * 0.07, r * 0.42, 8), f, x, y + h + r * 0.78, z, 0, false);
  };
  const T = Y + 10.9;
  spire(0, T, -10, 7.4, 24, 17);
  for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { spire(a * 5.6, T, -10 + b * 5.6, 3, 11.5, 9); spire(a * 4, T + 8, -10 + b * 4, 2, 8, 7); }
  for (const a of [-1, 1]) for (const b of [-1, 1]) spire(a * 6.4, T, -10 + b * 6.1, 1.9, 7, 7);
  k.put(gold, cyl(0.07, 0.09, 7, 6), f, 1.9, T + 27, -10, 0, false); k.put(saffron, pennant([0, 0, 0, 5.4, -1.5, 0.8, 0, -3, 0]), f, 1.9, T + 30.4, -10, 0, false);
  // Marigold strings over the porch and the doors, bells, and the name.
  const string = (x0: number, x1: number, y: number, z: number, n: number, dip: number) => { const N = Math.round((x1 - x0) / 0.3); for (let i = 0; i <= N; i++) k.put(i % 5 === 0 ? maroon : i % 2 ? orange : yellow, ball(0.17, 6), f, x0 + (x1 - x0) * i / N, y - Math.abs(Math.sin(i / N * Math.PI * n)) * dip, z, 0, false); };
  string(-9.2, 9.2, Y + 6.1, 12.1, 6, 0.9); string(-2.8, 2.8, Y + 6.3, -0.6, 2, 1);
  for (const x of [-3.1, 3.1]) for (let i = 0; i < 14; i++) k.put(i % 2 ? orange : yellow, ball(0.17, 6), f, x, Y + 6 - i * 0.28, -0.7, 0, false);
  const bell = new THREE.LatheGeometry([[0.05, 0.8], [0.22, 0.7], [0.28, 0.3], [0.42, 0]].map(([a, b]) => new THREE.Vector2(a, b)), 14);
  for (const x of [-1.4, 0, 1.4]) { k.put(gold, bell, f, x, Y + 4.1, 8, 0, false); k.put(shade, cyl(0.03, 0.03, 1.2, 4), f, x, Y + 5.4, 8, 0, false); }
  sign(k, f, 'श्री मुंबादेवी मंदिर', 11, 1.5, 0, Y + 8.35, 11.75, '#7c2418', '#f3c64e', 0.3);
  // Lamp towers (deepmala): tapering stone with rows of small flames.
  for (const x of [-17, 17]) {
    k.put(stone, new THREE.LatheGeometry([[1.7, 0], [1.7, 0.6], [1.3, 0.9], [1.15, 3], [0.95, 6], [0.7, 9], [0.95, 9.3], [0, 10.2]].map(([a, b]) => new THREE.Vector2(a, b)), 16), f, x, 0.3, 12);
    for (let r = 0; r < 6; r++) for (let i = 0; i < 8; i++) { const a = i * 0.785 + r * 0.4, R = 1.45 - r * 0.1; k.put(stone, box(0.2, 0.14, 0.2), f, x + Math.cos(a) * R, 2 + r * 1.3, 12 + Math.sin(a) * R, 0, false); k.put(flame, ball(0.1, 5), f, x + Math.cos(a) * R, 2.2 + r * 1.3, 12 + Math.sin(a) * R, 0, false); }
    k.light(f, x, 6, 12);
  }
}

/** The vada pav stall: counter, awning, sign, and a giant vada pav on the roof. */
export function vadaPavStall(k: CityKit, s: number, side: 1 | -1): void {
  const f = k.frame(s, side, k.B + 5.5), wood = k.paint(0x9c5a2c, 0.8), red = k.paint(0xd1332b, 0.6), cream = k.paint(0xfff1cf, 0.7), steel = k.paint(0xb9c0c4, 0.3, 0.8), glow = k.paint(0xffd488, 0.5, 0, 1);
  k.keep(f, 7, 5);
  k.put(wood, box(9, 0.3, 5), f, 0, 0.2, 0); k.put(red, box(9, 1.2, 0.5), f, 0, 0.95, 2.1); k.put(steel, box(9.2, 0.12, 1), f, 0, 1.62, 2.1);
  k.put(cream, box(9, 3.6, 0.2), f, 0, 2, -2.3);
  for (const x of [-4.4, 4.4]) for (const z of [-2.2, 2.3]) k.put(wood, box(0.22, 3.9, 0.22), f, x, 2, z);
  for (let i = 0; i < 10; i++) k.put(i % 2 ? cream : red, box(0.96, 0.1, 2.6).rotateX(0.28), f, -4.32 + i * 0.96, 3.75, 3.2, 0, false);
  k.put(red, box(9.6, 0.4, 5.4), f, 0, 4, 0); k.put(glow, box(8, 0.1, 0.3), f, 0, 3.6, 0.5, 0, false);
  sign(k, f, 'सूरज वडा पाव', 9.4, 2, 0, 5.1, 2.8, '#ffc928', '#a3161a', 0.7);
  sign(k, f, 'SURAJ VADA PAV', 6.4, 0.8, 0, 0.95, 2.37, '#a3161a', '#ffe08a', 0.4);
  // A small name carved into the right-hand post, for anyone who stops to look.
  sign(k, f, 'रोहिणी', 0.62, 0.2, 4.4, 2.45, 2.42, '#7a4320', '#d9b48a', 0.05);
  // On the counter: the frying pan, and trays of vadas and pav.
  k.put(steel, cyl(0.75, 0.5, 0.35, 16), f, -3, 1.85, 2);
  for (let i = 0; i < 14; i++) k.put(k.paint(0xd98a24, 0.75), ball(0.2, 7), f, -0.6 + (i % 7) * 0.4, 1.85 + Math.floor(i / 7) * 0.2, 2, 0, false);
  for (const x of [2.6, 3.3, 4]) k.put(k.paint(0xe0a860, 0.8), box(0.55, 0.4, 0.8), f, x, 1.88, 2, 0, false);
  // The giant one on the roof, tipped towards the road: pav, green chutney, vada, red chutney, pav and a chilli.
  const g = f.clone().multiply(new THREE.Matrix4().makeTranslation(0, 8.6, 0)).multiply(new THREE.Matrix4().makeRotationX(0.22));
  const pav = k.paint(0xd98d45, 0.6), crumb = k.paint(0xf7dfae, 0.9), vada = k.paint(0xe8a01e, 0.85);
  for (const [y, up] of [[1.35, 1], [-0.75, -1]]) {
    k.put(pav, up > 0 ? dome(3.1, 0.62, 28).scale(1, 1, 0.86) : new THREE.SphereGeometry(3.1, 28, 9, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2).scale(1, 0.5, 0.86), g, 0, y, 0);
    k.put(crumb, cyl(3.08, 3.08, 0.3, 28).scale(1, 1, 0.86), g, 0, y, 0);
  }
  k.put(vada, ball(2.5, 22).scale(1.04, 0.5, 0.98), g, 0, 0.3, 0.35);
  for (let i = 0; i < 46; i++) { const a = k.rng.next() * 6.28, e = (k.rng.next() - 0.5) * 1.1; k.put(k.paint(i % 2 ? 0xf6b93a : 0xc97a16, 0.9), ball(0.3, 6), g, Math.cos(a) * 2.5 * Math.cos(e), 0.3 + Math.sin(e) * 1.2, 0.35 + Math.sin(a) * 2.4 * Math.cos(e), 0, false); }
  k.put(k.paint(0x3f9a3a, 0.7), cyl(3, 3, 0.2, 24).scale(1, 1, 0.9), g, 0, 1.12, 0.1, 0, false); k.put(k.paint(0xc9281e, 0.6), cyl(3, 3, 0.2, 24).scale(1, 1, 0.9), g, 0, -0.52, 0.1, 0, false);
  limb(k, k.paint(0x3c9a35, 0.35), g, V(2.9, -1.4, 1.9), V(4.8, 1.2, 1.4), 0.42, 0.1);
  for (const x of [-1.6, 1.6]) k.put(wood, box(0.4, 3, 0.4), f, x, 5.4, 0);
  for (const x of [-4, 4]) k.light(f, x, 4.2, 3.6);
}

/** Tetrapods and dark boulders heaped along the sea wall, instanced in stretches so far ones are not drawn. */
export function seaRocks(k: CityKit, s0: number, s1: number): void {
  const up = V(0, 1, 0), pos: number[] = [], nor: number[] = [];
  for (const d of [V(1, 1, 1), V(-1, -1, 1), V(-1, 1, -1), V(1, -1, -1)]) {
    const leg = cyl(0.36, 0.66, 1.9, 8).translate(0, 0.95, 0).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(up, d.normalize())).toNonIndexed();
    pos.push(...leg.getAttribute('position').array); nor.push(...leg.getAttribute('normal').array);
  }
  const tetrapod = new THREE.BufferGeometry();
  tetrapod.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); tetrapod.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  const rock = new THREE.IcosahedronGeometry(1.5, 1), rp = rock.getAttribute('position');
  for (let i = 0; i < rp.count; i++) { const h = 0.82 + 0.34 * Math.abs(Math.sin(rp.getX(i) * 3.1 + rp.getY(i) * 5.3 + rp.getZ(i) * 4.1)); rp.setXYZ(i, rp.getX(i) * h, rp.getY(i) * h * 0.75, rp.getZ(i) * h); }
  rock.computeVertexNormals();
  const concrete = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.92 }), basalt = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.8 });
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), c = new THREE.Color();
  for (let a = s0; a < s1; a += 150) {
    const pods: [THREE.Matrix4, THREE.Color][] = [], stones: [THREE.Matrix4, THREE.Color][] = [];
    for (let s = a; s < Math.min(a + 150, s1); s += 3) for (let row = 0; row < 2; row++) {
      const p = k.track.poseAt(s + k.rng.next() * 1.4, k.B + 6.6 + row * 2.3 + k.rng.next()), big = 0.5 + k.rng.next() * 0.26;
      q.setFromEuler(e.set(k.rng.next() * 6.28, k.rng.next() * 6.28, k.rng.next() * 6.28));
      const y = [0.2, 0.05][row] + k.rng.next() * 0.25;
      m4.compose(V(p.x, y, -p.y), q, V(big, big, big));
      // Weathered pale concrete above, dark and wet at the waterline.
      if (row && k.rng.next() < 0.6) continue;
      if (k.rng.next() < 0.8) pods.push([m4.clone(), c.setHSL(0.09, 0.1 + k.rng.next() * 0.08, (row ? 0.26 : 0.4) + k.rng.next() * 0.16).clone()]);
      else stones.push([m4.clone(), c.setHSL(0.07, 0.12, 0.16 + k.rng.next() * 0.12).clone()]);
    }
    for (const [geo, mat, list] of [[tetrapod, concrete, pods], [rock, basalt, stones]] as const) {
      const mesh = new THREE.InstancedMesh(geo, mat, list.length);
      list.forEach(([m, col], i) => { mesh.setMatrixAt(i, m); mesh.setColorAt(i, col); });
      mesh.castShadow = true; mesh.receiveShadow = true; mesh.computeBoundingSphere(); mesh.name = 'sea rocks';
      k.group.add(mesh);
    }
  }
}

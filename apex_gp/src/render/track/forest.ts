import * as THREE from 'three';
import type { CityKit } from './cityKit';
import { chainShaderPatch } from './shaderPatch';
import { reflect, wetHooks, wetU } from './wet';

type Rng = { next(): number };
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z), ss = (x: number, a: number, b: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

function paint(w: number, h: number, draw: (c: CanvasRenderingContext2D) => void, colour = true): THREE.CanvasTexture {
  const cv = document.createElement('canvas'); cv.width = w; cv.height = h; const c = cv.getContext('2d'); if (c) draw(c);
  const t = new THREE.CanvasTexture(cv); if (colour) t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4; return t;
}
/** Normal map from a grey height picture. */
function bumps(src: THREE.CanvasTexture, k: number): THREE.CanvasTexture {
  const a = src.image as HTMLCanvasElement, w = a.width, h = a.height;
  return paint(w, h, (c) => { const s = a.getContext('2d')?.getImageData(0, 0, w, h).data; if (!s) return; const o = c.createImageData(w, h), at = (x: number, y: number) => { const i = (((y + h) % h) * w + ((x + w) % w)) * 4; return (s[i] + s[i + 1] + s[i + 2]) / 765; };
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const dx = (at(x - 1, y) - at(x + 1, y)) * k, dy = (at(x, y + 1) - at(x, y - 1)) * k, l = Math.hypot(dx, dy, 1), i = (y * w + x) * 4; o.data[i] = 127.5 + dx / l * 127.5; o.data[i + 1] = 127.5 + dy / l * 127.5; o.data[i + 2] = 127.5 + 127.5 / l; o.data[i + 3] = 255; } c.putImageData(o, 0, 0); }, false);
}
const bark = (r: Rng) => paint(256, 512, (c) => {
  c.fillStyle = '#4c443b'; c.fillRect(0, 0, 256, 512);
  for (let i = 0; i < 1500; i++) { const x = r.next() * 256, y = r.next() * 512, l = 14 + r.next() * 70, v = r.next(), w = 1 + r.next() * 3.4; c.strokeStyle = v < 0.45 ? `rgba(20,16,13,${0.25 + r.next() * 0.45})` : `rgba(${112 + v * 40},${102 + v * 36},${88 + v * 30},${0.12 + r.next() * 0.28})`; c.lineWidth = w; for (const ox of [0, -256, 256]) for (const oy of [0, -512]) { c.beginPath(); c.moveTo(x + ox, y + oy); c.bezierCurveTo(x + ox + 4 * (v - 0.5), y + oy + l * 0.3, x + ox - 5 * (v - 0.4), y + oy + l * 0.7, x + ox + 3 * (v - 0.5), y + oy + l); c.stroke(); } }
  for (let i = 0; i < 240; i++) { const x = r.next() * 256, y = r.next() * 512, s = 3 + r.next() * 15, q = c.createRadialGradient(x, y, 0, x, y, s); q.addColorStop(0, r.next() < 0.62 ? 'rgba(74,88,42,0.34)' : 'rgba(148,152,136,0.32)'); q.addColorStop(1, 'rgba(70,80,50,0)'); c.fillStyle = q; c.fillRect(x - s, y - s, 2 * s, 2 * s); }
});
/** One pointed leaf with a pale midrib, shaded across its fold. */
function leafAt(c: CanvasRenderingContext2D, x: number, y: number, a: number, l: number, w: number, r: Rng, hue: [number, number, number]): void {
  const b = 0.55 + r.next() * 0.65, k = (m: number) => `rgb(${hue[0] * b * m | 0},${hue[1] * b * m | 0},${hue[2] * b * m | 0})`; c.save(); c.translate(x, y); c.rotate(a);
  for (const s of [1, -1]) { c.fillStyle = k(s > 0 ? 1.12 : 0.76); c.beginPath(); c.moveTo(0, 0); c.bezierCurveTo(l * 0.22, w * s, l * 0.7, w * 0.8 * s, l, 0); c.closePath(); c.fill(); }
  c.strokeStyle = `rgba(190,200,130,${0.16 + r.next() * 0.2})`; c.lineWidth = 1; c.beginPath(); c.moveTo(0, 0); c.lineTo(l * 0.94, 0); c.stroke(); c.restore();
}
const leaves = (r: Rng) => paint(512, 512, (c) => {
  c.clearRect(0, 0, 512, 512); c.lineCap = 'round';
  for (let b = 0; b < 11; b++) { let x = 256 + (r.next() - 0.5) * 70, y = 256 + (r.next() - 0.5) * 70, a = b / 11 * 6.283 + r.next() * 0.4; c.strokeStyle = '#2b241b';
    for (let i = 0; i < 9; i++) { const nx = x + Math.cos(a) * 24, ny = y + Math.sin(a) * 24; if (nx < 26 || ny < 26 || nx > 486 || ny > 486) break; c.lineWidth = 4 - i * 0.36; c.beginPath(); c.moveTo(x, y); c.lineTo(nx, ny); c.stroke(); for (const s of [1, -1, 1, -1]) leafAt(c, nx - Math.cos(a) * r.next() * 20, ny - Math.sin(a) * r.next() * 20, a + s * (0.5 + r.next() * 0.8), 26 + r.next() * 24, 6 + r.next() * 5, r, r.next() < 0.07 ? [142, 118, 56] : [82, 106, 46]); x = nx; y = ny; a += (r.next() - 0.5) * 0.5; } }
});
const frond = (r: Rng) => paint(128, 512, (c) => {
  c.clearRect(0, 0, 128, 512); c.strokeStyle = '#3c3a1e'; c.lineWidth = 4; c.beginPath(); c.moveTo(64, 512); c.lineTo(64, 8); c.stroke();
  for (let y = 490; y > 10; y -= 11) { const t = (512 - y) / 512, l = 60 * Math.sin(Math.PI * Math.min(1, 0.16 + t * 0.84)) ** 0.8; for (const s of [1, -1]) leafAt(c, 64, y, s > 0 ? -0.35 : Math.PI + 0.35, l, 5.4, r, [80, 116, 44]); }
});
const litter = (r: Rng) => paint(512, 512, (c) => {
  c.fillStyle = '#3a2f22'; c.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 2300; i++) { const v = r.next(), x = r.next() * 512, y = r.next() * 512, a = r.next() * 6.283, l = 9 + r.next() * 18, w = 2.5 + r.next() * 3.5, h: [number, number, number] = v < 0.5 ? [138, 102, 64] : v < 0.7 ? [104, 80, 56] : v < 0.92 ? [82, 104, 46] : [176, 138, 80]; const s0 = r.next; for (const ox of [0, 512, -512]) for (const oy of [0, 512, -512]) { if (x + ox < -30 || x + ox > 542 || y + oy < -30 || y + oy > 542) continue; leafAt(c, x + ox, y + oy, a, l, w, { next: s0.bind(r) }, h); } }
});
function trunk(r: Rng, lean: number): THREE.BufferGeometry {
  const g = new THREE.CylinderGeometry(1, 1, 1, 13, 16, true).translate(0, 0.5, 0), p = g.getAttribute('position'), uv = g.getAttribute('uv'), col = new Float32Array(p.count * 3), ph = r.next() * 6.28, n = 4 + Math.floor(r.next() * 3);
  for (let i = 0; i < p.count; i++) { const y = p.getY(i) ** 1.7, a = Math.atan2(p.getZ(i), p.getX(i)), foot = Math.exp(-y * 26), ridge = 0.5 + 0.5 * Math.cos(a * n + ph), R = (1 - 0.52 * y) * (1 + 0.07 * Math.sin(a * 3 + y * 9 + ph)) + foot * (0.35 + 1.5 * ridge ** 2);
    p.setXYZ(i, Math.cos(a) * R + Math.sin(y * 2.6 + ph) * lean - Math.sin(ph) * lean, y, Math.sin(a) * R + Math.cos(y * 2.1 + ph) * lean - Math.cos(ph) * lean); uv.setXY(i, uv.getX(i) * 2, y * 6);
    const m = ss(0.3, 0, y) * (0.4 + 0.6 * (0.5 + 0.5 * Math.sin(a + ph))), ao = 0.45 + 0.55 * ss(y, 0, 0.05); col.set([ao * (1 - 0.42 * m), ao * (1 + 0.1 * m), ao * (1 - 0.55 * m)], i * 3); }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.computeVertexNormals(); return g;
}
/** Quads thrown about a centre, lit as one soft ball of leaves. */
function tuft(r: Rng, n: number, size: number, flat: number): THREE.BufferGeometry {
  const pos: number[] = [], nor: number[] = [], uv: number[] = [], col: number[] = [], idx: number[] = [], q = new THREE.Quaternion();
  for (let i = 0; i < n; i++) { q.setFromEuler(new THREE.Euler(-Math.PI / 2 + (r.next() - 0.5) * 2 * flat, r.next() * 6.28, (r.next() - 0.5) * 2 * flat, 'YXZ')); const c = V((r.next() - 0.5) * size, (r.next() - 0.5) * size * 0.8, (r.next() - 0.5) * size), s = size * (0.34 + r.next() * 0.2), b = pos.length / 3;
    for (const [x, y] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { const v = V(x * s, y * s, 0).applyQuaternion(q).add(c), m = v.clone().multiplyScalar(0.8 / size).add(V(0, 0.75, 0)).normalize(); pos.push(v.x, v.y, v.z); nor.push(m.x, m.y, m.z); uv.push((x + 1) / 2, (y + 1) / 2); const l = 0.55 + 0.6 * ss(v.y, -size * 0.35, size * 0.4); col.push(l, l, l); } idx.push(b, b + 1, b + 2, b, b + 2, b + 3); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setIndex(idx); return g;
}
function fern(r: Rng): THREE.BufferGeometry {
  const pos: number[] = [], nor: number[] = [], uv: number[] = [], col: number[] = [], idx: number[] = [];
  for (let f = 0; f < 9; f++) { const a = f / 9 * 6.283 + r.next() * 0.5, L = 0.8 + r.next() * 0.4, lift = 0.75 + r.next() * 0.5, w = 0.17, dx = Math.cos(a), dz = Math.sin(a), b = pos.length / 3; for (let i = 0; i <= 5; i++) { const t = i / 5, d = L * t * (1 - 0.12 * t), y = lift * (t - 0.78 * t * t) * 1.5; for (const s of [-1, 1]) { pos.push(dx * d - dz * w * s, y - 0.03 * Math.abs(s), dz * d + dx * w * s); nor.push(-dx * 0.3 * t, 0.95, -dz * 0.3 * t); uv.push((s + 1) / 2, t); const l = 0.4 + 0.7 * t; col.push(l, l, l); } if (i < 5) { const k = b + i * 2; idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); } } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setIndex(idx); return g;
}

export const FOREST = { from: 5395, to: 5850 };

/** The monsoon forest (after Bhimashankar): tall wet trunks, a closed canopy, ferns, foxfire on dead wood and fireflies. */
export function buildForest(k: CityKit, height: (x: number, z: number) => number, plantable: (s: number, side: 1 | -1) => boolean, bushes: THREE.Vector4[]): THREE.Group {
  const r = k.rng, out = new THREE.Group(), B = k.B, { from, to } = FOREST; out.name = 'forest';
  const bk = bark(r), bn = bumps(bk, 2.6), lf = leaves(r), fr = frond(r), lt = litter(r), ln = bumps(lt, 1.6);
  const woodM = () => new THREE.MeshStandardMaterial({ map: bk, normalMap: bn, normalScale: new THREE.Vector2(1.3, 1.3), roughness: 0.72, vertexColors: true }), wood = woodM();
  const sway = (m: THREE.Material, amp: number) => chainShaderPatch(m, `leaf-sway-${amp}`, (sh) => { sh.uniforms.uT = wetU.uT; sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\n uniform float uT;').replace('#include <begin_vertex>', `#include <begin_vertex>\n { vec3 a = instanceMatrix[3].xyz; float w = sin(uT * 0.9 + a.x * 0.13 + a.z * 0.17) + 0.4 * sin(uT * 2.7 + a.x + position.x * 1.3); transformed.xz += w * ${amp.toFixed(3)} * (0.4 + abs(position.y)); }`); });
  const leafM = new THREE.MeshLambertMaterial({ map: lf, alphaTest: 0.42, side: THREE.DoubleSide, vertexColors: true, emissive: 0x8fae62, emissiveMap: lf, emissiveIntensity: 0.24 }), fernM = new THREE.MeshLambertMaterial({ map: fr, alphaTest: 0.4, side: THREE.DoubleSide, vertexColors: true, emissive: 0x9ab56a, emissiveMap: fr, emissiveIntensity: 0.24 }); sway(leafM, 0.05); sway(fernM, 0.03);
  const trunks = [trunk(r, 0.5), trunk(r, 0.9), trunk(r, 0.3)], canopy = tuft(r, 11, 4.4, 1.15), under = tuft(r, 8, 1.5, 0.9), ferns = [fern(r), fern(r)], log = trunk(r, 0.6), limb = new THREE.CylinderGeometry(0.35, 1, 1, 6, 1, true).translate(0, 0.5, 0); limb.setAttribute('color', new THREE.BufferAttribute(new Float32Array(limb.getAttribute('position').count * 3).fill(0.7), 3));
  const q = new THREE.Quaternion(), up = V(0, 1, 0), spin = () => q.setFromAxisAngle(up, r.next() * 6.283), col = new THREE.Color(), flies: number[] = [];
  const ground = (x: number, z: number) => Math.max(0, height(x, z)), CH = 48;
  for (let s = from; s < to; s += CH) {
    const c0 = k.track.poseAt(s + CH / 2, 0), O = V(c0.x, 0, -c0.y), lists = new Map<string, { g: THREE.BufferGeometry; m: THREE.Material; at: THREE.Matrix4[]; tint: number; mir: boolean }>();
    const add = (key: string, g: THREE.BufferGeometry, m: THREE.Material, p: THREE.Vector3, rot: THREE.Quaternion, sc: THREE.Vector3, tint = 0, mir = false) => { let l = lists.get(key); if (!l) lists.set(key, (l = { g, m, at: [], tint, mir })); l.at.push(new THREE.Matrix4().compose(p.clone().sub(O), rot.clone(), sc)); };
    const spot = (lat0: number, lat1: number, pw = 1): THREE.Vector3 | null => { const side = r.next() < 0.5 ? 1 : -1, lat = lat0 + r.next() ** pw * (lat1 - lat0), p = k.track.poseAt(s + r.next() * CH, side * lat); return k.distance(p.x, -p.y) < lat0 - 0.6 ? null : V(p.x, ground(p.x, -p.y), -p.y); };
    for (let i = 0; i < 44; i++) { const p = spot(B + 2.6, 58, 1.25); if (!p) continue; const R = 0.2 + r.next() ** 2 * 0.62, H = 17 + r.next() * 11 + R * 5, v = i % 3; add(`t${v}`, trunks[v], wood, p.clone().setY(p.y - 0.15), spin(), V(R, H, R), 0.18, true);
      for (let j = 0; j < 4; j++) { const e = new THREE.Quaternion().setFromAxisAngle(up, r.next() * 6.283).multiply(new THREE.Quaternion().setFromAxisAngle(V(1, 0, 0), 0.6 + r.next() * 0.6)), b = R * (0.2 + r.next() * 0.16); add('branch', limb, wood, V(p.x, p.y + H * (0.5 + r.next() * 0.36), p.z), e, V(b, 4 + R * 7, b), 0.18); }
      const n = 5 + Math.floor(R * 8); for (let j = 0; j < n; j++) { const a = r.next() * 6.283, d = r.next() * (3 + R * 5), z = 0.8 + r.next() * 0.75; add('canopy', canopy, leafM, V(p.x + Math.cos(a) * d, p.y + H * (0.68 + r.next() * 0.34), p.z + Math.sin(a) * d), spin(), V(z, z * 0.8, z), 0.3); } }
    for (let i = 0; i < 38; i++) { const p = spot(B + 5, 66, 0.8); if (!p) continue; const H = 4 + r.next() * 8, R = 0.05 + H * 0.009; add('t0', trunks[0], wood, p.clone().setY(p.y - 0.1), spin(), V(R, H, R), 0.18); for (let j = 0; j < 3; j++) { const z = 0.42 + r.next() * 0.4; add('canopy', canopy, leafM, V(p.x + (r.next() - 0.5) * 2.4, p.y + H * (0.62 + r.next() * 0.4), p.z + (r.next() - 0.5) * 2.4), spin(), V(z, z, z), 0.35); } } // young trees fill the middle height
    for (let i = 0; i < 52; i++) { const p = k.track.poseAt(s + r.next() * CH, (r.next() - 0.5) * 2 * (B + 3)), z = 0.8 + r.next() * 0.6; add('canopy', canopy, leafM, V(p.x, 13.5 + r.next() * 8 + Math.abs(r.next() - 0.5) * 3, -p.y), spin(), V(z, z * 0.7, z), 0.3); } // branches meet over the road
    for (let i = 0; i < 210; i++) { const p = spot(B + 1, 36, 1.8); if (!p) continue; const z = 0.6 + r.next() * 0.9; add(`f${i % 2}`, ferns[i % 2], fernM, p, spin(), V(z, z * (0.7 + r.next() * 0.5), z), 0.35); }
    for (let i = 0; i < 46; i++) { const p = spot(B + 2.2, 44, 1.3); if (!p) continue; const z = 0.7 + r.next() * 1.3; add('under', under, leafM, p.setY(p.y + 0.55 * z), spin(), V(z, z * 1.1, z), 0.35); }
    for (let i = 0; i < 5; i++) { const p = spot(B + 11, 34); if (!p) continue; const R = 0.22 + r.next() * 0.22, rot = new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.PI / 2 - 0.05 + r.next() * 0.1, 0, r.next() * 6.283, 'ZXY')), e = new THREE.Quaternion().setFromAxisAngle(up, r.next() * 6.283).multiply(rot); add('log', log, wood, p.setY(p.y + R * 0.7), e, V(R, 5 + r.next() * 5, R), 0.15, true); }
    for (let i = 0; i < 60; i++) { const p = spot(B + 0.5, 48, 1.2); if (p) flies.push(p.x, p.y + 0.5 + r.next() ** 1.6 * 6, p.z, r.next()); }
    const chunk = new THREE.Group();
    for (const { g, m, at, tint, mir } of lists.values()) { const o = new THREE.InstancedMesh(g, m, at.length); at.forEach((x, i) => { o.setMatrixAt(i, x); const b = 1 - tint + r.next() * tint * 1.6; o.setColorAt(i, col.setRGB(b * (0.94 + r.next() * 0.14), b, b * (0.88 + r.next() * 0.16))); }); o.computeBoundingSphere(); o.receiveShadow = false; if (mir) reflect(o); chunk.add(o); }
    const lod = new THREE.LOD(); lod.position.copy(O); lod.addLevel(chunk, 0); lod.addLevel(new THREE.Object3D(), 215); out.add(lod);
  }
  // The same trees along the rest of the lap, in uneven groves with open views between them, and bushes up the slopes.
  { const L = k.track.length, GH = 70, group = (O: THREE.Vector3, far: number, fill: (put: (key: string, g: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number, rot: THREE.Quaternion, sx: number, sy: number) => void) => void) => {
      const lists = new Map<string, { g: THREE.BufferGeometry; m: THREE.Material; at: THREE.Matrix4[] }>(); fill((key, g, m, x, y, z, rot, sx, sy) => { let l = lists.get(key); if (!l) lists.set(key, (l = { g, m, at: [] })); l.at.push(new THREE.Matrix4().compose(V(x, y, z).sub(O), rot.clone(), V(sx, sy, sx))); });
      if (!lists.size) return; const near = new THREE.Group(), wide = new THREE.Group();
      const fill2 = (to: THREE.Group, g: THREE.BufferGeometry, m: THREE.Material, at: THREE.Matrix4[], mir: boolean) => { const o = new THREE.InstancedMesh(g, m, at.length); at.forEach((x, i) => { o.setMatrixAt(i, x); const b = 0.72 + ((i * 0.618) % 1) * 0.5; o.setColorAt(i, col.setRGB(b * (0.94 + ((i * 0.37) % 1) * 0.14), b, b * (0.88 + ((i * 0.73) % 1) * 0.16))); }); o.computeBoundingSphere(); o.castShadow = m === wood && to === near; to.add(mir ? reflect(o) : o); };
      const grow = new THREE.Matrix4().makeScale(1.32, 1.2, 1.32);
      for (const [key, { g, m, at }] of lists) { const tree = key[0] === 't' || key === 'canopy'; fill2(near, g, m, at, tree); if (tree || key === 'bush') { const few = g === canopy ? at.filter((_, i) => i % 2 === 0).map((x) => x.clone().multiply(grow)) : at; if (few.length) fill2(wide, g, m, few, false); } } // far off: no twigs or ferns, half the leaves, each a little larger
      const lod = new THREE.LOD(); lod.position.copy(O); lod.addLevel(near, 0); lod.addLevel(wide, 260); lod.addLevel(new THREE.Object3D(), far); out.add(lod); };
    for (let s = 40; s < L - 30; s += GH) for (const side of [1, -1] as const) { const c0 = k.track.poseAt(s + GH / 2, side * (B + 22)), O = V(c0.x, 0, -c0.y);
      group(O, 1100, (put) => {
        const n = Math.round(14 * ss(0.5 + 0.5 * Math.sin(s * 0.0131 + side * 1.7) * Math.sin(s * 0.0047 + side), 0.18, 0.72));
        for (let i = 0; i < n * 2.2; i++) { const at = s + r.next() * GH, lat = B + 5 + r.next() ** 1.3 * 46, young = i >= n; if ((at > from - 4 && at < to + 4) || !plantable(at, side)) continue; const p = k.track.poseAt(at, side * lat), x = p.x, z = -p.y; if (k.distance(x, z) < B + 4) continue; const y = ground(x, z);
          const R = young ? 0.09 + r.next() * 0.07 : 0.24 + r.next() ** 2 * 0.5, H = young ? 5 + r.next() * 6 : 14 + r.next() * 9 + R * 5, v = i % 3; put(`t${v}`, trunks[v], wood, x, y - 0.2, z, spin(), R, H);
          if (!young) for (let j = 0; j < 4; j++) { const e = new THREE.Quaternion().setFromAxisAngle(up, r.next() * 6.283).multiply(new THREE.Quaternion().setFromAxisAngle(V(1, 0, 0), 0.6 + r.next() * 0.6)), b = R * (0.2 + r.next() * 0.16); put('branch', limb, wood, x, y + H * (0.42 + r.next() * 0.4), z, e, b, 4 + R * 7); }
          const m = young ? 4 : 8 + Math.floor(R * 9); for (let j = 0; j < m; j++) { const a = r.next() * 6.283, d = r.next() * (young ? 1.3 : 2.8 + R * 5), q0 = young ? 0.4 + r.next() * 0.35 : 0.7 + r.next() * 0.65; put('canopy', canopy, leafM, x + Math.cos(a) * d, y + H * (0.56 + r.next() * 0.46), z + Math.sin(a) * d, spin(), q0, q0); }
          for (let j = 0; j < 2; j++) { const a = r.next() * 6.283, d = 1 + r.next() * 4, X = x + Math.cos(a) * d, Z = z + Math.sin(a) * d, w = 0.7 + r.next() * 0.9; if (k.distance(X, Z) > B + 2) put(j ? 'under' : 'fern', j ? under : ferns[0], j ? leafM : fernM, X, ground(X, Z) + (j ? 0.5 * w : 0), Z, spin(), w, w); } } }); }
    const cells = new Map<string, THREE.Vector4[]>(); for (const b of bushes) { const key = `${Math.floor(b.x / 160)},${Math.floor(b.z / 160)}`; const l = cells.get(key); if (l) l.push(b); else cells.set(key, [b]); }
    for (const l of cells.values()) group(V(l[0].x, l[0].y, l[0].z), 900, (put) => { for (const b of l) put('bush', canopy, leafM, b.x, b.y, b.z, spin(), b.w / 3.6, b.w / 4); }); }
  // Leaf litter and moss from the verge into the trees.
  { const pos: number[] = [], uv: number[] = [], col3: number[] = [], idx: number[] = [], L = [B - 2.4, B - 1, B + 1.5, B + 6, B + 14, B + 26, B + 48];
    for (const side of [1, -1]) { const b = pos.length / 3, n = Math.ceil((to - from) / 5); for (let i = 0; i <= n; i++) for (const lat of L) { const p = k.track.poseAt(from + i * 5, side * lat), y = ground(p.x, -p.y) + (lat < B ? 0.035 : 0.05 + 0.12 * Math.sin(p.x * 0.7) * Math.sin(p.y * 0.6) * ss(lat, B, B + 6) + 0.1 * ss(lat, B, B + 6)); pos.push(p.x, y, -p.y); uv.push(p.x / 3.4, p.y / 3.4); const v = 0.7 + 0.3 * Math.sin(p.x * 0.21 + p.y * 0.13); col3.push(v, v, v); }
      const w = L.length; for (let i = 0; i < n; i++) for (let j = 0; j + 1 < w; j++) { const a = b + i * w + j; if (side > 0) idx.push(a, a + 1, a + w, a + 1, a + w + 1, a + w); else idx.push(a, a + w, a + 1, a + 1, a + w, a + w + 1); } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(col3, 3)); g.setIndex(idx); g.computeVertexNormals();
    const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ map: lt, normalMap: ln, roughness: 0.78, vertexColors: true, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 })); m.receiveShadow = true; m.name = 'forest-floor'; out.add(m); }
  // Fireflies: whole trees flash together, in slow waves through the wood.
  const dusk = { value: 0 };
  { const n = flies.length / 4, P = new Float32Array(n * 3), S = new Float32Array(n); for (let i = 0; i < n; i++) { P.set(flies.slice(i * 4, i * 4 + 3), i * 3); S[i] = flies[i * 4 + 3]; }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('aS', new THREE.BufferAttribute(S, 1));
    const m = new THREE.ShaderMaterial({ uniforms: { uT: wetU.uT, uDusk: dusk }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: 'attribute float aS; uniform float uT, uDusk; varying float vB; void main() { vec3 p = position; float a = aS * 40.0; p += vec3(sin(uT * 0.5 + a) + 0.4 * sin(uT * 1.3 + a * 2.0), 0.35 * sin(uT * 0.8 + a * 1.7), cos(uT * 0.43 + a * 1.3)) * 0.45; vec4 v = modelViewMatrix * vec4(p, 1.0); float d = -v.z, w = sin(uT * 2.1 - position.x * 0.045 - position.z * 0.06 + aS * 1.1); vB = pow(max(w, 0.0), 7.0) * uDusk * exp(-d * 0.012) * (0.45 + 0.55 * fract(aS * 17.0)); gl_Position = projectionMatrix * v; gl_PointSize = vB < 0.01 ? 0.0 : clamp(projectionMatrix[1][1] * 95.0 / max(d, 2.0), 3.0, 22.0); }',
      fragmentShader: 'varying float vB; void main() { float r = length(gl_PointCoord - 0.5) * 2.0, core = smoothstep(0.24, 0.05, r), halo = pow(max(1.0 - r, 0.0), 3.0) * 0.22; gl_FragColor = vec4(vec3(0.80, 1.0, 0.30) * (core * 1.5 + halo) * vB, 1.0); }' });
    const o = new THREE.Points(g, m); o.name = 'fireflies'; o.frustumCulled = false; o.renderOrder = 5; out.add(reflect(o)); }
  // Under the trees the light falls and the air turns damp and green; it comes back at the far edge.
  const sunC = wetU.uSunC.value.clone(), lights = new Map<THREE.Light, number>(), cool = new THREE.Color(0x5d6f64), hz = new THREE.Color(); let env = -1, near = 0, far = 0;
  const veil = new THREE.Mesh(new THREE.SphereGeometry(230, 24, 12), new THREE.MeshBasicMaterial({ color: cool, side: THREE.BackSide, transparent: true, depthWrite: false, fog: false })); veil.name = 'forest-mist'; veil.frustumCulled = false; veil.visible = false; veil.renderOrder = 5.5; out.add(reflect(veil));
  const line: THREE.Vector2[] = []; for (let s = from + 14; s <= to - 14; s += 12) { const p = k.track.poseAt(s, 0); line.push(new THREE.Vector2(p.x, -p.y)); }
  wetHooks.push((_renderer, scene, cam) => {
    let d = 1e9; for (const p of line) d = Math.min(d, Math.hypot(p.x - cam.position.x, p.y - cam.position.z)); const t = ss(d, 78, 16) * ss(cam.position.y, 40, 14), f = scene.fog as THREE.Fog | null;
    if (env < 0) { env = scene.environmentIntensity; if (f) { hz.copy(f.color); near = f.near; far = f.far; } scene.traverse((o) => { const l = o as THREE.Light; if (l.isLight) lights.set(l, l.intensity); }); }
    dusk.value = ss(d, 230, 40); wetU.uSunC.value.copy(sunC).multiplyScalar(1 - 0.97 * t); if (t > 0) veil.position.copy(cam.position); if (t === lastT) return; lastT = t;
    for (const [l, i] of lights) l.intensity = i * (1 - t * ((l as THREE.DirectionalLight).isDirectionalLight ? 0.985 : 0.12)); scene.environmentIntensity = env * (1 - 0.35 * t);
    if (f) { f.color.copy(hz).lerp(cool, t); f.near = near + (6 - near) * t; f.far = far + (170 - far) * t ** 0.35; }
    veil.position.copy(cam.position); veil.visible = t > 0.01; (veil.material as THREE.MeshBasicMaterial).opacity = t;
  }); let lastT = -1;
  return out;
}

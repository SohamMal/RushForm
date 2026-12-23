import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { CityKit } from './cityKit';
import { airU, block, masonry, still, vn } from './realKit';
import { Sculpt, ball, plume } from './grandTour';
import { chainShaderPatch } from './shaderPatch';

/** The living things of India, Peru and Mexico on the Seven Wonders lap (visual only): crowds, elephants, fountains, a condor, a rope bridge, the feathered serpent. */
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
type RGB = number[];
const UP = V(0, 1, 0);
const now = () => performance.now() / 1000;
/** A tube along `pts`, `r` thick at the start and `r1` at the end. */
const limb = (pts: THREE.Vector3[], r: number, r1 = r, n = 14, m = 9): THREE.BufferGeometry => { const g = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), n, 1, m), p = g.getAttribute('position'), q = g.getAttribute('normal'); for (let i = 0; i < p.count; i++) { const t = Math.floor(i / (m + 1)) / n, w = r + (r1 - r) * t - 1; p.setXYZ(i, p.getX(i) + q.getX(i) * w, p.getY(i) + q.getY(i) * w, p.getZ(i) + q.getZ(i) * w); } return g; };

export interface Person { x: number; y: number; z: number; turn: number }
const SILK = [0xe23a6a, 0xf0a020, 0x1f9a88, 0x7a3a9a, 0xf4ecdc, 0xe86a28, 0x2f62b8, 0xc21f34, 0xf2d04a, 0x3f9a4a, 0xf4f0e8];
/** People in saris, kurtas and turbans (or ponchos), some waving. Colours come in pairs: the robe, then the shawl. */
export function folk(at: Person[], cols: number[] = SILK, poncho = false): THREE.Group {
  const cells = new Map<string, Person[]>(), all = new THREE.Group(); for (const p of at) { const c = `${Math.floor(p.x / 220)}|${Math.floor(p.z / 220)}`; if (!cells.has(c)) cells.set(c, []); cells.get(c)!.push(p); }
  const kinds = people(poncho); for (const c of cells.values()) all.add(crowd(c, cols, kinds)); return all; // in squares, so only those in view are drawn
}
function people(poncho: boolean): THREE.Mesh[] {
  const lathe = (pts: number[][]) => new THREE.LatheGeometry(pts.map(([x, y]) => new THREE.Vector2(x, y)), 9);
  const skin: RGB = [0.26, 0.13, 0.075], hair: RGB = [0.015, 0.012, 0.01], gold: RGB = [0.8, 0.5, 0.12], white: RGB = [1, 1, 1], fold = (p: THREE.Vector3): RGB => { const v = 0.74 + 0.26 * Math.sin(Math.atan2(p.z, p.x) * 9 + p.y * 3); return [v, v, v]; };
  return [0, 1, 2].map((kind) => { const robe = new Sculpt(), shawl = new Sculpt(), body = new Sculpt(), up = kind === 2;
    robe.add(kind === 1 ? lathe([[0.21, 0.5], [0.23, 0.55], [0.17, 1.0], [0.2, 1.3], [0.13, 1.45], [0.05, 1.5]]) : lathe([[0.3, 0.03], [0.29, 0.1], [0.2, 0.7], [0.15, 0.98], [0.19, 1.25], [0.13, 1.42], [0.05, 1.47]]), fold);
    if (kind === 1) for (const e of [-1, 1]) body.add(limb([V(0.02, 0.6, e * 0.09), V(0, 0.05, e * 0.1)], 0.085, 0.06, 4, 7), [0.8, 0.76, 0.68]);
    for (const e of [-1, 1]) { const hand = up && e > 0 ? V(0.1, 1.95, e * 0.34) : V(0.2, 0.95, e * 0.2), mid = up && e > 0 ? V(0.05, 1.6, e * 0.36) : V(0.03, 1.1, e * 0.27); robe.add(limb([V(0, 1.36, e * 0.16), mid.clone().multiplyScalar(0.5).add(V(0, 0.68, e * 0.1)), mid], 0.062, 0.055, 3, 5), white); body.add(limb([mid, hand], 0.045, 0.035, 2, 5), skin).add(ball(0.05, 0.06, 0.04, hand.x, hand.y, hand.z, 6), skin); }
    body.add(ball(0.095, 0.125, 0.09, 0.01, 1.62, 0, 8), skin);
    if (poncho) { shawl.add(lathe([[0.36, 0.85], [0.33, 0.95], [0.2, 1.36], [0.07, 1.47]]), (p) => (Math.floor(p.y * 14) % 3 ? [1, 1, 1] : [0.25, 0.1, 0.1])); shawl.add(new THREE.CylinderGeometry(0.2, 0.22, 0.03, 12).translate(0, 1.71, 0), white).add(new THREE.CylinderGeometry(0.1, 0.12, 0.13, 10).translate(0, 1.78, 0), white); }
    else if (kind === 1) shawl.add(new THREE.TorusGeometry(0.095, 0.05, 6, 12).rotateX(1.35).translate(0, 1.71, 0), fold).add(ball(0.1, 0.075, 0.1, 0, 1.74, 0, 8), white);
    else { body.add(ball(0.105, 0.12, 0.1, -0.025, 1.645, 0, 7), hair).add(ball(0.05, 0.05, 0.05, -0.13, 1.6, 0, 7), hair); shawl.add(limb([V(0.12, 0.95, -0.16), V(0.16, 1.2, 0), V(0.02, 1.45, 0.15), V(-0.16, 1.2, 0.12), V(-0.22, 0.55, 0.1)], 0.075, 0.1, 8, 5), fold); if (kind === 0) shawl.add(new THREE.SphereGeometry(0.135, 9, 5, 0, 6.2832, 0, 1.75).rotateZ(0.5).translate(-0.02, 1.64, 0), white); body.add(new THREE.TorusGeometry(0.205, 0.02, 3, 9).rotateX(Math.PI / 2).translate(0, 0.72, 0), gold); }
    return whole([body.mesh(), robe.mesh(), shawl.mesh()]); });
}
/** Skin, robe and shawl as one piece, so a crowd draws in one go: aCloth says which of a person's two colours dyes it (0 = neither). */
function whole(parts: THREE.Mesh[]): THREE.Mesh {
  const gs = parts.map((p, cloth) => { const q = p.geometry.clone(); if (!q.index) q.setIndex(Array.from({ length: q.getAttribute('position').count }, (_, i) => i)); q.setAttribute('aCloth', new THREE.Float32BufferAttribute(new Array(q.getAttribute('position').count).fill(cloth), 1)); return q; });
  const m = (parts[0].material as THREE.MeshStandardMaterial).clone(); m.vertexColors = true;
  chainShaderPatch(m, 'folk-cloth', (sh) => { sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\n attribute float aCloth; attribute vec3 aRobe; attribute vec3 aShawl;').replace('#include <color_vertex>', '#include <color_vertex>\n vColor.rgb *= aCloth < 0.5 ? vec3(1.0) : aCloth < 1.5 ? aRobe : aShawl;'); });
  return new THREE.Mesh(mergeGeometries(gs)!, m);
}
function crowd(at: Person[], cols: number[], kinds: THREE.Mesh[]): THREE.Group {
  const out = new THREE.Group();
  const c = new THREE.Color(), q = new THREE.Quaternion();
  kinds.forEach((src, kind) => { const mine = at.filter((_p, i) => ((i * 7 + 3) % 10 < 4 ? 0 : (i * 7 + 3) % 10 < 8 ? 1 : 2) === kind); if (!mine.length) return;
    const g = src.geometry.clone(), dye = [new Float32Array(mine.length * 3), new Float32Array(mine.length * 3)], m = new THREE.InstancedMesh(g, src.material, mine.length);
    mine.forEach((p, i) => { const s = 0.92 + ((i * 0.618) % 1) * 0.16; m.setMatrixAt(i, new THREE.Matrix4().compose(V(p.x, p.y, p.z), q.setFromAxisAngle(UP, p.turn), V(s, s, s))); dye.forEach((d, part) => c.set(cols[(i * 5 + kind * 3 + part * 4 + Math.floor(i / 7)) % cols.length]).toArray(d, i * 3)); });
    g.setAttribute('aRobe', new THREE.InstancedBufferAttribute(dye[0], 3)); g.setAttribute('aShawl', new THREE.InstancedBufferAttribute(dye[1], 3)); m.castShadow = true; m.name = 'folk'; m.computeBoundingSphere(); out.add(still(m)); });
  return out;
}

/** Marigold strings between pairs of points, sagging, thick with flowers. */
export function garlands(lines: { a: THREE.Vector3; b: THREE.Vector3; sag: number; r: number; tail?: number }[]): THREE.InstancedMesh {
  const at: THREE.Vector4[] = [], tone: number[] = []; lines.forEach(({ a, b, sag, r, tail }, n) => { const N = Math.ceil(a.distanceTo(b) * 1.04 / (r * 1.45)), k = n % 4 === 3 ? 1 : n % 2 ? 0.45 : 0; for (let i = 0; i <= N; i++) { const t = i / N, p = a.clone().lerp(b, t); p.y -= Math.sin(t * Math.PI) * sag; at.push(new THREE.Vector4(p.x, p.y, p.z, r * (0.85 + ((i * 0.618) % 1) * 0.35))); tone.push(k); if (tail && i % 9 === 4) for (let j = 1; j < tail; j++) { at.push(new THREE.Vector4(p.x, p.y - j * r * 1.4, p.z, r * 0.8)); tone.push(1); } } });
  const g = new THREE.OctahedronGeometry(1.12, 0), m = new THREE.InstancedMesh(g, new THREE.MeshStandardMaterial({ roughness: 1, flatShading: true, emissive: 0x5a2200, emissiveIntensity: 0.5 }), at.length), q = new THREE.Quaternion(), c = new THREE.Color();
  at.forEach((p, i) => { q.setFromEuler(new THREE.Euler(i, i * 1.7, i * 0.6)); m.setMatrixAt(i, new THREE.Matrix4().compose(V(p.x, p.y, p.z), q, V(p.w, p.w * 0.9, p.w))); const t = tone[i]; m.setColorAt(i, c.setRGB(1, 0.24 + 0.32 * t + ((i * 0.37) % 1) * 0.08, 0.01 + 0.02 * t)); }); m.name = 'garlands'; m.computeBoundingSphere(); return still(m);
}

/** Fountain jets: plumes of falling drops, lit warm by the low sun. `at` = x, y, z, height. */
export function fountains(at: THREE.Vector4[]): THREE.Points {
  const per = 420, pos: number[] = [], a: number[] = []; for (const p of at) for (let i = 0; i < per; i++) { pos.push(p.x, p.y, p.z); a.push((i + 0.5) / per, (i * 0.618) % 1, (i * 0.3819) % 1, p.w); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('aS', new THREE.Float32BufferAttribute(a, 4));
  const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: airU, vertexShader: `attribute vec4 aS; uniform float uT; varying float vA; void main() { float v = sqrt(2.0 * 9.8 * aS.w), T = 2.0 * v / 9.8, t = fract(uT / T + aS.x) * T, k = t / T; float a = aS.y * 6.2832, r = (0.08 + 1.1 * aS.z) * t * 0.5; vec3 p = position + vec3(cos(a) * r, v * t - 4.9 * t * t, sin(a) * r); vA = (1.0 - 0.6 * k) * smoothstep(0.0, 0.05, k); vec4 mv = viewMatrix * vec4(p, 1.0); gl_PointSize = clamp((70.0 + 110.0 * k) / -mv.z, 1.5, 22.0); gl_Position = projectionMatrix * mv; }`,
    fragmentShader: 'uniform vec3 uSunC; varying float vA; void main() { vec2 q = gl_PointCoord * 2.0 - 1.0; float d = dot(q, q); if (d > 1.0) discard; gl_FragColor = vec4(mix(vec3(0.95, 0.97, 1.0), uSunC, 0.35) * 1.05, vA * 0.34 * smoothstep(1.0, 0.1, d)); }' });
  const o = new THREE.Points(g, m); o.frustumCulled = false; o.renderOrder = 5; o.name = 'fountains'; o.onBeforeRender = () => { airU.uT.value = now(); }; return o;
}

/** Royal elephants walking in procession on `side` of the road from s0 to s1: painted faces, gold-edged cloths, a canopied seat on every back. */
export function elephants(k: CityKit, s0: number, s1: number, side: 1 | -1, lat: number, n: number): THREE.InstancedMesh {
  const S = new Sculpt(), hide = (p: THREE.Vector3): RGB => { const v = 0.72 + 0.45 * vn(p.x * 9 + p.y * 3, p.z * 9 + p.y * 7) - 0.18 * Math.max(0, 1 - p.y); return [0.150 * v, 0.132 * v, 0.128 * v]; }, pink: RGB = [0.50, 0.26, 0.22], gold: RGB = [0.92, 0.55, 0.10], red: RGB = [0.62, 0.02, 0.05], ivory: RGB = [0.86, 0.80, 0.66];
  S.add(ball(1.5, 1.02, 0.92, 0, 2.15, 0, 26), hide).add(ball(0.95, 0.95, 0.86, 0.85, 2.2, 0, 20), hide).add(ball(0.9, 0.98, 0.85, -0.8, 2.12, 0, 20), hide); // barrel, shoulders, rump
  const paint = (p: THREE.Vector3): RGB => { const a = Math.abs(p.z), v = Math.sin(p.y * 17 + a * 9) * Math.sin(a * 22 - p.y * 6); return p.x > 2.18 && p.y > 2.3 ? (v > 0.42 ? [0.9, 0.42, 0.06] : v < -0.45 ? [0.72, 0.05, 0.22] : v > 0.2 ? [0.9, 0.85, 0.7] : hide(p)) : hide(p); };
  S.add(ball(0.66, 0.78, 0.60, 2.0, 2.72, 0, 26), paint).add(ball(0.36, 0.3, 0.27, 1.95, 3.32, 0.2, 14), paint).add(ball(0.36, 0.3, 0.27, 1.95, 3.32, -0.2, 14), paint).add(limb([V(1.5, 2.5, 0), V(1.9, 2.6, 0)], 0.75, 0.62, 5, 14), hide);
  S.add(limb([V(2.42, 2.5, 0), V(2.78, 2.1, 0), V(2.86, 1.45, 0), V(2.80, 0.85, 0), V(2.96, 0.42, 0), V(3.2, 0.42, 0)], 0.30, 0.085, 26, 12), (p) => { const h = hide(p), v = 0.86 + 0.2 * Math.sin(p.y * 38); return p.y > 1.7 && p.x > 2.55 && Math.sin(p.y * 24) > 0.45 ? [0.85, 0.4, 0.07] : h.map((c) => c * v); });
  const legs: [number, number, number][] = [[0.98, 0.5, 0], [0.98, -0.5, 0.5], [-0.98, 0.5, 0.25], [-0.98, -0.5, 0.75]];
  for (const [x, z] of legs) { S.add(limb([V(x, 1.75, z), V(x + (x > 0 ? 0.05 : 0.1), 0.95, z), V(x, 0.12, z)], 0.36, 0.25, 9, 12), hide).add(new THREE.CylinderGeometry(0.27, 0.30, 0.16, 12).translate(x, 0.08, z), hide); for (let i = -1; i <= 1; i++) S.add(ball(0.07, 0.07, 0.07, x + 0.25, 0.07, z + i * 0.13, 6), ivory); S.add(new THREE.TorusGeometry(0.285, 0.035, 5, 16).rotateX(Math.PI / 2).translate(x, 0.42, z), gold).add(new THREE.TorusGeometry(0.29, 0.03, 5, 16).rotateX(Math.PI / 2).translate(x, 0.52, z), red); }
  for (const e of [-1, 1]) {
    const ear = new THREE.CircleGeometry(1, 22), p = ear.getAttribute('position'); for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i); p.setXYZ(i, x * 0.52, y * (y < 0 ? 0.86 : 0.62), 0.12 * Math.sin(x * 5 + y * 3) + 0.1 * x * x); } ear.computeVertexNormals();
    S.add(ear, (q) => (q.length() > 3.0 && q.y < 2.4 ? pink : hide(q)), new THREE.Matrix4().makeTranslation(1.62, 2.72, e * 0.83).multiply(new THREE.Matrix4().makeRotationY(e > 0 ? -0.45 : 0.45))); S.add(limb([V(2.42, 2.22, e * 0.27), V(2.85, 1.82, e * 0.36), V(3.35, 1.86, e * 0.38)], 0.095, 0.03, 12, 8), ivory).add(new THREE.TorusGeometry(0.10, 0.03, 5, 12).rotateY(Math.PI / 2).translate(2.75, 1.9, e * 0.35), gold); S.add(ball(0.06, 0.07, 0.04, 2.43, 2.72, e * 0.45, 8), [0.01, 0.01, 0.01]).add(new THREE.ConeGeometry(0.07, 0.5, 7).rotateX(Math.PI).translate(1.95, 1.9, e * 0.72), gold);
  }
  S.add(limb([V(-1.62, 2.5, 0), V(-1.9, 1.9, 0), V(-1.85, 1.15, 0)], 0.07, 0.035, 8, 6), hide).add(ball(0.07, 0.17, 0.07, -1.85, 1.05, 0, 6), [0.02, 0.02, 0.02]);
  // The great cloth: a saddle bent over the back with a gold border and tassels, and one over the brow.
  { const g = new THREE.CylinderGeometry(1.09, 1.12, 2.1, 30, 12, true, -2.05, 4.1).rotateZ(Math.PI / 2).rotateX(-Math.PI / 2), p = g.getAttribute('position'); g.rotateX(Math.PI / 2 * 0); for (let i = 0; i < p.count; i++) { const y = p.getY(i), z = p.getZ(i); p.setXYZ(i, p.getX(i) - 0.05, 2.14 + y * 1.0, z * 0.98); } g.computeVertexNormals();
    S.add(g, (q) => { const ex = Math.abs(q.x + 0.05), a = Math.abs(Math.atan2(q.z, q.y - 2.14)); const edge = ex > 0.93 || a > 1.86; if (edge) return gold; if (ex > 0.82 || a > 1.72) return [0.05, 0.22, 0.20]; return Math.sin(q.x * 14) * Math.sin(a * 12) > 0.7 ? gold : red; }); for (const e of [-1, 1]) for (let i = 0; i < 12; i++) S.add(new THREE.ConeGeometry(0.05, 0.24, 5).rotateX(Math.PI).translate(-1.05 + i * 0.182, 1.52, e * 1.0), gold); }
  { const g = new THREE.SphereGeometry(0.70, 18, 8, 0, 6.2832, 0, 0.95).scale(0.95, 1.1, 0.95).rotateZ(-0.75).translate(1.98, 2.74, 0); S.add(g, (q) => (q.x > 2.42 ? gold : Math.sin(q.z * 20) * Math.sin(q.y * 20) > 0.6 ? gold : red)); }
  // The howdah: a gilded seat under a silk canopy, with its rider and the mahout on the neck.
  S.add(block(1.5, 0.16, 1.15), gold, new THREE.Matrix4().makeTranslation(-0.1, 3.24, 0)).add(block(1.4, 0.5, 0.07), gold, new THREE.Matrix4().makeTranslation(-0.1, 3.5, 0.55)).add(block(1.4, 0.5, 0.07), gold, new THREE.Matrix4().makeTranslation(-0.1, 3.5, -0.55)).add(block(0.07, 0.75, 1.1), gold, new THREE.Matrix4().makeTranslation(-0.82, 3.6, 0)).add(block(1.2, 0.2, 0.9, 0.05), red, new THREE.Matrix4().makeTranslation(-0.1, 3.4, 0)); for (const x of [-0.78, 0.58]) for (const z of [-0.52, 0.52]) S.add(new THREE.CylinderGeometry(0.035, 0.045, 1.5, 7).translate(x, 4.0, z), gold);
  S.add(new THREE.SphereGeometry(1, 20, 9, 0, 6.2832, 0, 1.45).scale(1.0, 0.62, 0.82).translate(-0.1, 4.7, 0), (q) => (q.y < 4.86 ? gold : Math.floor((Math.atan2(q.z, q.x + 0.1) + 3.1416) * 3.2) % 2 ? red : [0.85, 0.42, 0.06])).add(ball(0.09, 0.14, 0.09, -0.1, 5.4, 0, 8), gold); for (let i = 0; i < 18; i++) { const a = i / 18 * 6.283; S.add(new THREE.ConeGeometry(0.04, 0.16, 5).rotateX(Math.PI).translate(-0.1 + Math.cos(a) * 0.98, 4.72, Math.sin(a) * 0.8), gold); }
  for (const [x, y, c] of [[-0.25, 3.5, [0.8, 0.75, 0.62]], [1.35, 3.02, [0.75, 0.3, 0.04]]] as [number, number, RGB][]) S.add(new THREE.CylinderGeometry(0.13, 0.24, 0.62, 10).translate(x, y + 0.3, 0), c).add(ball(0.11, 0.13, 0.11, x + 0.02, y + 0.74, 0, 10), [0.26, 0.13, 0.075]).add(ball(0.14, 0.09, 0.14, x, y + 0.86, 0, 10), [0.8, 0.12, 0.05]);
  const src = S.mesh(undefined, 0.8), g = src.geometry, p = g.getAttribute('position'), leg = new Float32Array(p.count); for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i); leg[i] = -1; if (y < 1.55 && Math.abs(x) < 1.5 && Math.abs(Math.abs(z) - 0.5) < 0.42) leg[i] = (x > 0 ? 0 : 0.25) + (z > 0 ? 0 : 0.5); else if (x > 2.6 && y < 2.2) leg[i] = -2; }
  g.setAttribute('aLeg', new THREE.BufferAttribute(leg, 1)); g.setAttribute('aPh', new THREE.InstancedBufferAttribute(new Float32Array(Array.from({ length: n }, (_, i) => (i * 0.618) % 1)), 1)); g.scale(1.45, 1.45, 1.45);
  const mat = src.material as THREE.MeshStandardMaterial; chainShaderPatch(mat, 'elephant', (sh) => { sh.uniforms.uT = airU.uT; sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\n attribute float aLeg, aPh; uniform float uT;').replace('#include <begin_vertex>', `#include <begin_vertex>
      { float w = uT * 0.42 + aPh; if (aLeg > -0.5) { float k = clamp((2.5 - transformed.y) / 2.4, 0.0, 1.0), a = sin((w + aLeg) * 6.2832), l = max(0.0, cos((w + aLeg) * 6.2832)); transformed.x += a * 0.62 * k; transformed.y += l * 0.28 * k; } else { transformed.y += 0.05 * sin(w * 12.566); transformed.z += 0.05 * sin(w * 6.2832); if (aLeg < -1.5) { float k = clamp((3.2 - transformed.y) / 2.6, 0.0, 1.0); transformed.z += 0.42 * k * k * sin(w * 6.2832 * 0.5); transformed.x += 0.18 * k * sin(w * 6.2832 + 1.0); } } }`); });
  const m = new THREE.InstancedMesh(g, mat, n), L = s1 - s0, q = new THREE.Quaternion(), M = new THREE.Matrix4(), step = () => { const t = now(); for (let i = 0; i < n; i++) { const u = (t * 1.15 + i * L / n) % L, pose = k.track.poseAt(s0 + u, side * lat), z = Math.min(1, u / 3, (L - u) / 3); m.setMatrixAt(i, M.compose(V(pose.x, 0, -pose.y), q.setFromAxisAngle(UP, pose.heading), V(z, z, z))); } m.instanceMatrix.needsUpdate = true; airU.uT.value = t; };
  step(); m.frustumCulled = false; m.castShadow = true; m.name = 'elephants'; let last = 0; m.onBeforeRender = () => { const t = performance.now(); if (t - last > 4) { last = t; step(); } }; return m;
}

/** A giant condor that comes from behind, sweeps low over the car and climbs away ahead, again and again, between s0 and s1. */
export function condor(k: CityKit, s0: number, s1: number, span: number): THREE.Mesh {
  const S = new Sculpt(), blk = (v: number): RGB => [0.012 * v, 0.012 * v, 0.015 * v], pale: RGB = [0.72, 0.72, 0.74];
  S.add(ball(0.135, 0.05, 0.055, 0, 0, 0, 18), (p) => blk(1 + 1.6 * vn(p.x * 60, p.z * 60))).add(new THREE.TorusGeometry(0.026, 0.015, 8, 16).rotateY(Math.PI / 2).translate(0.125, 0.006, 0), pale).add(ball(0.03, 0.02, 0.018, 0.165, 0.008, 0, 12), [0.45, 0.13, 0.09]).add(new THREE.ConeGeometry(0.011, 0.034, 8).rotateZ(-Math.PI / 2 - 0.25).translate(0.205, 0.0, 0), [0.75, 0.66, 0.45]).add(ball(0.018, 0.008, 0.004, 0.17, 0.028, 0, 7), [0.32, 0.06, 0.05]);
  for (let i = -5; i <= 5; i++) S.add(plume(0.135, 0.028, 0), (p) => blk(1 + 1.2 * ((p.y * 40) % 1)), new THREE.Matrix4().makeTranslation(-0.10, 0.002 - Math.abs(i) * 0.0008, 0).multiply(new THREE.Matrix4().makeRotationY(i * 0.075)).multiply(new THREE.Matrix4().makeRotationZ(Math.PI / 2)).multiply(new THREE.Matrix4().makeRotationY(Math.PI / 2)));
  for (const e of [-1, 1]) { // coverts, then rows of long feathers with fingers at the tip
    const w = new THREE.PlaneGeometry(1, 1, 18, 5), p = w.getAttribute('position'); for (let i = 0; i < p.count; i++) { const u = p.getX(i) + 0.5, v = p.getY(i); p.setXYZ(i, 0.045 + 0.055 * Math.sin(u * 2.6) - 0.05 * u * u + v * (0.105 - 0.045 * u) , 0.012 * (1 - 4 * v * v), e * (0.03 + u * 0.38)); } w.computeVertexNormals(); S.add(w, (q) => blk(1.2 + 2.2 * (((q.x * 95 + Math.abs(q.z) * 40) % 1 + 1) % 1)));
    for (let i = 0; i < 25; i++) { const u = i / 24, tip = u > 0.66, len = tip ? 0.15 + 0.06 * Math.sin((u - 0.66) * 9) : 0.12, a = tip ? (u - 0.62) * 3.7 : 0.04, white = u > 0.06 && u < 0.66; S.add(plume(len, 0.027, 0), (q) => (white && q.x > -0.055 ? pale.map((c) => c * (0.75 + 0.25 * Math.sin(q.z * 300))) : blk(1 + 1.5 * ((Math.abs(q.z) * 70) % 1))), new THREE.Matrix4().makeTranslation(0.028 + 0.05 * Math.sin(u * 2.6) - 0.05 * u * u, -0.004 + (i % 2) * 0.002, e * (0.035 + u * 0.385)).multiply(new THREE.Matrix4().makeRotationY(-e * a)).multiply(new THREE.Matrix4().makeRotationZ(Math.PI / 2)).multiply(new THREE.Matrix4().makeRotationY(Math.PI / 2))); } }
  const m = S.mesh(undefined, 0.75), g = m.geometry; g.scale(span, span, span); const mat = m.material as THREE.MeshStandardMaterial;
  chainShaderPatch(mat, 'condor', (sh) => { sh.uniforms.uT = airU.uT; sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\n uniform float uT;').replace('#include <begin_vertex>', `#include <begin_vertex>\n { float u = abs(position.z) / ${(span * 0.5).toFixed(1)}, beat = sin(uT * 2.1 - u * 1.1) * smoothstep(-0.3, 0.6, sin(uT * 0.55)); transformed.y += u * u * ${(span * 0.09).toFixed(2)} + u * ${(span * 0.13).toFixed(2)} * beat + smoothstep(0.75, 1.1, u) * ${(span * 0.05).toFixed(2)}; }`); });
  m.frustumCulled = false; m.castShadow = false; m.matrixAutoUpdate = false; m.matrixWorldAutoUpdate = false; m.updateMatrixWorld = () => {}; m.name = 'condor';
  const eye = V(0, 0, 0), to = V(0, 0, 0), M = new THREE.Matrix4(), way = (s: number, u: number, out: THREE.Vector3) => { const p = k.track.poseAt(s, 9 * Math.sin(u * 5.2 + 0.6) * (0.35 + u)); return out.set(p.x, 7.2 + 3 * (1 - Math.min(1, u * 3.4)) + 46 * Math.max(0, u - 0.42) ** 1.5, -p.y); };
  m.onBeforeRender = (_r, _s, cam) => { const t = now(); airU.uT.value = t; const C = 9.5, u = (t % C) / C, [, sc] = k.nearest(cam.matrixWorld.elements[12], cam.matrixWorld.elements[14]), s = Math.min(s1, Math.max(s0 - 60, sc)) - 32 + 190 * u; way(s, u, eye); way(s + 4, u + 0.02, to); const d = to.clone().sub(eye).normalize(), side = V(0, 0, 0).crossVectors(d, UP).normalize(), roll = 0.42 * Math.cos(u * 5.2 + 0.6), up = V(0, 0, 0).crossVectors(side, d).applyAxisAngle(d, -roll); side.crossVectors(d, up); m.matrixWorld.copy(M.makeBasis(d, up, side).setPosition(eye)); };
  return m;
}

/** Shafts of sun falling through torn cloud: `at` = top x, y, z and lean x, z, length, width. */
export function sunShafts(at: number[][], colour: number, power: number): THREE.Mesh {
  const g = new THREE.InstancedBufferGeometry(), q = new THREE.PlaneGeometry(1, 1).translate(0, -0.5, 0), a: number[] = [], b: number[] = []; g.index = q.index; g.setAttribute('position', q.getAttribute('position')); for (const s of at) { a.push(s[0], s[1], s[2], s[6]); b.push(s[3], -s[5], s[4]); }
  g.setAttribute('aA', new THREE.InstancedBufferAttribute(new Float32Array(a), 4)); g.setAttribute('aB', new THREE.InstancedBufferAttribute(new Float32Array(b), 3)); g.instanceCount = at.length;
  const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { ...airU, uC: { value: new THREE.Color(colour).multiplyScalar(power) } }, vertexShader: 'attribute vec4 aA; attribute vec3 aB; varying vec3 vU; void main() { float d = -position.y; vec3 c = aA.xyz + aB * d, r = normalize(cross(aB, cameraPosition - c)); c += r * position.x * aA.w * (0.5 + 1.1 * d); vec4 mv = viewMatrix * vec4(c, 1.0); vU = vec3(position.x * 2.0, d, smoothstep(12.0, 90.0, -mv.z)); gl_Position = projectionMatrix * mv; }',
    fragmentShader: 'uniform vec3 uC; uniform float uT; varying vec3 vU; void main() { float e = (1.0 - vU.x * vU.x); e *= e * (0.7 + 0.3 * sin(vU.x * 9.0 + uT * 0.12)); gl_FragColor = vec4(uC * e * smoothstep(0.0, 0.12, vU.y) * (1.0 - vU.y) * vU.z, 1.0); }' });
  const o = new THREE.Mesh(g, m); o.frustumCulled = false; o.renderOrder = 7; o.name = 'sun shafts'; o.onBeforeRender = () => { airU.uT.value = now(); }; return o;
}

/** A grass-rope bridge across the road at s, `h` up at its lowest, between stone piers; people stand on it. */
export function ropeBridge(k: CityKit, s: number, h: number, half: number, rise: number): THREE.Group {
  const p = k.track.poseAt(s, 0), f = k.at(p.x, -p.y, p.heading + Math.PI / 2), rope = k.paint(0x9a7a44, 1), slat = k.paint(0x7a5a34, 1), stone = masonry(59, [172, 170, 160], 12), y = (x: number) => h + rise * (x / half) ** 2;
  for (const e of [-1, 1]) { k.put(stone, block(5, h + rise + 3.2, 6, 0.5), f, e * (half + 2.5), (h + rise + 3.2) / 2 - 0.2, 0); for (const z of [-1, 1]) k.put(stone, block(1.6, 3.4, 1.6, 0.2), f, e * (half + 1), h + rise + 3.2, z * 1.9); }
  for (const z of [-1, 1]) for (const [dy, r] of [[0, 0.17], [1.25, 0.13]] as const) { const pts: THREE.Vector3[] = []; for (let i = 0; i <= 30; i++) { const x = -half + 2 * half * i / 30; pts.push(V(x, y(x) + dy, z * (0.95 + dy * 0.22))); } k.put(rope, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 50, r, 6), f); }
  for (let x = -half + 0.3; x < half; x += 0.62) { k.put(slat, block(0.34, 0.09, 2.0), f, x, y(x) + 0.1, 0); for (const z of [-1, 1]) { k.rod(rope, f, V(x, y(x), z * 0.95), V(x + 0.3, y(x + 0.3) + 1.25, z * 1.22), 0.04, 4, false); k.rod(rope, f, V(x + 0.6, y(x + 0.6), z * 0.95), V(x + 0.3, y(x + 0.3) + 1.25, z * 1.22), 0.04, 4, false); } }
  const at: Person[] = []; for (let i = 0; i < 26; i++) { const x = -half + 3 + (2 * half - 6) * ((i * 0.618) % 1), w = V(x, y(x) + 0.14, ((i % 3) - 1) * 0.5).applyMatrix4(f); at.push({ x: w.x, y: w.y, z: w.z, turn: p.heading + Math.PI + (i % 5 - 2) * 0.2 }); }
  return folk(at, [0xc8283c, 0xe8a02a, 0x2f7ab0, 0x8a2f7a, 0xe2562a, 0x2f8a5a, 0xf0e4c8], true);
}

/** Carved and painted glyph blocks for the walls of the passage, 8 m a tile. */
export function glyphs(): THREE.MeshStandardMaterial {
  const draw = (grey: boolean) => { const e = document.createElement('canvas'); e.width = e.height = 1024; const c = e.getContext('2d', { willReadFrequently: true }); let q = 41; const r = () => ((q = (q * 16807) % 2147483647) / 2147483647); if (c) { c.fillStyle = grey ? '#222' : '#8d7650'; c.fillRect(0, 0, 1024, 1024); const n = 5, w = 1024 / n; for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const x = i * w, y = j * w, col = ['#a83a24', '#2a8a80', '#c89a3a', '#d8c69a', '#b0552c'][Math.floor(r() * 5)], ink = grey ? '#444' : '#4a3826'; c.fillStyle = grey ? '#aaa' : '#dccba0'; c.beginPath(); c.roundRect(x + 9, y + 9, w - 18, w - 18, 34); c.fill(); c.lineWidth = 9; c.strokeStyle = ink; c.stroke(); c.fillStyle = grey ? '#eee' : col; const X = x + w / 2, Y = y + w / 2; c.beginPath(); c.roundRect(X - 62, Y - 58, 82, 112, 26); c.fill(); c.lineWidth = 7; c.stroke(); c.beginPath(); c.arc(X - 28, Y - 22, 15, 0, 7); c.stroke(); c.beginPath(); c.arc(X - 28, Y - 22, 5, 0, 7); c.fillStyle = ink; c.fill(); c.beginPath(); c.moveTo(X - 60, Y + 18); c.quadraticCurveTo(X - 20, Y + 36, X + 8, Y + 10); c.stroke(); for (let k = 0; k < 4; k++) { c.beginPath(); c.roundRect(X + 28, Y - 56 + k * 29, 38 - (k % 2) * 8, 21, 8); c.fillStyle = grey ? '#ddd' : k % 2 ? col : '#d9bd7a'; c.fill(); c.stroke(); } for (let k = 0; k < 3; k++) { c.beginPath(); c.arc(X - 46 + k * 26, Y + 70, 9, 0, 7); c.fillStyle = grey ? '#eee' : '#c7462c'; c.fill(); c.lineWidth = 5; c.stroke(); } } for (let i = 0; i < 700; i++) { c.fillStyle = `rgba(${r() < 0.6 ? '60,44,28' : '245,232,200'},${0.05 + r() * 0.16})`; c.beginPath(); c.ellipse(r() * 1024, r() * 1024, 2 + r() * 24, 1 + r() * 12, r() * 6, 0, 7); c.fill(); } }
    const t = new THREE.CanvasTexture(e); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; if (!grey) t.colorSpace = THREE.SRGBColorSpace; return t; };
  return new THREE.MeshStandardMaterial({ map: draw(false), bumpMap: draw(true), bumpScale: 5, roughness: 0.9, side: THREE.DoubleSide });
}

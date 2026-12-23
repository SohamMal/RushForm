import * as THREE from 'three';
import { airU, vn } from './realKit';
import { Sculpt, ball } from './grandTour';
import { chainShaderPatch } from './shaderPatch';

/** Kukulkan as a living animal (visual only): a giant snake with keeled scales, wet eyes and a crest of quetzal feathers. */
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const UP = V(0, 1, 0), now = () => performance.now() / 1000;

/** How the body swims and breathes; `l` is metres behind the head. Shared by skin and feathers. */
const swim = (R: number) => `{ float l = aSk.x, amp = smoothstep(0.0, 14.0, l); transformed += aSide * sin(l * 0.20 - uT * 1.5) * amp * ${(R * 0.32).toFixed(2)}; transformed.y += (0.5 + 0.5 * sin(l * 0.27 - uT * 1.2)) * amp * ${(R * 0.22).toFixed(2)}; }`;

/** Snake skin. aSk = metres along, metres round from the spine; aZone = 1 belly plates, 2 flesh of the mouth. `size` = scale length in metres. */
function skin(key: string, size: number, move: string): THREE.MeshPhysicalMaterial {
  const m = new THREE.MeshPhysicalMaterial({ roughness: 0.42, clearcoat: 0.35, clearcoatRoughness: 0.35, side: THREE.DoubleSide });
  chainShaderPatch(m, `kukulkan-${key}`, (sh) => { sh.uniforms.uT = airU.uT; sh.uniforms.uNoise = airU.uNoise;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\n attribute vec2 aSk; attribute vec3 aSide; attribute float aZone; uniform float uT; varying vec2 vSk; varying float vZone;').replace('#include <begin_vertex>', `#include <begin_vertex>\n vSk = aSk; vZone = aZone; ${move}`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
      varying vec2 vSk; varying float vZone; uniform sampler2D uNoise; float gH, gId, gEdge;
      // Overlapping keeled scales: returns height, sets a random number per scale and how near its edge we are.
      float scales(vec2 p) { vec2 g = vec2(p.x, p.y * 1.25); float best = -1.0; gEdge = 0.0; for (int j = 0; j < 2; j++) for (int i = 0; i < 2; i++) { vec2 c = floor(g) + vec2(float(i), float(j)); vec2 o = vec2(c.x, c.y + 0.5 * mod(c.x, 2.0)); vec2 d = g - o; d.y -= 0.0; float q = abs(d.x + 0.12) * 0.86 + abs(d.y) * 0.98 + 0.55 * d.x * d.x; float h = 1.0 - q * 1.15 - d.x * 0.35; if (h > best) { best = h; gId = fract(sin(dot(c, vec2(12.9898, 78.233))) * 43758.5453); gEdge = q; gH = exp(-abs(d.y) * 16.0) * smoothstep(0.75, 0.1, abs(d.x)); } } return best + 0.16 * gH; }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
      vec2 sp = vSk / ${size.toFixed(3)}; float far = clamp(fwidth(sp.x) + fwidth(sp.y), 0.0, 1.0), hgt = 0.0; vec3 skn;
      vec4 n1 = texture2D(uNoise, vSk / 19.0), n2 = texture2D(uNoise, vSk / 4.7);
      if (vZone > 1.5${key === 'head' ? ' || !gl_FrontFacing' : ''}) { skn = mix(vec3(0.20, 0.035, 0.035), vec3(0.40, 0.11, 0.095), n2.r); skn *= 0.8 + 0.3 * sin(vSk.x * 9.0) * 0.3; }
      else if (vZone > 0.5) { float r = vSk.x / ${(size * 1.7).toFixed(3)}, f = fract(r); hgt = f * 0.9; skn = mix(vec3(0.52, 0.44, 0.25), vec3(0.68, 0.61, 0.40), n2.g) * (0.45 + 0.6 * smoothstep(0.0, 0.18, f)); }
      else { hgt = scales(sp); float around = abs(vSk.y), band = abs(fract(vSk.x / ${(size * 15).toFixed(2)} + 0.12 * (n1.r - 0.5)) - 0.5) * 2.0;
        vec3 back = mix(vec3(0.018, 0.075, 0.045), vec3(0.045, 0.17, 0.085), gId), side = mix(vec3(0.085, 0.20, 0.075), vec3(0.20, 0.27, 0.085), gId); skn = mix(back, side, smoothstep(0.6, 2.6, around + 1.2 * (n1.g - 0.5)));
        float dia = around / ${(size * 6.5).toFixed(2)} + band * 0.95; skn = mix(skn, vec3(0.012, 0.022, 0.016), smoothstep(0.62, 0.52, dia) * 0.85); skn = mix(skn, vec3(0.42, 0.33, 0.095), smoothstep(0.10, 0.03, abs(dia - 0.66)) * 0.75);
        skn *= 0.78 + 0.5 * n2.r; skn *= mix(1.0 - 0.72 * smoothstep(0.52, 0.80, gEdge), 0.82, smoothstep(0.35, 0.8, far)); skn += vec3(0.03, 0.05, 0.02) * gH * (1.0 - far); }
      skn = mix(skn, vec3(0.24, 0.20, 0.13), smoothstep(0.55, 0.75, n1.b) * 0.22); diffuseColor.rgb = skn;`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
      { float a = ${(size * 0.42).toFixed(3)} * (1.0 - smoothstep(0.25, 0.7, far)); vec3 px = dFdx(-vViewPosition), py = dFdy(-vViewPosition), r1 = cross(py, normal), r2 = cross(normal, px); float det = dot(px, r1), hx = dFdx(hgt), hy = dFdy(hgt); hx = clamp(hx, -0.35, 0.35); hy = clamp(hy, -0.35, 0.35); vec3 gr = sign(det) * (hx * r1 + hy * r2) * a; normal = normalize(abs(det) * normal - gr); }`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      if (vZone < 0.5) { float fr = pow(1.0 - max(dot(normalize(vNormal), normalize(vViewPosition)), 0.0), 2.5); totalEmissiveRadiance += mix(vec3(0.0, 0.10, 0.07), vec3(0.03, 0.05, 0.16), gId) * fr * 0.9; }`); });
  return m;
}

/** One long feather, drawn barb by barb, shining from emerald to blue; red down at the root. */
function featherMap(): THREE.CanvasTexture {
  const e = document.createElement('canvas'); e.width = 256; e.height = 1024; const c = e.getContext('2d', { willReadFrequently: true }); let q = 19; const r = () => ((q = (q * 16807) % 2147483647) / 2147483647);
  if (c) { c.clearRect(0, 0, 256, 1024); const wide = (t: number) => 108 * Math.min(1, t * 7) ** 0.6 * (1 - t) ** 0.42; let gap = 0;
    for (let i = 0; i < 1500; i++) { const t = i / 1500, y = 1010 - t * 985; if (r() < 0.012) gap = 5 + r() * 9; gap--; for (const s of [-1, 1]) { const w = wide(t) * (0.86 + r() * 0.16) * (gap > 0 && s > 0 ? 0.55 : 1), h = 158 + 34 * Math.sin(t * 5 + 1) + (r() - 0.5) * 16, l = 17 + r() * 18 + (i % 9 === 0 ? 10 : 0); c.strokeStyle = t < 0.13 ? `hsl(${8 + r() * 10},62%,${l}%)` : `hsl(${h},${46 + r() * 24}%,${l * 0.82}%)`; c.lineWidth = 1.7; c.beginPath(); c.moveTo(128, y); c.quadraticCurveTo(128 + s * w * 0.55, y - 12, 128 + s * w, y - 30 - w * 0.30); c.stroke(); } }
    c.strokeStyle = '#33261a'; c.lineWidth = 7; c.beginPath(); c.moveTo(128, 1024); c.lineTo(128, 520); c.stroke(); c.lineWidth = 3.4; c.beginPath(); c.moveTo(128, 520); c.lineTo(128, 60); c.stroke(); }
  const t = new THREE.CanvasTexture(e); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}
function plumage(key: string, move: string): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ map: featherMap(), alphaTest: 0.35, roughness: 0.48, side: THREE.DoubleSide, vertexColors: true });
  chainShaderPatch(m, `quetzal-${key}`, (sh) => { sh.uniforms.uT = airU.uT;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\n attribute vec2 aSk; attribute vec3 aSide; uniform float uT;').replace('#include <begin_vertex>', `#include <begin_vertex>\n transformed += aSide * sin(uT * 3.1 + aSk.x * 1.9 + aSk.y * 2.0) * aSk.y * aSk.y * 0.16; transformed.y += 0.07 * aSk.y * sin(uT * 4.3 + aSk.x * 3.1); ${move}`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\n { float fr = 1.0 - abs(dot(normalize(vNormal), normalize(vViewPosition))); totalEmissiveRadiance += diffuseColor.rgb * mix(vec3(0.05, 0.16, 0.08), vec3(0.08, 0.30, 0.80), fr) * (0.2 + fr); }`); });
  return m;
}
/** Gathers feathers: root, direction, face normal, length, width, droop. */
class Plumes {
  pos: number[] = []; nor: number[] = []; uv: number[] = []; col: number[] = []; sk: number[] = []; sd: number[] = []; idx: number[] = [];
  add(root: THREE.Vector3, dir: THREE.Vector3, face: THREE.Vector3, side: THREE.Vector3, len: number, w: number, droop: number, l: number, tone: number): void {
    const x = V(0, 0, 0).crossVectors(dir, face).normalize(), n = V(0, 0, 0).crossVectors(x, dir).normalize(), b = this.pos.length / 3, N = 7;
    for (let i = 0; i <= N; i++) { const t = i / N, c = root.clone().addScaledVector(dir, len * t * (1 - 0.1 * t * Math.abs(droop))).addScaledVector(n, -droop * len * t * t * 0.45); for (const e of [-1, 0, 1]) { const p = c.clone().addScaledVector(x, e * w * 0.5).addScaledVector(n, -Math.abs(e) * w * 0.10); this.pos.push(p.x, p.y, p.z); const q = n.clone().addScaledVector(x, e * 0.35).addScaledVector(dir, droop * t * 0.8).normalize(); this.nor.push(q.x, q.y, q.z); this.uv.push(0.5 + e * 0.5, t); this.col.push(tone, tone, tone); this.sk.push(l, t * len * 0.5); this.sd.push(side.x, side.y, side.z); } if (i) for (const e of [0, 1]) { const a = b + (i - 1) * 3 + e; this.idx.push(a, a + 1, a + 3, a + 1, a + 4, a + 3); } }
  }
  mesh(m: THREE.Material): THREE.Mesh { const g = new THREE.BufferGeometry(); for (const [k, a, n] of [['position', this.pos, 3], ['normal', this.nor, 3], ['uv', this.uv, 2], ['color', this.col, 3], ['aSk', this.sk, 2], ['aSide', this.sd, 3]] as const) g.setAttribute(k, new THREE.Float32BufferAttribute(a, n)); g.setIndex(this.idx); const o = new THREE.Mesh(g, m); o.frustumCulled = false; return o; }
}

/** A skin tube through sections [x, top, bottom, half width]; `mouth` = which way the flesh of the mouth faces. */
function jaw(rows: number[][], mouth: 1 | -1, shape: (p: THREE.Vector3) => void): THREE.BufferGeometry {
  const M = 40, N = 56, pos: number[] = [], sk: number[] = [], zone: number[] = [], sd: number[] = [], idx: number[] = [], cr = (i: number, c: number, t: number) => { const g = (q: number) => rows[Math.max(0, Math.min(rows.length - 1, q))][c], a = g(i - 1), b = g(i), d = g(i + 1), e = g(i + 2); return 0.5 * (2 * b + (d - a) * t + (2 * a - 5 * b + 4 * d - e) * t * t + (3 * b - a - 3 * d + e) * t * t * t); };
  for (let i = 0; i <= N; i++) { const u = (i / N) * (rows.length - 1), q = Math.min(rows.length - 2, Math.floor(u)), t = u - q, x = cr(q, 0, t), y1 = cr(q, 1, t), y0 = cr(q, 2, t), w = Math.max(0.02, cr(q, 3, t)), lip = mouth < 0 ? y0 + (y1 - y0) * 0.16 : y1 - (y1 - y0) * 0.16;
    for (let j = 0; j <= M; j++) { const a = (j / M) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a), flat = mouth < 0 ? c < 0 : c > 0, y = c > 0 ? lip + (y1 - lip) * Math.abs(c) ** (flat ? 1.6 : 0.9) : lip - (lip - y0) * Math.abs(c) ** (flat ? 1.6 : 0.9), p = V(x, flat ? lip + (y - lip) * -0.6 : y, Math.sign(s) * Math.abs(s) ** 0.86 * w * (flat ? 0.93 : 1)); if (!flat) shape(p); pos.push(p.x, p.y, p.z); sk.push(x + 40, (mouth < 0 ? (j / M < 0.5 ? j / M : j / M - 1) : (j / M - 0.5)) * 2.4 * (w + (y1 - y0) * 0.5) * 1.6); zone.push(flat ? 2 : mouth > 0 && Math.abs(j / M - 0.5) < 0.11 ? 1 : 0); sd.push(0, 0, 1); } }
  for (let i = 0; i < N; i++) for (let j = 0; j < M; j++) { const a = i * (M + 1) + j; idx.push(a, a + 1, a + M + 1, a + 1, a + M + 2, a + M + 1); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('aSk', new THREE.Float32BufferAttribute(sk, 2)); g.setAttribute('aZone', new THREE.Float32BufferAttribute(zone, 1)); g.setAttribute('aSide', new THREE.Float32BufferAttribute(sd, 3)); g.setIndex(idx); g.computeVertexNormals(); return g;
}

/** The serpent: its body runs through `pts` (head first); the head sways, breathes and opens its mouth, facing `face`. */
export function kukulkan(pts: THREE.Vector3[], R: number, face: number): THREE.Group {
  const out = new THREE.Group(), curve = new THREE.CatmullRomCurve3(pts, false, 'centripetal'), len = curve.getLength(), N = 420, M = 28, r = (() => { let q = 77; return () => ((q = (q * 16807) % 2147483647) / 2147483647); })();
  const girth = (u: number) => R * (0.66 + 0.42 * Math.sin(Math.min(1, u * 4.5) * 1.57)) * (u > 0.7 ? 1 - 0.78 * ((u - 0.7) / 0.3) ** 1.4 : 1), A = V(0, 0, 0), T = V(0, 0, 0), X = V(0, 0, 0), Y = V(0, 0, 0), ringAt = (u: number) => { curve.getPointAt(u, A); curve.getTangentAt(u, T); X.crossVectors(T, UP); if (X.lengthSq() < 0.02) X.set(1, 0, 0); X.normalize(); Y.crossVectors(X, T).normalize(); };
  const pos: number[] = [], nor: number[] = [], sk: number[] = [], sd: number[] = [], zone: number[] = [], idx: number[] = [];
  for (let i = 0; i <= N; i++) { const u = i / N, g = girth(u); ringAt(u); for (let j = 0; j <= M; j++) { const a = (j / M) * Math.PI * 2, c = Math.cos(a), n = Y.clone().multiplyScalar(c).addScaledVector(X, Math.sin(a)), k = g * (c < -0.6 ? 0.93 : 1 + 0.05 * Math.max(0, c) ** 8); pos.push(A.x + n.x * k, A.y + n.y * k, A.z + n.z * k); nor.push(n.x, n.y, n.z); sk.push(u * len, (j / M < 0.5 ? j / M : j / M - 1) * Math.PI * 2 * R); sd.push(X.x, X.y, X.z); zone.push(c < -0.72 ? 1 : 0); } }
  for (let i = 0; i < N; i++) for (let j = 0; j < M; j++) { const a = i * (M + 1) + j; idx.push(a, a + 1, a + M + 1, a + 1, a + M + 2, a + M + 1); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('aSk', new THREE.Float32BufferAttribute(sk, 2)); g.setAttribute('aSide', new THREE.Float32BufferAttribute(sd, 3)); g.setAttribute('aZone', new THREE.Float32BufferAttribute(zone, 1)); g.setIndex(idx);
  const body = new THREE.Mesh(g, skin(`body-${Math.round(len)}`, 0.62, swim(R))); body.castShadow = body.receiveShadow = true; body.frustumCulled = false; body.name = 'kukulkan'; body.onBeforeRender = () => { airU.uT.value = now(); }; out.add(body);
  // Feathers lying back along the spine, longest behind the head.
  const F = new Plumes(), rows = Math.floor(len / 0.55); for (let i = 1; i < rows; i++) { const u = i / rows, k = girth(u), big = 1 + 1.2 * Math.max(0, 1 - u * 6); ringAt(u); for (const e of [-1, 0, 1]) { const a = e * 0.42 + (r() - 0.5) * 0.24, n = Y.clone().multiplyScalar(Math.cos(a)).addScaledVector(X, Math.sin(a)), d = T.clone().addScaledVector(n, 0.42 + r() * 0.3).addScaledVector(X, (r() - 0.5) * 0.3).normalize(); F.add(A.clone().addScaledVector(n, k * 0.96), d, n, X, R * (0.62 + r() * 0.35) * big * (u > 0.7 ? 1.7 - u : 1), R * 0.21 * (0.8 + r() * 0.4), 0.35 + r() * 0.3, u * len, 0.65 + r() * 0.5); } }
  const fur = F.mesh(plumage(`body-${Math.round(len)}`, swim(R))); fur.castShadow = true; fur.name = 'kukulkan feathers'; out.add(fur);

  // The head: a heavy viper's skull with ridged brows, and a lower jaw hanging open.
  const scaleM = skin('head', 0.40, ''), knob = (p: THREE.Vector3, x: number, y: number, z: number, rad: number, h: number) => { const d = Math.hypot(p.x - x, p.y - y, Math.abs(p.z) - z); if (d < rad) { const k = h * (1 - (d / rad) ** 2) ** 2, l = Math.hypot(p.y, p.z) || 1; p.y += k * 0.75; p.z += Math.sign(p.z) * k * 0.55 * (Math.abs(p.z) / l + 0.4); } };
  const skull = jaw([[-5.5, 1.75, -1.45, 1.75], [-4.0, 1.85, -1.4, 1.95], [-2.2, 2.2, -1.1, 2.75], [-0.4, 2.45, -0.45, 3.15], [1.6, 2.6, 0.15, 2.85], [3.4, 2.35, 0.42, 2.25], [5.4, 1.85, 0.42, 1.85], [7.4, 1.6, 0.36, 1.62], [8.9, 1.32, 0.22, 1.25], [9.7, 0.95, 0.30, 0.65], [9.95, 0.62, 0.50, 0.12]], -1, (p) => { knob(p, 2.6, 2.3, 1.75, 1.7, 0.85); knob(p, 8.7, 1.4, 0.7, 0.75, 0.32); knob(p, -0.8, 0.6, 2.9, 2.0, 0.5); const w = Math.abs(p.z); if (p.y > 0.9 && w < 1.3 && p.x > 3) p.y -= 0.16 * (1 - w / 1.3); p.y += 0.05 * (vn(p.x * 2.2, p.z * 2.2) - 0.5); });
  const lower = jaw([[-2.6, 0.2, -1.2, 2.0], [-1.0, 0.15, -1.45, 2.65], [1.2, 0.1, -1.35, 2.55], [3.6, 0.12, -1.0, 2.0], [6.0, 0.16, -0.82, 1.6], [7.9, 0.22, -0.66, 1.22], [8.9, 0.24, -0.38, 0.72], [9.2, 0.12, -0.08, 0.12]], 1, () => { /* smooth */ }), OPEN = 0.31, JM = new THREE.Matrix4().makeRotationZ(-OPEN).setPosition(-0.6, -0.55, 0);
  lower.applyMatrix4(JM);
  const D = new Sculpt(), ivory = (p: THREE.Vector3): number[] => { const v = 0.8 + 0.25 * vn(p.x * 5, p.y * 3); return [0.70 * v, 0.62 * v, 0.44 * v]; }, tooth = (x: number, y: number, z: number, h: number, rad: number, back: number, m?: THREE.Matrix4) => { const c = new THREE.CatmullRomCurve3([V(x, y, z), V(x + 0.12 * Math.abs(h), y + h * 0.5, z), V(x - back * Math.abs(h), y + h, z * 0.97)]), t = new THREE.TubeGeometry(c, 8, 1, 8), p = t.getAttribute('position'), n = t.getAttribute('normal'); for (let i = 0; i < p.count; i++) { const w = rad * (1 - Math.floor(i / 9) / 8) ** 0.75 + 0.006 - 1; p.setXYZ(i, p.getX(i) + n.getX(i) * w, p.getY(i) + n.getY(i) * w, p.getZ(i) + n.getZ(i) * w); } t.computeVertexNormals(); D.add(t, ivory, m); };
  for (const s of [-1, 1]) { tooth(7.7, 0.55, s * 1.15, -2.5, 0.25, 0.30); tooth(6.9, 0.55, s * 1.35, -1.5, 0.17, 0.3); for (let i = 0; i < 11; i++) tooth(0.9 + i * 0.52, 0.5, s * (2.25 - i * 0.085), -(0.42 + r() * 0.3), 0.10, 0.35); tooth(7.6, 0.0, s * 0.95, 1.5, 0.18, 0.25, JM); for (let i = 0; i < 11; i++) tooth(1.4 + i * 0.52, 0.05, s * (2.1 - i * 0.10), 0.38 + r() * 0.26, 0.09, 0.3, JM); }
  // Eye: amber with a slit pupil under a heavy lid; nostrils and heat pits.
  const EM = new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.05, clearcoat: 1, clearcoatRoughness: 0.02 });
  const eg = new THREE.SphereGeometry(0.62, 48, 32), ec: number[] = [], ep = eg.getAttribute('position'); for (let i = 0; i < ep.count; i++) { const x = ep.getX(i) - 0.12, y = ep.getY(i), z = ep.getZ(i), d = Math.hypot(x, y), sl = Math.abs(x) / 0.085 + (y / 0.40) ** 2, v = 0.7 + 0.5 * vn(Math.atan2(y, x) * 9, d * 6); if (z < 0.2) ec.push(0.02, 0.025, 0.015); else if (sl < 1) ec.push(0.003, 0.003, 0.003); else if (d < 0.54) ec.push(0.78 * v, (0.26 + 0.34 * (1 - d / 0.54)) * v, 0.025); else ec.push(0.03, 0.025, 0.012); } eg.setAttribute('color', new THREE.Float32BufferAttribute(ec, 3));
  const flip = eg.clone().rotateY(Math.PI), parts: THREE.Mesh[] = [];
  const el = new THREE.Mesh(eg.applyMatrix4(new THREE.Matrix4().makeRotationY(0.32).setPosition(2.75, 1.72, 2.22)), EM); const er = new THREE.Mesh(flip.applyMatrix4(new THREE.Matrix4().makeRotationY(-0.32).setPosition(2.75, 1.72, -2.22)), EM);
  for (const s of [-1, 1]) D.add(ball(0.17, 0.12, 0.10, 9.05, 1.12, s * 0.80, 10), [0.004, 0.006, 0.004]).add(ball(0.19, 0.13, 0.08, 6.0, 1.15, s * 1.80, 10), [0.006, 0.008, 0.006]);
  { const flick = (z: number) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3([V(8.6, 0.25, z * 0.2), V(10.2, -0.05, z * 0.5), V(11.4, 0.35, z * 1.6)]), 12, 0.055, 6); D.add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([V(1, 0.15, 0), V(5, 0.4, 0), V(8.7, 0.25, 0)]), 16, 0.10, 8).scale(1, 0.6, 1.6), [0.03, 0.008, 0.013], JM).add(flick(1), [0.04, 0.01, 0.018], JM).add(flick(-1), [0.04, 0.01, 0.018], JM); }
  // Heavy lids: a scaled ridge over each eye.
  const lids = [-1, 1].map((s) => { const b = new THREE.SphereGeometry(1, 26, 16).scale(1.25, 0.34, 0.62).applyMatrix4(new THREE.Matrix4().makeRotationZ(-0.16).setPosition(2.55, 2.26, s * 2.12)), p = b.getAttribute('position'), a: number[] = []; for (let i = 0; i < p.count; i++) a.push(p.getX(i) + 40, 0.8 + p.getZ(i) * 0.7); b.setAttribute('aSk', new THREE.Float32BufferAttribute(a, 2)); b.setAttribute('aZone', new THREE.Float32BufferAttribute(new Array(p.count).fill(0), 1)); b.setAttribute('aSide', new THREE.Float32BufferAttribute(new Array(p.count * 3).fill(0), 3)); return b; });
  // The crest: hundreds of quetzal plumes swept back from the brow, cheeks and nape.
  const C = new Plumes(), side = V(0, 0, 1); for (let row = 0; row < 9; row++) { const n = 15 + row * 3; for (let i = 0; i < n; i++) { const a = ((i + r() * 0.7) / n - 0.5) * (3.0 + row * 0.24), x = 0.4 - row * 0.62 + (r() - 0.5) * 0.4, nn = V(0, Math.cos(a), Math.sin(a)), w = 2.55 - row * 0.09, root = V(x, 0.45 + Math.cos(a) * (w * 0.74), Math.sin(a) * w), lift = 0.52 + 0.20 * Math.cos(a) + r() * 0.22 - row * 0.02, d = V(-1, 0, 0).addScaledVector(nn, lift).normalize(), L = (2.1 + row * 0.42 + r() * 1.2) * (0.8 + 0.45 * Math.max(0, Math.cos(a))); C.add(root, d, nn.clone().addScaledVector(d, -0.2), side, L, 0.46 + r() * 0.26, 0.30 + r() * 0.5, row * 3.3 + i * 0.7, 0.55 + r() * 0.65); } }
  for (const s of [-1, 0, 1]) for (let i = 0; i < 4; i++) C.add(V(-1.2 - i * 0.7, 2.3 - i * 0.1, s * 0.6), V(-1, 0.75 - i * 0.12, s * 0.22).normalize(), UP, side, 8.5 + r() * 2.5, 0.75, 0.75, 40 + i * 2 + s, 0.95); // the long tail plumes of the crest
  for (const q of [skull, lower, ...lids]) parts.push(new THREE.Mesh(q, scaleM)); const crest = C.mesh(plumage('head', '')); parts.push(D.mesh(undefined, 0.3), el, er, crest);
  const P = pts[0], sc = R / 2.0, H = new THREE.Matrix4(), S3 = V(sc, sc, sc), step = (o: THREE.Object3D) => { const t = now(); o.matrixWorld.copy(H.makeRotationFromEuler(new THREE.Euler(0.07 * Math.sin(t * 0.7), face + 0.17 * Math.sin(t * 0.53) + 0.05 * Math.sin(t * 1.3), -0.13 + 0.07 * Math.sin(t * 0.81), 'YXZ'))).scale(S3).setPosition(P.x, P.y + 0.35 * Math.sin(t * 0.66), P.z); };
  for (const o of parts) { o.frustumCulled = false; o.matrixAutoUpdate = false; o.matrixWorldAutoUpdate = false; o.updateMatrixWorld = () => {}; o.receiveShadow = false; o.castShadow = false; o.name ||= 'kukulkan head'; step(o); o.onBeforeRender = () => { airU.uT.value = now(); step(o); }; out.add(o); }
  return out;
}

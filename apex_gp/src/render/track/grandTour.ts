import * as THREE from 'three';
import { chainShaderPatch } from './shaderPatch';
import type { CityKit } from './cityKit';
import { archPath, pierced } from './indiaKit';
import { airU, block, fbm, masonry, rockMaterial, still, vn, type LeafLook, type RockLook } from './realKit';

/** The big pieces of the Seven Wonders lap (visual only): feathered serpents, carnival floats, the Colosseum's awning, an aqueduct, Petra's cliffs and the Treasury. */
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
type RGB = number[];

export const LAWN: RockLook = { name: 'lawn', dark: [0.16, 0.15, 0.13], light: [0.42, 0.40, 0.36], low: [0.026, 0.050, 0.024], high: [0.090, 0.135, 0.055] };
export const CAMPAGNA: RockLook = { name: 'campagna', dark: [0.22, 0.17, 0.10], light: [0.62, 0.50, 0.33], low: [0.16, 0.125, 0.038], high: [0.50, 0.36, 0.115] };
export const AUTUMN: RockLook = { name: 'autumn', dark: [0.11, 0.105, 0.10], light: [0.42, 0.40, 0.36], low: [0.10, 0.060, 0.018], high: [0.30, 0.19, 0.055] };
export const SUGARLOAF: RockLook = { name: 'sugarloaf', dark: [0.105, 0.085, 0.080], light: [0.40, 0.34, 0.30], low: [0.012, 0.040, 0.012], high: [0.050, 0.105, 0.026] };
export const PETRA: RockLook = { name: 'petra', dark: [0.27, 0.095, 0.062], light: [0.64, 0.29, 0.18], low: [0.36, 0.20, 0.12], high: [0.62, 0.38, 0.24], strata: [[0.46, 0.12, 0.09], [0.74, 0.40, 0.25], [0.52, 0.20, 0.15]], glow: 0.9 };
/** The rock dressed smooth, for the Treasury: soft layers of rose and cream, lit from below so every ledge and column shows. */
function rose(): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.95, side: THREE.DoubleSide });
  chainShaderPatch(m, 'rose-rock', (sh) => { sh.uniforms.uNoise = airU.uNoise;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\n varying vec3 vWp, vWn;').replace('#include <begin_vertex>', '#include <begin_vertex>\n vWp = position; vWn = normal;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\n varying vec3 vWp, vWn; uniform sampler2D uNoise;').replace('#include <color_fragment>', `#include <color_fragment>
      { float n = texture2D(uNoise, vec2(vWp.x + vWp.z, vWp.y * 2.0) / 61.0).r, e = texture2D(uNoise, vec2(vWp.x + vWp.z, vWp.y) / 5.0).g, y = vWp.y * 0.42 + n * 2.2; vec3 c = mix(vec3(0.62, 0.27, 0.17), vec3(0.82, 0.50, 0.33), 0.5 + 0.5 * sin(y)); c = mix(c, vec3(0.70, 0.30, 0.25), 0.4 * (0.5 + 0.5 * sin(y * 3.1 + 1.0))); diffuseColor.rgb = c * (0.86 + 0.28 * e); }`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      { vec3 wn = normalize(vWn); float up = exp(-max(vWp.y - 1.0, 0.0) / 34.0), under = 0.34 + 0.75 * max(0.0, -wn.y) + 0.5 * max(0.0, dot(wn, normalize(vec3(-0.75, 0.0, -0.66)))) - 0.22 * max(0.0, wn.y); totalEmissiveRadiance += diffuseColor.rgb * vec3(1.0, 0.60, 0.28) * 1.15 * up * under; }`); });
  return m;
}
export const RIO_LEAF: LeafLook = { tint: [0.80, 1.02, 0.66], height: 0.85, bark: 0xb0a48e };
export const DAWN_LEAF: LeafLook = { tint: [0.70, 0.82, 0.78], height: 0.8, bark: 0x9a948c };
export const ROME_LEAF: LeafLook = { tint: [0.74, 0.80, 0.50], height: 1, bark: 0xb08a6c };
export const MAPLE_LEAF: LeafLook = { tint: [1, 1, 1], height: 0.72, bark: 0x8a8078, tints: [[2.9, 0.42, 0.20], [3.3, 0.85, 0.22], [3.3, 1.55, 0.30], [2.3, 0.30, 0.26], [3.0, 1.20, 0.22]] };

/** Collects coloured parts into one smooth or faceted mesh. */
export class Sculpt {
  private pos: number[] = []; private nor: number[] = []; private col: number[] = [];
  add(g: THREE.BufferGeometry, c: RGB | ((p: THREE.Vector3, n: THREE.Vector3) => RGB), m?: THREE.Matrix4): this {
    const t = g.index ? g.toNonIndexed() : g; if (m) t.applyMatrix4(m); const p = t.getAttribute('position'), n = t.getAttribute('normal'), a = V(0, 0, 0), b = V(0, 0, 0);
    for (let i = 0; i < p.count; i++) { a.fromBufferAttribute(p, i); b.fromBufferAttribute(n, i); this.pos.push(a.x, a.y, a.z); this.nor.push(b.x, b.y, b.z); this.col.push(...(typeof c === 'function' ? c(a, b) : c)); }
    return this;
  }
  mesh(f?: THREE.Matrix4, rough = 0.85, glow = 0): THREE.Mesh {
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3)); if (f) g.applyMatrix4(f);
    const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: rough, side: THREE.DoubleSide }); if (glow) { chainShaderPatch(m, `sculpt-glow-${glow}`, (sh) => { sh.fragmentShader = sh.fragmentShader.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\n totalEmissiveRadiance += diffuseColor.rgb * ${glow.toFixed(2)};`); }); }
    const o = new THREE.Mesh(g, m); o.castShadow = o.receiveShadow = true; return still(o);
  }
}
export const ball = (a: number, b: number, c: number, x: number, y: number, z: number, n = 20) => new THREE.SphereGeometry(1, n, Math.ceil(n * 0.7)).scale(a, b, c).translate(x, y, z);
/** A flat plume: root at the origin, tip at +y, curling towards +z. */
export const plume = (len: number, w: number, curl: number) => { const g = new THREE.PlaneGeometry(1, 1, 2, 8).translate(0, 0.5, 0), p = g.getAttribute('position'); for (let i = 0; i < p.count; i++) { const y = p.getY(i), x = p.getX(i) * w * Math.sin(Math.PI * Math.min(0.97, 0.12 + y * 0.86)) ** 0.7; p.setXYZ(i, x, y * len * (1 - 0.12 * y * curl), y * y * len * 0.35 * curl - Math.abs(x) * 0.25); } g.computeVertexNormals(); return g; };

/** A feathered serpent beside the road from s0 (its head, facing the oncoming cars) to s1: the body rises and dives like a sea serpent, plated in jade feathers. */
export function serpent(k: CityKit, s0: number, s1: number, side: 1 | -1, lat: number): THREE.Group {
  const out = new THREE.Group(), pts: THREE.Vector3[] = [], n = 90; for (let i = 0; i <= n; i++) { const t = i / n, s = s0 + (s1 - s0) * t, w = Math.sin(t * Math.PI * 9), p = k.track.poseAt(s, side * (lat + 2.2 * Math.sin(t * 14))); pts.push(V(p.x, 1.2 + (i < 4 ? 3 * (1 - i / 4) : 0) + 5.4 * Math.max(-0.45, w) * (1 - 0.55 * t), -p.y)); }
  const curve = new THREE.CatmullRomCurve3(pts), R = 2.5, g = new THREE.TubeGeometry(curve, 420, R, 20, false), m = new THREE.MeshStandardMaterial({ roughness: 0.62, metalness: 0.05 }), len = curve.getLength();
  { const p = g.getAttribute('position'), nn = g.getAttribute('normal'); for (let i = 0; i < p.count; i++) { const u = Math.floor(i / 21) / 420, q = (1 - u) ** 0.5 - 1; p.setXYZ(i, p.getX(i) + nn.getX(i) * R * q * 0.75, p.getY(i) + nn.getY(i) * R * q * 0.75, p.getZ(i) + nn.getZ(i) * R * q * 0.75); } }
  chainShaderPatch(m, `serpent-${Math.round(len)}`, (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\n varying vec2 vSk; varying float vUp;').replace('#include <begin_vertex>', '#include <begin_vertex>\n vSk = uv; vUp = normal.y;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\n varying vec2 vSk; varying float vUp;').replace('#include <color_fragment>', `#include <color_fragment>
      { float row = vSk.x * ${(len / 1.25).toFixed(1)}; vec2 q = vec2(vSk.y * 13.0 + 0.5 * mod(floor(row), 2.0), fract(row)); vec2 id = vec2(floor(q.x), floor(row)); float h = fract(sin(dot(id, vec2(12.99, 78.2))) * 43758.5), x = fract(q.x) - 0.5, e = length(vec2(x * 1.1, (1.0 - q.y) * 0.62)), rib = smoothstep(0.05, 0.0, abs(x));
        vec3 c = mix(vec3(0.02, 0.30, 0.24), vec3(0.05, 0.55, 0.42), h); c = mix(c, vec3(0.02, 0.42, 0.60), step(0.82, h)); c = mix(c, vec3(0.80, 0.52, 0.12), smoothstep(0.40, 0.46, e) * smoothstep(0.62, 0.52, e)); c *= 0.35 + 0.8 * smoothstep(0.66, 0.5, e); c += rib * 0.06; c = mix(c, vec3(0.62, 0.07, 0.045) * (0.5 + 0.6 * smoothstep(0.1, 0.3, q.y)), smoothstep(-0.35, -0.55, vUp)); diffuseColor.rgb = c; }`); });
  const body = still(new THREE.Mesh(g, m)); body.castShadow = body.receiveShadow = true; body.name = 'serpent'; out.add(body);
  // The head: carved in planes like the old stone heads, mouth wide open, in a great ruff of feathers.
  const S = new Sculpt(), jade = [0.03, 0.40, 0.31], deep = [0.015, 0.20, 0.17], red = [0.62, 0.05, 0.035], gold = [0.86, 0.55, 0.12], bone = [0.92, 0.86, 0.70], blk = [0.01, 0.01, 0.01];
  S.add(block(5.2, 4.2, 5.6, 0.5), jade, new THREE.Matrix4().makeTranslation(0.6, 1.2, 0)).add(block(6.6, 1.9, 4.4, 0.45), jade, new THREE.Matrix4().makeRotationZ(0.16).setPosition(5.2, 2.0, 0)).add(block(1.7, 1.6, 4.0, 0.4), deep, new THREE.Matrix4().makeRotationZ(0.3).setPosition(8.2, 3.5, 0)).add(block(6.4, 1.1, 3.9, 0.3), jade, new THREE.Matrix4().makeRotationZ(-0.24).setPosition(4.6, -1.7, 0)).add(block(5.8, 0.3, 3.3), red, new THREE.Matrix4().makeRotationZ(-0.24).setPosition(4.8, -1.05, 0)).add(block(5.8, 0.3, 3.7), red, new THREE.Matrix4().makeRotationZ(0.16).setPosition(5.0, 0.98, 0));
  S.add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([V(3, -0.7, 0), V(7, -0.9, 0), V(9.6, -1.9, 0)]), 12, 0.42, 6), red); for (const z of [-0.5, 0.5]) S.add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([V(9.4, -1.8, 0), V(10.6, -2.0, z), V(11.4, -1.4, z * 2.4)]), 8, 0.24, 5), red);
  for (const s of [-1, 1]) { S.add(ball(0.95, 0.95, 0.5, 2.2, 3.1, s * 2.7), bone).add(ball(0.45, 0.5, 0.35, 2.6, 3.1, s * 3.0), blk).add(block(2.9, 0.6, 1.2, 0.15), gold, new THREE.Matrix4().makeRotationZ(0.2).setPosition(2.2, 4.3, s * 2.4)).add(new THREE.TorusGeometry(1.15, 0.22, 6, 20).translate(2.2, 3.1, s * 2.72), gold);
    for (let i = 0; i < 6; i++) { S.add(new THREE.ConeGeometry(0.34, i === 5 ? 2.8 : 1.3, 6).rotateX(Math.PI).translate(3.0 + i * 0.95, (i === 5 ? -0.1 : 0.5) + i * 0.16, s * 1.75), bone); if (i < 5) S.add(new THREE.ConeGeometry(0.3, i === 4 ? 1.9 : 1.0, 6).translate(3.2 + i * 0.95, -0.55 - i * 0.24, s * 1.6), bone); }
    S.add(new THREE.TorusGeometry(0.7, 0.3, 6, 14, 4.6).translate(8.0, 4.7, s * 1.3), gold); }
  for (let ring = 0; ring < 3; ring++) for (let i = 0; i < 19; i++) { const a = (i / 18 - 0.5) * 4.3, c = ring === 0 ? gold : ring === 1 ? red : i % 2 ? jade : [0.02, 0.36, 0.58]; S.add(plume(2.9 + ring * 1.5, 1.15 + ring * 0.2, -0.9), (p) => c.map((v) => v * (0.65 + 0.4 * Math.min(1, p.length() / 7))), new THREE.Matrix4().makeTranslation(-0.6 - ring * 0.7, 1.4, 0).multiply(new THREE.Matrix4().makeRotationX(a)).multiply(new THREE.Matrix4().makeRotationY(Math.PI / 2)).multiply(new THREE.Matrix4().makeTranslation(0, 1.9, 0))); }
  const p = k.track.poseAt(s0, side * lat), f = new THREE.Matrix4().makeRotationY(p.heading + Math.PI + side * 0.12).setPosition(p.x, 5.4, -p.y); const head = S.mesh(f, 0.7, 0.05); head.name = 'serpent head'; out.add(head);
  const plinth = masonry(97, [232, 220, 190], 12); k.put(plinth, block(11, 2.6, 7, 0.4), k.at(p.x, -p.y, p.heading), -1, 1.2, 0);
  return out;
}

/** Bowls of fire on stone stands; returns the flames. */
export function braziers(k: CityKit, at: [number, 1 | -1, number, number][], stone: THREE.Material): THREE.Mesh {
  const g = new THREE.InstancedBufferGeometry(), q = new THREE.PlaneGeometry(1, 1).translate(0, 0.5, 0), p: number[] = []; g.index = q.index; g.setAttribute('position', q.getAttribute('position')); g.setAttribute('uv', q.getAttribute('uv'));
  for (const [s, side, lat, h] of at) { const f = k.frame(s, side, lat), w = V(0, h, 0).applyMatrix4(f); k.put(stone, block(1.5, h - 0.7, 1.5, 0.2), f, 0, (h - 0.7) / 2, 0); k.put(stone, new THREE.CylinderGeometry(1.35, 0.7, 0.8, 12), f, 0, h - 0.4, 0); p.push(w.x, w.y - 0.15, w.z, 2.2 + h * 0.25); k.light(f, 0, h + 0.8, 0); }
  g.setAttribute('aP', new THREE.InstancedBufferAttribute(new Float32Array(p), 4)); g.instanceCount = at.length;
  const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: airU,
    vertexShader: 'attribute vec4 aP; varying vec2 vU; varying float vI; void main() { vU = uv; vI = aP.x * 0.37 + aP.z; vec4 v = viewMatrix * vec4(aP.xyz, 1.0); vec3 up = mat3(viewMatrix) * vec3(0.0, 1.0, 0.0); v.xyz += vec3(1.0, 0.0, 0.0) * position.x * aP.w * 0.8 + up * position.y * aP.w * 1.25; gl_Position = projectionMatrix * v; }',
    fragmentShader: `varying vec2 vU; varying float vI; uniform sampler2D uNoise; uniform float uT; void main() { float n = texture2D(uNoise, vec2(vU.x * 0.35 + vI, vU.y * 0.3 - uT * 0.55)).r * 0.65 + texture2D(uNoise, vec2(vU.x * 0.8 - vI, vU.y * 0.7 - uT * 0.9)).g * 0.35; float w = abs(vU.x - 0.5 + (n - 0.5) * 0.35 * vU.y) * 2.0, b = smoothstep(0.75 * (1.0 - vU.y) + 0.06, 0.0, w) * smoothstep(0.0, 0.07, vU.y) * smoothstep(0.15 + vU.y * 0.55, 0.45 + vU.y * 0.5, n + 0.25); gl_FragColor = vec4(mix(vec3(1.6, 0.35, 0.05), vec3(2.2, 1.6, 0.6), b * (1.0 - vU.y)) * b, 1.0); }` });
  const o = new THREE.Mesh(g, m); o.frustumCulled = false; o.name = 'flames'; o.onBeforeRender = () => { airU.uT.value = performance.now() / 1000; }; return o;
}

/** The Colosseum's awning (velarium): sails strung from the top of the wall to a ring of rope over the arena, sun glowing through them. */
export function velarium(C: { x: number; y: number; a: number; b: number }, y0: number): THREE.Mesh {
  const pos: number[] = [], uv: number[] = [], col: number[] = [], idx: number[] = [], n = 80;
  for (let i = 0; i < n; i++) { if (i % 20 === 7) continue; const t0 = (i + 0.04) / n * 6.28318, t1 = (i + 0.96) / n * 6.28318, c = i % 4 === 1 ? [0.62, 0.05, 0.04] : i % 4 === 3 ? [0.86, 0.52, 0.12] : [0.93, 0.86, 0.70];
    for (let j = 0; j <= 10; j++) { const u = j / 10, r = 1.0 - 0.60 * u, y = y0 - 5 * u - 6.5 * Math.sin(u * Math.PI) * (0.8 + 0.4 * vn(i * 0.7, 3)); for (let e = 0; e <= 4; e++) { const t = t0 + (t1 - t0) * e / 4; pos.push(C.x + Math.cos(t) * C.b * r, y - 1.3 * Math.sin(e / 4 * Math.PI), -(C.y + Math.sin(t) * C.a * r)); uv.push(e / 4, u); col.push(...c); } }
    const b = pos.length / 3 - 55; for (let j = 0; j < 10; j++) for (let e = 0; e < 4; e++) { const a = b + j * 5 + e; idx.push(a, a + 1, a + 5, a + 1, a + 6, a + 5); } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setIndex(idx); g.computeVertexNormals();
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, side: THREE.DoubleSide });
  chainShaderPatch(m, 'velarium', (sh) => { sh.uniforms.uT = airU.uT; sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\n uniform float uT; varying vec2 vSail;').replace('#include <begin_vertex>', '#include <begin_vertex>\n vSail = uv; transformed.y += sin(uT * 1.1 + position.x * 0.07 + position.z * 0.05) * 0.9 * sin(uv.y * 3.1416);');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\n varying vec2 vSail;').replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n { float seam = smoothstep(0.03, 0.0, abs(fract(vSail.y * 5.0) - 0.5) - 0.45) * 0.0 + smoothstep(0.06, 0.0, vSail.x) + smoothstep(0.94, 1.0, vSail.x); totalEmissiveRadiance += diffuseColor.rgb * vec3(1.0, 0.86, 0.62) * 0.62 * (1.0 - 0.55 * min(seam, 1.0)); }'); });
  const o = still(new THREE.Mesh(g, m)); o.castShadow = true; o.name = 'velarium'; return o;
}

/** Scale a pierced wall's texture coordinates (metres) to the masonry's 8 m tile. */
export function wallUv(g: THREE.BufferGeometry): THREE.BufferGeometry { const u = g.getAttribute('uv'); for (let i = 0; i < u.count; i++) u.setXY(i, u.getX(i) / 8, u.getY(i) / 8); return g; }

/** A two-storey aqueduct beside the road, broken off at its ends. */
export function aqueduct(k: CityKit, s0: number, s1: number, side: 1 | -1, lat: number): void {
  const st = masonry(631, [238, 212, 164], 11, 0.04, 0.2), W = 11, n = Math.floor((s1 - s0) / W);
  for (let i = 0; i < n; i++) { const f = k.frame(s0 + (i + 0.5) * W, side, lat), end = Math.min(i, n - 1 - i); k.put(st, wallUv(pierced(W + 0.4, 15, 4, [archPath(0, 7, 12.4, 0.02)])), f, 0, 0, 0); k.put(st, block(W + 0.6, 1, 5), f, 0, 15.2, 0); if (end > 0) { k.put(st, wallUv(pierced(W + 0.4, 11, 3.2, [archPath(0, 6.4, 8.8, 0.4)])), f, 0, 15.6, 0); k.put(st, block(W + 0.6, 0.9, 4.2), f, 0, 26.9, 0); } if (end > 1) k.put(st, block(W + 0.3, 2.2, 3), f, 0, 28.3, 0); }
}

/** Petra's canyon walls: undercut, water-worn and striped, lit from below by the lanterns. */
export function siq(k: CityKit, s0: number, s1: number, side: 1 | -1, height: (s: number) => number): THREE.Mesh {
  const pos: number[] = [], idx: number[] = [], B = k.B, W = 34; let rows = 0;
  for (let s = s0; s <= s1; s += 2.2, rows++) { const H = height(s), c = k.track.poseAt(s, 0); for (let j = 0; j <= W; j++) { const t = j / W; let y: number, lat: number;
    if (t < 0.7) { const u = t / 0.7; y = H * u - 0.6; const swell = 4.5 * (fbm(s / 34 + side * 9, u * 1.6 + 3, 3) - 0.35) + 2.4 * Math.sin(u * 9 + s * 0.045 + side) * (0.3 + 0.7 * vn(s / 21, 7 + side)) + 1.8 * (fbm(s / 7, y / 3.2 + side * 30, 3) - 0.5); lat = B + 1.0 + Math.max(0, 1.2 + swell) + 2.2 * u * u; } else { const u = (t - 0.7) / 0.3; y = H * (1 - 0.12 * u - 0.95 * u ** 4) + 6 * (fbm(s / 17, u * 5 + side * 8) - 0.5) * (1 - u); lat = B + 5 + u * 118; }
    pos.push(c.x - Math.sin(c.heading) * side * lat, y, -(c.y + Math.cos(c.heading) * side * lat)); if (rows && j) { const a = rows * (W + 1) + j, b = a - W - 1; if (side > 0) idx.push(b - 1, a - 1, b, b, a - 1, a); else idx.push(b - 1, b, a - 1, b, a, a - 1); } } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals(); const m = rockMaterial(false, 1, PETRA); m.side = THREE.DoubleSide; const o = still(new THREE.Mesh(g, m)); o.castShadow = o.receiveShadow = true; o.name = 'siq'; return o;
}

/** Al-Khazneh, the Treasury, cut into its own cliff: colonnade, broken pediment, round temple and urn, all in the cliff's striped rock. */
export function khazneh(k: CityKit, f: THREE.Matrix4): void {
  const cliff = rockMaterial(false, 1, PETRA), rock = rose(), dark = k.paint(0x1c0906, 1), warm = k.paint(0xffa24a, 1, 0, 1.1), Z = 1.5, F = f.clone().multiply(new THREE.Matrix4().makeScale(Z, Z, Z)), put = (g: THREE.BufferGeometry, x: number, y: number, z: number, ry = 0) => k.put(rock, g, F, x, y, z, ry);
  // The cliff, rough and leaning, with a smooth bay where the façade is cut.
  { const g = new THREE.PlaneGeometry(112, 62, 90, 44).translate(0, 30, 0), p = g.getAttribute('position'); for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), bay = Math.max(Math.abs(x) - 16.5, y - 42), b = THREE.MathUtils.smoothstep(bay, 0, 3.5); p.setZ(i, -3.6 + b * Math.min(7, 4 + 11 * (fbm(x / 13 + 40, y / 17, 4) - 0.32)) - y * 0.03 * b); p.setY(i, y * (0.86 + 0.3 * fbm(x / 22 + 7, 1, 3))); } g.computeVertexNormals(); cliff.side = THREE.DoubleSide; k.put(cliff, g, F); }
  const col = (x: number, y: number, z: number, h: number, r: number) => { put(new THREE.CylinderGeometry(r * 0.88, r, h, 18), x, y + h / 2, z); put(block(r * 2.7, 0.5, r * 2.7), x, y + 0.2, z); put(new THREE.CylinderGeometry(r * 1.55, r * 0.9, 1.1, 14), x, y + h - 0.5, z); put(block(r * 3.1, 0.35, r * 3.1), x, y + h + 0.15, z); };
  const tri = (w: number, h: number, d = 3) => new THREE.ExtrudeGeometry(new THREE.Shape([new THREE.Vector2(-w / 2, 0), new THREE.Vector2(w / 2, 0), new THREE.Vector2(0, h)]), { depth: d, bevelEnabled: false }).translate(0, 0, -d / 2);
  for (let i = 0; i < 3; i++) put(block(33 - i, 0.5, 7 - i), 0, 0.25 + i * 0.5, 1.4);
  for (let i = 0; i < 6; i++) col([-12.2, -7.6, -3.1, 3.1, 7.6, 12.2][i], 1.6, 2.4, 12.2, 0.92);
  k.put(dark, block(4.2, 8.6, 0.4), F, 0, 5.9, -3.2, 0, false); k.put(warm, block(3.4, 7.6, 0.2), F, 0, 5.4, -3.05, 0, false); put(block(5.8, 0.8, 1), 0, 10.6, -3); for (const x of [-2.5, 2.5]) put(block(0.8, 9, 1), x, 6, -3); for (const x of [-9.8, 9.8]) k.put(dark, block(2.4, 5.6, 0.3), F, x, 5, -3.3, 0, false);
  put(block(29, 1.3, 4.4), 0, 14.9, 1.4); put(block(28, 1.4, 3.8), 0, 16.2, 1.3); put(block(30, 0.55, 5.2), 0, 17.2, 1.5); put(tri(17, 4.4, 4), 0, 17.4, 1.4); for (let i = 0; i < 26; i++) put(block(0.5, 0.45, 0.4), -13.8 + i * 1.1, 16.7, 3.4);
  put(block(30, 3.2, 3), 0, 20.6, -0.6); put(block(30.6, 0.5, 4), 0, 22.4, -0.2);
  for (const e of [-1, 1]) { put(block(8, 10.6, 2.4), e * 11, 28, -1.4); for (const x of [-3, 3]) col(e * 11 + x, 22.6, 1.2, 9.6, 0.68); put(block(8.6, 1.3, 4.2), e * 11, 33.2, 0); put(tri(17, 4.2, 4).scale(0.5, 1, 1), e * (11 + 4.1 * 0) + e * 0, 33.9, 0); put(block(2.4, 5.2, 0.8), e * 11, 27, 0.4); put(ball(0.8, 1.7, 0.6, 0, 0, 0, 12), e * 11, 28.4, 1.0); }
  put(new THREE.CylinderGeometry(3.5, 3.5, 11, 28), 0, 28, -0.4); for (let i = 0; i < 6; i++) { const a = (i / 5 - 0.5) * 2.5; col(Math.sin(a) * 4.5, 22.6, Math.cos(a) * 4.5 - 0.6, 9.6, 0.6); } put(new THREE.CylinderGeometry(5.7, 5.4, 1.3, 32), 0, 33.2, -0.6); put(new THREE.CylinderGeometry(0.7, 6.0, 4.6, 32), 0, 36.2, -0.6); put(new THREE.LatheGeometry([[0.01, 0], [0.7, 0], [0.4, 0.6], [1.3, 1.5], [1.5, 2.2], [0.9, 3], [0.5, 3.3], [0.75, 3.7], [0.01, 3.9]].map(([x, y]) => new THREE.Vector2(x, y)), 18), 0, 38.3, -0.6);
  for (let i = 0; i < 9; i++) { k.put(warm, new THREE.CylinderGeometry(0.2, 0.24, 0.5, 6), F, -14 + i * 3.5, 0.3, 5.4, 0, false); k.light(F, -14 + i * 3.5, 0.7, 5.4); } for (const [x, y, z] of [[-9, 18, 3.2], [9, 18, 3.2], [0, 23, 4.6], [-11, 23, 2.4], [11, 23, 2.4], [0, 5, -1]] as const) k.light(F, x, y, z);
}

/** Poppies: red cups on thin stems, in drifts beside the road. */
export function poppies(at: THREE.Vector3[]): THREE.InstancedMesh {
  const S = new Sculpt(); S.add(new THREE.SphereGeometry(0.1, 8, 4, 0, 6.2832, 1.2, 1.9).scale(1, 0.85, 1).translate(0, 0.6, 0), [0.92, 0.05, 0.02]).add(new THREE.CylinderGeometry(0.012, 0.012, 0.56, 3, 1, true).translate(0, 0.28, 0), [0.12, 0.22, 0.05]).add(new THREE.CircleGeometry(0.06, 5).rotateX(-Math.PI / 2).translate(0, 0.58, 0), [0.02, 0.02, 0.02]);
  const src = S.mesh(), m = new THREE.InstancedMesh(src.geometry, src.material, at.length), up = V(0, 1, 0); at.forEach((p, i) => { const s = 0.7 + (i * 0.618 % 1) * 0.6; m.setMatrixAt(i, new THREE.Matrix4().compose(p, new THREE.Quaternion().setFromAxisAngle(up, i), V(s, s, s))); }); m.computeBoundingSphere(); m.name = 'poppies'; return still(m);
}

/** A string of camels, saddled and bridled, walking nose to tail. */
export function camels(at: { x: number; y: number; z: number; turn: number; size: number }[]): THREE.InstancedMesh {
  const S = new Sculpt(), fur = (p: THREE.Vector3): RGB => { const v = 0.75 + 0.35 * vn(p.x * 6 + 9, p.y * 6 + p.z * 5); return [0.52 * v, 0.33 * v, 0.17 * v]; }, limb = (pts: THREE.Vector3[], r: number, r1 = r) => { const g = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 14, 1, 8), p = g.getAttribute('position'), n = g.getAttribute('normal'); for (let i = 0; i < p.count; i++) { const t = Math.floor(i / 9) / 14, w = r + (r1 - r) * t - 1; p.setXYZ(i, p.getX(i) + n.getX(i) * w, p.getY(i) + n.getY(i) * w, p.getZ(i) + n.getZ(i) * w); } return g; };
  S.add(ball(0.98, 0.52, 0.44, 0, 1.62, 0), fur).add(ball(0.48, 0.52, 0.30, -0.02, 2.14, 0), fur).add(limb([V(0.75, 1.62, 0), V(1.35, 1.42, 0), V(1.62, 1.9, 0), V(1.68, 2.5, 0)], 0.27, 0.14), fur).add(ball(0.32, 0.17, 0.15, 1.88, 2.56, 0), fur).add(ball(0.15, 0.12, 0.12, 2.14, 2.48, 0, 10), fur).add(limb([V(-0.9, 1.7, 0), V(-1.1, 1.4, 0), V(-1.12, 1.0, 0)], 0.05, 0.03), fur);
  for (const e of [-1, 1]) { S.add(ball(0.06, 0.09, 0.03, 1.66, 2.74, e * 0.1, 6), fur); for (const [x, d] of [[-0.62, e * 0.16], [0.6, -e * 0.2]] as const) S.add(limb([V(x, 1.5, e * 0.24), V(x + 0.05 + d * 0.4, 0.85, e * 0.24), V(x + d, 0.06, e * 0.24)], 0.17, 0.07), fur).add(ball(0.13, 0.05, 0.11, x + d + 0.04, 0.05, e * 0.24, 8), fur); }
  S.add(ball(0.62, 0.40, 0.50, -0.02, 1.95, 0), (p) => (Math.floor(p.x * 6 + 60) % 2 ? [0.55, 0.04, 0.05] : Math.floor(p.y * 9) % 2 ? [0.85, 0.55, 0.12] : [0.04, 0.12, 0.32])); for (const e of [-1, 1]) for (let i = 0; i < 5; i++) S.add(new THREE.ConeGeometry(0.05, 0.24, 5).translate(-0.4 + i * 0.2, 1.5, e * 0.5), [0.85, 0.5, 0.1]);
  const src = S.mesh(), m = new THREE.InstancedMesh(src.geometry, src.material, at.length), up = V(0, 1, 0); at.forEach((a, i) => m.setMatrixAt(i, new THREE.Matrix4().compose(V(a.x, a.y, a.z), new THREE.Quaternion().setFromAxisAngle(up, a.turn), V(a.size, a.size, a.size)))); m.computeBoundingSphere(); m.castShadow = true; m.name = 'camels'; return still(m);
}


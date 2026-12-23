import * as THREE from 'three';
import type { CityKit } from './cityKit';
import { airU, block, fallMaterial, fall, fbm, masonry, mist, rockMaterial, still, vn, type RockLook } from './realKit';

/**
 * What makes each wonder's stretch its own country (visual only): places that are only drawn while the camera is in or
 * near them, the rock, leaf and grass colours of each, and the things found nowhere else (llamas, agaves, a cenote).
 */

/** Draw `g` only while the camera's track position is between `from` and `to` (may wrap); with `fade`, it appears out of the haze over that many metres. */
export interface Place { from: number; to: number; fade?: number; faded?: THREE.Material[] }
export function place<T extends THREE.Object3D>(g: T, from: number, to: number, fade = 0): T {
  const p: Place = { from, to };
  if (fade) {
    p.fade = fade; p.faded = [];
    g.traverse((o) => { const m = (o as THREE.Mesh).material as THREE.Material | undefined; if (m && !Array.isArray(m) && (m as THREE.MeshStandardMaterial).isMeshStandardMaterial && !p.faded!.includes(m)) { m.transparent = true; p.faded!.push(m); } });
  }
  g.userData.place = p;
  // A country nobody can see sleeps: nothing in it is worked out until it shows again.
  const update = g.updateMatrixWorld.bind(g); g.updateMatrixWorld = (force?: boolean) => { if (g.visible) update(force); };
  return g;
}
/** Show and hide the places for camera position `s` on a lap of length `L`. */
export function showPlaces(list: readonly THREE.Object3D[], s: number, L: number): void {
  for (const g of list) {
    const p = g.userData.place as Place, along = (((s - p.from) % L) + L) % L, len = (((p.to - p.from) % L) + L) % L, inside = along <= len;
    g.visible = inside;
    if (p.faded && p.fade && inside) { const seen = THREE.MathUtils.smoothstep(along / p.fade, 0, 1); for (const m of p.faded) m.opacity = seen; }
  }
}

/** Peru: silver granite, dark moss, pale mountain grass. Mexico: bleached limestone, dry yellow-green lawn, bright low jungle. */
export const GRANITE: RockLook = { name: 'granite', dark: [0.060, 0.066, 0.072], light: [0.36, 0.375, 0.385], low: [0.018, 0.034, 0.018], high: [0.095, 0.118, 0.052] };
export const LIMESTONE: RockLook = { name: 'limestone', dark: [0.30, 0.27, 0.20], light: [0.86, 0.80, 0.66], low: [0.10, 0.125, 0.030], high: [0.36, 0.34, 0.115] };
export const PERU_LEAF = { tint: [0.62, 0.66, 0.66] as [number, number, number], height: 0.82, bark: 0x7a7f78 };
export const MAYA_LEAF = { tint: [1.36, 1.14, 0.66] as [number, number, number], height: 0.46, bark: 0xd8cfba };

/** A herd of llamas: woolly body, long neck, banana ears. */
export function llamas(at: { x: number; y: number; z: number; turn: number; size: number; coat: number; graze: boolean }[]): THREE.Group {
  const out = new THREE.Group(); out.name = 'llamas';
  const wool = (g: THREE.BufferGeometry, amp: number, dark: number): THREE.BufferGeometry => {
    const p = g.getAttribute('position'), n = g.getAttribute('normal'), c: number[] = [];
    for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), b = vn(x * 13 + y * 4, z * 13 + y * 9) + 0.5 * vn(x * 29 + y * 11, z * 29) - 0.75; p.setXYZ(i, x + n.getX(i) * b * amp, y + n.getY(i) * b * amp, z + n.getZ(i) * b * amp); const v = dark * (0.82 + 0.3 * b) * (0.62 + 0.4 * Math.min(1, Math.max(0, y / 1.3))); c.push(v, v * 0.98, v * 0.94); }
    g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3)); g.computeVertexNormals(); return g;
  };
  const limb = (a: THREE.Vector3, b: THREE.Vector3, r0: number, r1: number, seg = 8): THREE.BufferGeometry => { const d = b.clone().sub(a), l = d.length(); return new THREE.CylinderGeometry(r1, r0, l, seg, 5).translate(0, l / 2, 0).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize())).translate(a.x, a.y, a.z); };
  const P = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
  const animal = (graze: boolean): THREE.BufferGeometry => {
    const h = graze ? P(1.12, 0.22, 0.1) : P(0.86, 1.78, 0), parts = [
      wool(new THREE.SphereGeometry(1, 20, 14).scale(0.66, 0.36, 0.32).translate(0, 1.02, 0), 0.07, 1), wool(new THREE.SphereGeometry(1, 14, 10).scale(0.3, 0.34, 0.29).translate(-0.44, 1.06, 0), 0.07, 1),
      wool(limb(P(0.46, 1.08, 0), h.clone().add(P(-0.08, graze ? 0.06 : -0.04, 0)), 0.2, 0.105, 12), 0.05, 1), wool(limb(P(-0.66, 1.14, 0), P(-0.82, 0.92, 0), 0.1, 0.04), 0.04, 1),
      wool(new THREE.SphereGeometry(1, 12, 9).scale(0.17, 0.12, 0.11).translate(h.x + 0.05, h.y + 0.03, h.z), 0.015, 0.95), wool(new THREE.SphereGeometry(1, 9, 7).scale(0.1, 0.075, 0.07).translate(h.x + 0.2, h.y - (graze ? 0.05 : 0.0), h.z), 0, 0.5)];
    for (const s of [-1, 1]) { parts.push(wool(limb(P(h.x - 0.05, h.y + 0.1, h.z + s * 0.07), P(h.x - 0.03, h.y + 0.31, h.z + s * 0.11), 0.035, 0.012, 6), 0, 0.85)); for (const x of [-0.42, 0.4]) parts.push(wool(limb(P(x, 0.92, s * 0.17), P(x + (x > 0 ? 0.02 : -0.03), 0, s * 0.16), 0.115, 0.05), 0.02, 0.86)); }
    const pos: number[] = [], nor: number[] = [], col: number[] = [];
    for (const g of parts) { const t = g.toNonIndexed(); pos.push(...t.getAttribute('position').array); nor.push(...t.getAttribute('normal').array); col.push(...t.getAttribute('color').array); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); return g;
  };
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 }), up = P(0, 1, 0);
  for (const graze of [true, false]) { const l = at.filter((a) => a.graze === graze); if (!l.length) continue; const m = new THREE.InstancedMesh(animal(graze), mat, l.length); l.forEach((a, i) => { m.setMatrixAt(i, new THREE.Matrix4().compose(P(a.x, a.y, a.z), new THREE.Quaternion().setFromAxisAngle(up, a.turn), P(a.size, a.size, a.size))); m.setColorAt(i, new THREE.Color(a.coat)); }); m.computeBoundingSphere(); m.castShadow = true; m.receiveShadow = true; out.add(m); }
  return still(out);
}

/** Agaves: rosettes of stiff blue-green blades, a few with a tall flower stalk. */
export function agaves(at: THREE.Vector4[]): THREE.InstancedMesh {
  const pos: number[] = [], col: number[] = [], idx: number[] = [];
  for (let i = 0; i < 26; i++) { const a = i * 2.39996, lift = 0.25 + (i / 26) * 1.15, len = 1.0 - 0.25 * (i / 26), c = Math.cos(a), s = Math.sin(a), b = pos.length / 3;
    for (let j = 0; j <= 4; j++) { const t = j / 4, R = t * len * Math.cos(lift), y = t * len * Math.sin(lift) + 0.05 - t * t * 0.08, w = 0.095 * (1 - t) ** 0.7 * (0.75 + t); for (const q of [-1, 0, 1]) { pos.push(c * R - s * w * q, y - (q ? 0 : 0.035), s * R + c * w * q); const v = q ? 1.1 : 0.72; col.push(0.20 * v, 0.30 * v, 0.22 * v); } }
    for (let j = 0; j < 4; j++) for (const q of [0, 1]) { const o = b + j * 3 + q; idx.push(o, o + 3, o + 1, o + 1, o + 3, o + 4); } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setIndex(idx); g.computeVertexNormals();
  const m = new THREE.InstancedMesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7, side: THREE.DoubleSide }), at.length), up = new THREE.Vector3(0, 1, 0);
  at.forEach((p, i) => m.setMatrixAt(i, new THREE.Matrix4().compose(new THREE.Vector3(p.x, p.y, p.z), new THREE.Quaternion().setFromAxisAngle(up, i * 1.7), new THREE.Vector3(p.w, p.w * (0.85 + (i % 4) * 0.1), p.w)))); m.computeBoundingSphere(); m.castShadow = true; m.name = 'agaves'; return m;
}

/** A cenote beside the road: a wide turquoise pool with a low lip towards the road and a white cliff hung with green behind. `back` is the direction away from the road. */
export function cenote(k: CityKit, x: number, z: number, r: number, back: number, tops: THREE.Vector4[]): THREE.Group {
  const g = new THREE.Group(), N = 96, line = [[-5, -0.5], [-2.2, -0.25], [-0.8, 0.35], [0, 0.8], [1.2, 1], [3.6, 0.98], [7, 0.8], [12, 0.35], [17, -0.05]] as const, pos: number[] = [], idx: number[] = [];
  const rise = (a: number) => 0.34 + 11 * Math.max(0, Math.cos(a - back) + 0.25) ** 1.5 * (0.75 + 0.5 * vn(a * 4 + 9, 4));
  for (let i = 0; i <= N; i++) { const a = ((i % N) / N) * Math.PI * 2, h = rise(a), wide = 0.35 + Math.min(1, h / 6) * 0.65; for (const [o, y] of line) { const R = r + (o > 0 ? o * wide : o), px = x + Math.cos(a) * R, pz = z + Math.sin(a) * R, b = (fbm(px / 5 + y * h * 0.3, pz / 5 - y * h * 0.3, 4) - 0.5) * Math.min(4.5, h * 0.7); pos.push(px + Math.cos(a) * b, y * h + (o > 0 ? b * 0.25 : 0), pz + Math.sin(a) * b); if (h > 3 && o > 1 && o < 13 && i % 2) tops.push(new THREE.Vector4(px, y * h + 0.6, pz, 1.8 + (i % 5) * 0.4)); if (h > 5 && o === 0 && i % 3 === 0) tops.push(new THREE.Vector4(px, h * 0.72, pz, 1.1)); } }
  const W = line.length; for (let i = 0; i < N; i++) for (let j = 0; j + 1 < W; j++) { const a = i * W + j; idx.push(a, a + 1, a + W, a + 1, a + W + 1, a + W); }
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setIndex(idx); geo.computeVertexNormals();
  const rock = rockMaterial(false, 1, LIMESTONE); rock.side = THREE.DoubleSide; rock.color.setScalar(1.3); const lip = new THREE.Mesh(geo, rock); lip.castShadow = lip.receiveShadow = true; g.add(lip);
  // The water: pale over the shelf, deep blue in the middle, with moving light on it.
  const water = new THREE.ShaderMaterial({ uniforms: airU, vertexShader: 'varying vec3 vP; varying vec2 vQ; void main() { vP = (modelMatrix * vec4(position, 1.0)).xyz; vQ = uv * 2.0 - 1.0; gl_Position = projectionMatrix * viewMatrix * vec4(vP, 1.0); }',
    fragmentShader: `varying vec3 vP; varying vec2 vQ; uniform sampler2D uNoise; uniform float uT;
      void main() { float r = length(vQ), n = texture2D(uNoise, vP.xz / 90.0).r, d = smoothstep(0.98, 0.25, r + (n - 0.5) * 0.35); vec2 q = vP.xz / 11.0;
        float w1 = texture2D(uNoise, q + uT * vec2(0.013, 0.009)).g, w2 = texture2D(uNoise, q * 1.7 - uT * vec2(0.011, 0.015)).b, caus = pow(1.0 - abs(w1 - w2) * 2.2, 6.0);
        vec3 c = mix(vec3(0.10, 0.74, 0.66), vec3(0.0, 0.30, 0.42), d); c += vec3(0.25, 0.45, 0.38) * caus * (0.35 - 0.2 * d);
        vec3 v = normalize(cameraPosition - vP); float f = pow(1.0 - max(v.y, 0.0), 6.0) * 0.16; c = mix(c, vec3(0.62, 0.82, 0.94), f * (0.6 + 0.8 * w1)); gl_FragColor = vec4(c, 1.0); 
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }` });
  const pool = new THREE.Mesh(new THREE.CircleGeometry(r + 1, 64).rotateX(-Math.PI / 2), water); pool.position.set(x, 0.14, z); pool.onBeforeRender = () => { airU.uT.value = performance.now() / 1000; }; pool.name = 'cenote water'; g.add(pool);
  const ux = Math.cos(back), uz = Math.sin(back), h = rise(back), path: THREE.Vector3[] = []; for (let i = 0; i <= 18; i++) { const t = i / 18, R = r + 0.4 - 3.2 * Math.sqrt(t); path.push(new THREE.Vector3(x + ux * R, h * 0.8 * (1 - t) + 0.2, z + uz * R)); }
  const f = new THREE.Mesh(fall(path, new THREE.Vector3(-uz, 0, ux), 3.2, 2.2), fallMaterial()); f.name = 'waterfall'; f.renderOrder = 2; f.onBeforeRender = pool.onBeforeRender; g.add(f, mist([[x + ux * r * 0.8, 1.6, z + uz * r * 0.8, 11, 4, 0.3]]));
  void k; return g;
}

/** Low white steles along the road in Mexico, in place of the grey Inca markers in Peru. */
export function steles(k: CityKit, s0: number, s1: number, every: number): void {
  const lime = masonry(211, [238, 226, 196], 9);
  for (let s = s0; s < s1; s += every) for (const side of [1, -1] as const) { const f = k.frame(s, side, k.B + 1.4); k.put(lime, block(0.8, 2.3, 0.55, 0.06), f, 0, 1.1, 0, 0, false); k.put(lime, block(1.2, 0.35, 0.9), f, 0, 0.15, 0, 0, false); k.put(lime, block(1.05, 0.28, 0.75), f, 0, 2.35, 0, 0, false); }
}

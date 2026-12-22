import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { chainShaderPatch } from './shaderPatch';
import { reflect, wetHooks, wetU } from './wet';

/** Things of the Sahyadri coast, rim and plateau that have their own materials (visual only). */
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z), ss = THREE.MathUtils.smoothstep;
type Rng = { next(): number };
const canvas = (w: number, h: number, draw: (c: CanvasRenderingContext2D) => void): THREE.CanvasTexture => { const cv = document.createElement('canvas'); cv.width = w; cv.height = h; const c = cv.getContext('2d'); if (c) draw(c); const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4; return t; };

/** Grass and flower cards: light both faces alike, and take the black out of the cut edges. */
export function leafCard(sh: { fragmentShader: string }): void {
  sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\n normal = normalize(vNormal);')
    .replace('#include <map_fragment>', '#include <map_fragment>\n diffuseColor.rgb /= clamp(diffuseColor.a, 0.35, 1.0);').replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n totalEmissiveRadiance /= clamp(diffuseColor.a, 0.35, 1.0);');
}
/** Wet basalt boulders. `at`: x, y, z, size. */
export function boulders(at: number[][], r: Rng): THREE.InstancedMesh {
  const g = new THREE.IcosahedronGeometry(1, 1), p = g.getAttribute('position'), v = V(0, 0, 0);
  for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); const l = 0.8 + 0.16 * Math.sin(v.x * 3.1 + v.y * 2.3) + 0.12 * Math.sin(v.z * 4.3 - v.x * 2.7) + 0.06 * Math.sin(v.y * 7.7 + v.z * 5.1); v.multiplyScalar(l); v.y = Math.max(-0.5, Math.min(0.62, v.y)); p.setXYZ(i, v.x, v.y, v.z); }
  g.computeVertexNormals();
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.55 });
  chainShaderPatch(m, 'boulder', (sh) => { sh.uniforms.uNoise = wetU.uNoise; sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\n varying vec3 vRw;').replace('#include <begin_vertex>', '#include <begin_vertex>\n vRw = (modelMatrix * instanceMatrix * vec4(position, 1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\n varying vec3 vRw; uniform sampler2D uNoise;').replace('#include <map_fragment>', 'vec4 q1 = texture2D(uNoise, (vRw.xz + vRw.y * 0.7) / 3.1), q2 = texture2D(uNoise, (vRw.zy + vRw.x * 0.4) / 0.9); diffuseColor.rgb = mix(vec3(0.018, 0.019, 0.021), vec3(0.115, 0.102, 0.088), q1.r * 0.6 + q2.g * 0.5 - 0.12) * mix(0.45, 1.0, smoothstep(0.3, 1.5, vRw.y)); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.05, 0.075, 0.02), smoothstep(0.58, 0.72, q1.b) * smoothstep(1.0, 2.0, vRw.y) * 0.7);'); });
  const o = new THREE.InstancedMesh(g, m, at.length), q = new THREE.Quaternion(), M = new THREE.Matrix4();
  at.forEach(([x, y, z, k], i) => { q.setFromEuler(new THREE.Euler((r.next() - 0.5) * 0.7, r.next() * 6.3, (r.next() - 0.5) * 0.7)); o.setMatrixAt(i, M.compose(V(x, y, z), q, V(k * (0.8 + r.next() * 0.5), k * (0.7 + r.next() * 0.5), k * (0.8 + r.next() * 0.5)))); });
  o.name = 'boulders'; o.castShadow = false; o.receiveShadow = true; o.computeBoundingSphere(); return reflect(o);
}

/** Water thrown up where swell meets rock. `at`: x, y, z, height; every one breaks in its own time. */
export function breakers(at: number[][]): THREE.Mesh {
  const N = 7, g = new THREE.InstancedBufferGeometry(), q = new THREE.PlaneGeometry(1, 1), P: number[] = [], S: number[] = [];
  at.forEach((a, i) => { for (let j = 0; j < N; j++) { P.push(a[0], a[1], a[2], a[3]); S.push(((i * 0.618) % 1), j / N, ((i * 7 + j * 3) * 0.377) % 1); } });
  g.index = q.index; g.setAttribute('position', q.getAttribute('position')); g.setAttribute('uv', q.getAttribute('uv')); g.setAttribute('aP', new THREE.InstancedBufferAttribute(new Float32Array(P), 4)); g.setAttribute('aS', new THREE.InstancedBufferAttribute(new Float32Array(S), 3)); g.instanceCount = P.length / 4;
  const m = new THREE.ShaderMaterial({ uniforms: wetU, transparent: true, depthWrite: false,
    vertexShader: `attribute vec4 aP; attribute vec3 aS; uniform float uT; varying vec2 vU; varying float vA, vS;
      void main() { float c = fract(uT * 0.17 + aS.x), t = clamp((c - aS.y * 0.05) / 0.30, 0.0, 1.0), up = 4.0 * t * (1.0 - t * 0.92); vec3 p = aP.xyz + vec3((aS.y - 0.5) * 5.0 * (0.6 + t) + t * 2.6, up * aP.w * (0.35 + 0.65 * aS.z), (aS.z - 0.5) * 3.5 + t * 1.2);
        vec4 v = viewMatrix * vec4(p, 1.0); float sz = aP.w * (0.55 + 0.9 * t), a = (aS.z - 0.5) * 1.4; v.xy += mat2(cos(a), -sin(a), sin(a), cos(a)) * (position.xy * vec2(0.8, 1.35) * sz);
        vU = uv; vS = aS.x * 9.0 + aS.z * 5.0 + t * 0.12; vA = smoothstep(0.0, 0.08, t) * pow(1.0 - t, 0.9) * smoothstep(3.0, 14.0, -v.z) * exp(v.z * 0.0022); gl_Position = vA < 0.004 ? vec4(2.0, 2.0, 2.0, 1.0) : projectionMatrix * v; }`,
    fragmentShader: `varying vec2 vU; varying float vA, vS; uniform sampler2D uNoise; uniform vec3 uHaze, uSunC;
      void main() { vec2 p = vU * 2.0 - 1.0; p += (texture2D(uNoise, vU * 0.24 + vS).rg - 0.5) * 1.3; float r = dot(p, p), n = texture2D(uNoise, vU * vec2(0.55, 0.32) + vS).r, f = texture2D(uNoise, vU * vec2(2.6, 1.3) - vS).g, e = smoothstep(1.0, 0.6, max(abs(vU.x * 2.0 - 1.0), abs(vU.y * 2.0 - 1.0)));
        float a = smoothstep(1.0, 0.1, r) * e * smoothstep(0.30, 0.66, n * 0.6 + f * 0.4) * vA * 0.85; if (a < 0.004) discard; gl_FragColor = vec4(mix(uHaze, vec3(0.92, 0.97, 1.0), 0.75) * (0.62 + 0.2 * uSunC), a); }` });
  const o = new THREE.Mesh(g, m); o.name = 'breakers'; o.frustumCulled = false; o.renderOrder = 5; return o;
}

/** Sea of cloud, brim-full to the fort wall. `aD` is metres out from its edge. */
export function cloudSea(g: THREE.BufferGeometry): THREE.Mesh {
  const m = new THREE.ShaderMaterial({ uniforms: wetU, transparent: true, depthWrite: false,
    vertexShader: `attribute float aD; varying float vD; varying vec3 vWp; uniform sampler2D uNoise; uniform float uT;
      float hgt(vec2 p, float d) { vec2 q = p + uT * vec2(1.1, 0.5); float a = texture2D(uNoise, q / 620.0).r, b = texture2D(uNoise, q / 210.0).g, c = texture2D(uNoise, q / 74.0).b; return 0.3 + smoothstep(0.0, 14.0, d) * 0.9 + smoothstep(30.0, 460.0, d) * (a * 24.0) * 0.8 + smoothstep(4.0, 110.0, d) * (max(b - 0.38, 0.0) * 26.0 + max(c - 0.4, 0.0) * 11.0); }
      void main() { vD = aD; vWp = position; vWp.y = hgt(position.xz, aD); gl_Position = projectionMatrix * viewMatrix * vec4(vWp, 1.0); }`,
    fragmentShader: `varying float vD; varying vec3 vWp; uniform sampler2D uNoise; uniform float uT; uniform vec3 uSun, uSunC, uHaze; uniform vec2 uFogR;
      float h(vec2 p) { vec2 q = p + uT * vec2(1.1, 0.5); return texture2D(uNoise, q / 210.0).g * 13.0 + texture2D(uNoise, q / 74.0).b * 7.0 + texture2D(uNoise, q / 27.0).r * 3.0 + texture2D(uNoise, q / 9.0 + uT * 0.01).a * 0.8; }
      void main() { float edge = vD + (texture2D(uNoise, vWp.xz / 19.0 + uT * 0.012).r - 0.5) * 9.0; if (edge < 0.0) discard;
        float dist = length(cameraPosition - vWp), e = 1.4 + dist * 0.01, a = h(vWp.xz), b = h(vWp.xz + vec2(e, 0.0)), c = h(vWp.xz + vec2(0.0, e)); vec3 N = normalize(vec3(a - b, e * 0.75, a - c));
        float l = dot(N, uSun) * 0.5 + 0.5, hollow = smoothstep(6.0, 17.0, a); vec3 col = mix(vec3(0.05, 0.085, 0.08), vec3(0.36, 0.41, 0.44), clamp(hollow * 0.75 + N.y * 0.25, 0.0, 1.0)); col = col * 0.55 + uSunC * pow(l, 2.6) * 0.26 * (0.25 + 0.75 * hollow);
        col = mix(col, uHaze * 0.92, smoothstep(uFogR.x + 200.0, uFogR.y * 0.8, dist)); gl_FragColor = vec4(col, smoothstep(0.0, 11.0, edge) * (0.12 + 0.7 * smoothstep(0.42, 0.66, texture2D(uNoise, vWp.xz / 260.0 + uT * 0.002).r * 0.6 + texture2D(uNoise, vWp.xz / 83.0 - uT * 0.003).g * 0.4))); }` });
  const o = new THREE.Mesh(g, m); o.name = 'cloud-sea'; o.frustumCulled = false; o.renderOrder = 3; return o;
}

/** Brocken ring: the faint round rainbow that Konkan Kada is known for, on the cloud opposite the sun. */
export function brocken(at: THREE.Vector3, r: number): THREE.Mesh {
  const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: wetU,
    vertexShader: `varying vec2 vU; varying float vA; void main() { vU = uv * 2.0 - 1.0; vec4 v = viewMatrix * vec4(${at.x.toFixed(1)}, ${at.y.toFixed(1)}, ${at.z.toFixed(1)}, 1.0); vA = smoothstep(70.0, 130.0, -v.z) * smoothstep(420.0, 260.0, -v.z); v.xy += position.xy * ${(2 * r).toFixed(1)}; gl_Position = projectionMatrix * v; }`,
    fragmentShader: `varying vec2 vU; varying float vA; uniform sampler2D uNoise; uniform float uT; vec3 band(float x) { return clamp(vec3(1.0 - abs(x - 0.80) * 5.0, 1.0 - abs(x - 0.55) * 5.0, 1.0 - abs(x - 0.30) * 5.0), 0.0, 1.0); }
      void main() { float r = length(vU); if (r > 1.0) discard; float n = smoothstep(0.25, 0.75, texture2D(uNoise, vU * 0.15 + uT * 0.004).r); vec3 c = band((r - 0.52) / 0.24) + 0.35 * band((r - 0.80) / 0.20) + vec3(0.9, 0.85, 0.75) * exp(-r * r * 14.0) * 0.5; gl_FragColor = vec4(c * 0.17 * n * vA, 1.0); }` });
  const o = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), m); o.name = 'brocken'; o.frustumCulled = false; o.renderOrder = 5; return o;
}

/** Join the meshes of a group into one per material. */
function fuse(g: THREE.Group): void {
  const by = new Map<THREE.Material, THREE.BufferGeometry[]>();
  for (const c of [...g.children]) { if (!(c instanceof THREE.Mesh)) continue; c.updateMatrix(); const q = (c.geometry as THREE.BufferGeometry).clone().applyMatrix4(c.matrix), m = c.material as THREE.Material; (by.get(m) ?? by.set(m, []).get(m)!).push(q); g.remove(c); }
  for (const [m, l] of by) g.add(new THREE.Mesh(mergeGeometries(l)!, m));
}

/** A Maratha fighting ship (gurab): long teak hull, low prow, raked masts and lateen sails. Rides at anchor. */
export function gurab(x: number, z: number, yaw: number, k: number, seed: number): THREE.Group {
  const out = new THREE.Group(), body = new THREE.Group(); out.name = 'gurab'; out.position.set(x, 0.1, z); out.rotation.y = yaw; out.scale.setScalar(k); out.add(body);
  const plank = canvas(256, 256, (c) => { for (let j = 0; j < 16; j++) { const v = 60 + ((j * 37) % 23); c.fillStyle = `rgb(${v + 22},${v - 4},${v - 24})`; c.fillRect(0, j * 16, 256, 16); c.fillStyle = 'rgba(10,6,4,.7)'; c.fillRect(0, j * 16, 256, 1.6); for (let i = 0; i < 30; i++) { c.fillStyle = `rgba(${i % 2 ? '20,12,8' : '190,150,110'},.12)`; c.fillRect((i * 71 + j * 29) % 256, j * 16 + (i * 5) % 14, 26, 1); } } });
  const teak = new THREE.MeshStandardMaterial({ map: plank, roughness: 0.62, side: THREE.DoubleSide }), dark = new THREE.MeshStandardMaterial({ color: 0x2a1b12, roughness: 0.75 }), ochre = new THREE.MeshStandardMaterial({ color: 0xa8752c, roughness: 0.7 });
  const nu = 30, nv = 8, pos: number[] = [], uv: number[] = [], idx: number[] = [], sheer = (u: number) => 3.1 + 1.9 * Math.max(0, -u) ** 2.4 * 1.4 + 1.3 * Math.max(0, u) ** 2, wide = (u: number) => 3.6 * Math.max(0.03, 1 - Math.abs(u) ** (u > 0 ? 2.1 : 3.6)) ** 0.75;
  for (const s of [-1, 1]) for (let i = 0; i <= nu; i++) for (let j = 0; j <= nv; j++) { const u = i / nu * 2 - 1, t = j / nv, y = -0.9 + (sheer(u) + 0.9) * t; pos.push(15.5 * u + (u > 0 ? t * 2.4 * u ** 3 : 0), y, s * wide(u) * Math.sin(Math.min(1, t * 1.25 + 0.05) * Math.PI / 2) ** 0.7); uv.push(i / 5, y / 4); }
  const w = nv + 1, half = (nu + 1) * w; for (let s = 0; s < 2; s++) for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) { const a = s * half + i * w + j; if (s) idx.push(a, a + w, a + 1, a + 1, a + w, a + w + 1); else idx.push(a, a + 1, a + w, a + 1, a + w + 1, a + w); }
  for (let i = 0; i < nu; i++) { const a = i * w + nv - 2, b = half + i * w + nv - 2; idx.push(a, a + w, b, b, a + w, b + w); }
  const hull = new THREE.BufferGeometry(); hull.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); hull.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); hull.setIndex(idx); hull.computeVertexNormals(); body.add(new THREE.Mesh(hull, teak));
  const bar = (a: THREE.Vector3, b: THREE.Vector3, r0: number, r1: number, m: THREE.Material) => { const d = b.clone().sub(a), o = new THREE.Mesh(new THREE.CylinderGeometry(r1, r0, d.length(), 8), m); o.position.copy(a).addScaledVector(d, 0.5); o.quaternion.setFromUnitVectors(V(0, 1, 0), d.normalize()); body.add(o); };
  for (const s of [-1, 1]) { for (let i = 0; i < nu; i++) { const a = i / nu * 2 - 1, b = (i + 1) / nu * 2 - 1; bar(V(15.5 * a + (a > 0 ? 2.4 * a ** 3 : 0), sheer(a), s * wide(a)), V(15.5 * b + (b > 0 ? 2.4 * b ** 3 : 0), sheer(b), s * wide(b)), 0.13, 0.13, ochre); } for (let i = 0; i < 6; i++) { const u = -0.45 + i * 0.17, o = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.7, 0.2), dark); o.position.set(15.5 * u, 1.9, s * wide(u) * 0.99); body.add(o); bar(V(15.5 * u, 1.9, s * wide(u) * 0.8), V(15.5 * u, 2.0, s * (wide(u) + 0.75)), 0.17, 0.14, dark); } }
  const cabin = new THREE.Mesh(new THREE.BoxGeometry(6, 2.1, 5), teak); cabin.position.set(-11.4, 4.2, 0); body.add(cabin); for (let i = 0; i < 3; i++) { const o = new THREE.Mesh(new THREE.PlaneGeometry(0.8, 0.8), new THREE.MeshStandardMaterial({ color: 0xffc67a, emissive: 0xff9a3c, emissiveIntensity: 1.6 })); o.position.set(-14.42, 4.3, -1.5 + i * 1.5); o.rotation.y = -Math.PI / 2; body.add(o); }
  bar(V(15, 4.2, 0), V(23, 6.4, 0), 0.24, 0.12, dark);
  const cloth = canvas(256, 256, (c) => { c.fillStyle = '#cfc4a8'; c.fillRect(0, 0, 256, 256); for (let i = 0; i < 256; i += 32) { c.fillStyle = 'rgba(80,66,44,.35)'; c.fillRect(i, 0, 1.6, 256); } for (let i = 0; i < 46; i++) { const a = (i * 53) % 256, b = (i * 97) % 256, r = 16 + (i * 11) % 34, q = c.createRadialGradient(a, b, 0, a, b, r); q.addColorStop(0, i % 3 ? 'rgba(96,80,54,.16)' : 'rgba(255,248,226,.18)'); q.addColorStop(1, 'rgba(0,0,0,0)'); c.fillStyle = q; c.fillRect(0, 0, 256, 256); } });
  const sail = new THREE.MeshStandardMaterial({ map: cloth, roughness: 0.95, side: THREE.DoubleSide, emissive: 0xffffff, emissiveMap: cloth, emissiveIntensity: 0.07 });
  for (const [mx, h, L] of [[3.5, 17, 19], [-7, 13, 14]] as const) {
    bar(V(mx, 1.5, 0), V(mx + 2.2, h, 0), 0.3, 0.14, dark); const A = V(mx + L * 0.52, h * 0.34, 0.4), C = V(mx - L * 0.42, h * 1.32, 0.4), D = V(mx - L * 0.56, 4.6, 0.8); bar(A, C, 0.12, 0.09, dark);
    const n = 12, sp: number[] = [], su: number[] = [], si: number[] = []; for (let i = 0; i <= n; i++) for (let j = 0; j <= n; j++) { const a = i / n, b = j / n, p = A.clone().lerp(C, a).lerp(A.clone().lerp(D, a), b); p.z += Math.sin(a * Math.PI * 0.9) * Math.sin(b * Math.PI) * L * 0.17 + a * b * 1.4; p.y -= Math.sin(b * Math.PI) * 0.3; sp.push(p.x, p.y, p.z); su.push(a * 2, b * 2 * a); if (i < n && j < n) { const q = i * (n + 1) + j; si.push(q, q + n + 1, q + 1, q + 1, q + n + 1, q + n + 2); } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(sp, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(su, 2)); g.setIndex(si); g.computeVertexNormals(); body.add(new THREE.Mesh(g, sail));
    for (const s of [-1, 1]) for (const d of [-2, 1.5]) bar(V(mx + d, sheer(mx / 15.5), s * 3.3), V(mx + 2, h * 0.92, 0), 0.035, 0.035, dark);
  }
  fuse(body);
  wetHooks.push((_r, _s, cam, t) => { if (Math.abs(cam.position.x - x) + Math.abs(cam.position.z - z) > 1600) return; body.position.y = 0.32 * Math.sin(t * 0.7 + seed); body.rotation.x = 0.035 * Math.sin(t * 0.55 + seed * 2); body.rotation.z = 0.022 * Math.sin(t * 0.73 + seed); });
  return reflect(out);
}

/** The hill train: a locomotive and coaches in blue, crossing the viaduct from x1 to x0 at height y. */
export function train(x0: number, x1: number, y: number, z: number): THREE.Group {
  const out = new THREE.Group(), n = 9, len = 18; out.name = 'train';
  const side = (loco: boolean) => canvas(1024, 160, (c) => { c.fillStyle = loco ? '#7a2417' : '#20406f'; c.fillRect(0, 0, 1024, 160); c.fillStyle = loco ? '#cda24a' : '#86a9c4'; c.fillRect(0, loco ? 88 : 44, 1024, loco ? 12 : 58); const k = loco ? 4 : 13; for (let i = 0; i < k; i++) { c.fillStyle = '#14100c'; c.fillRect(46 + i * (940 / k), 50, loco ? 60 : 44, 40); c.fillStyle = i % 5 === 3 ? '#8a6b40' : '#ffd796'; c.fillRect(49 + i * (940 / k), 53, loco ? 54 : 38, 34); if (!loco) { c.fillStyle = '#14100c'; for (let b = 0; b < 3; b++) c.fillRect(49 + i * (940 / k), 61 + b * 8, 38, 1.6); } } for (let i = 0; i < 90; i++) { c.fillStyle = `rgba(30,20,14,${0.04 + (i % 7) * 0.012})`; c.fillRect((i * 97) % 1024, 60 + (i * 31) % 60, 4 + (i % 5) * 3, 100); } });
  const skin = [side(true), side(false)].map((map) => new THREE.MeshStandardMaterial({ map, roughness: 0.45, metalness: 0.2, emissive: 0xffffff, emissiveMap: map, emissiveIntensity: 0.16 })), roof = new THREE.MeshStandardMaterial({ color: 0x5a5d60, roughness: 0.6 }), black = new THREE.MeshStandardMaterial({ color: 0x141416, roughness: 0.7 });
  const top = new THREE.CylinderGeometry(1.5, 1.5, len - 0.8, 16, 1, false, 0, Math.PI).rotateZ(Math.PI / 2).rotateX(-Math.PI / 2).scale(1, 0.42, 1), cars: THREE.Group[] = [];
  for (let i = 0; i < n; i++) { const g = new THREE.Group(), b = new THREE.Mesh(new THREE.BoxGeometry(len - 0.8, 2.6, 3), skin[i ? 1 : 0]), r = new THREE.Mesh(top, roof), u = new THREE.Mesh(new THREE.BoxGeometry(len - 1.4, 0.6, 2.4), black); b.position.y = 2.5; r.position.y = 3.78; u.position.y = 0.95; g.add(b, r, u); for (const d of [-6.2, 6.2]) { const w = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.9, 2.1), black); w.position.set(d, 0.45, 0); g.add(w); } if (!i) { const l = new THREE.Mesh(new THREE.SphereGeometry(0.28, 10, 8), new THREE.MeshBasicMaterial({ color: 0xfff0c8 })); l.position.set(-len / 2 + 0.3, 3.3, 0); g.add(l); } g.position.set(0, y, z); cars.push(g); out.add(g); }
  const run = x1 - x0 + n * len + 60; wetHooks.push((_r, _s, cam, t) => { const near = Math.hypot(cam.position.x - (x0 + x1) / 2, cam.position.z - z) < 1300, d = (t * 13) % run; cars.forEach((c, i) => { const X = x1 - d + i * len; c.visible = near && X > x0 && X < x1; c.position.x = X; }); });
  return reflect(out);
}

/** Flower fields of the plateau: a carpet strip under the clumps. `sample(i, j)` builds the strip outside. */
export function flowerCarpet(g: THREE.BufferGeometry, r: Rng): THREE.Mesh {
  // Each colour channel holds the blossoms of one flower: violet, pink, gold.
  const dots = canvas(1024, 1024, (c) => { c.fillStyle = '#000'; c.fillRect(0, 0, 1024, 1024); c.globalCompositeOperation = 'lighter'; for (const col of ['255,0,0', '0,255,0', '0,0,255']) for (let i = 0; i < 9500; i++) { const x = r.next() * 1024, y = r.next() * 1024, s = 1.3 + r.next() * 2.7, a = 0.45 + r.next() * 0.55; c.fillStyle = `rgba(${col},${a})`; c.beginPath(); c.ellipse(x, y, s, s * (0.6 + r.next() * 0.4), r.next() * 3, 0, 7); c.fill(); } });
  dots.colorSpace = THREE.NoColorSpace;
  const m = new THREE.MeshStandardMaterial({ map: dots, roughness: 1, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  chainShaderPatch(m, 'flower-carpet', (sh) => { sh.uniforms.uNoise = wetU.uNoise; sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\n attribute float aE; varying float vE; varying vec3 vFw;').replace('#include <begin_vertex>', '#include <begin_vertex>\n vFw = position; vE = aE;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\n varying float vE; varying vec3 vFw; uniform sampler2D uNoise;').replace('#include <map_fragment>', `vec3 dt = texture2D(map, vMapUv).rgb; vec4 rg = texture2D(uNoise, vFw.xz / 130.0), f1 = texture2D(uNoise, vFw.xz / 19.0), f2 = texture2D(uNoise, vFw.xz / 2.3); if (vE + (f1.r - 0.5) * 0.9 < 0.28) discard;
      vec3 gr = mix(vec3(0.030, 0.080, 0.014), vec3(0.100, 0.175, 0.030), f2.r) * (0.6 + 0.6 * f1.g); float t = rg.r + (f1.b - 0.5) * 0.30, v = smoothstep(0.60, 0.48, t), y = smoothstep(0.52, 0.62, t), p = smoothstep(0.52, 0.66, rg.g + (f1.a - 0.5) * 0.3);
      diffuseColor.rgb = mix(gr, vec3(0.235, 0.085, 0.42), dt.r * v * (1.0 - p * 0.7)); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.52, 0.12, 0.29), dt.g * p); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.62, 0.42, 0.035), dt.b * y * (1.0 - p * 0.8));`).replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\n material.specularColor *= 0.12; material.specularF90 *= 0.06;'); });
  const o = new THREE.Mesh(g, m); o.name = 'flower-carpet'; o.receiveShadow = true; return o;
}
/** Picture of a flowering clump, for the cards near the road: 0 violet, 1 pink, 2 gold. */
export function blossomCard(kind: 0 | 1 | 2, r: Rng): THREE.MeshLambertMaterial {
  const hue = [[128, 74, 186], [214, 84, 140], [226, 172, 34]][kind];
  const map = canvas(256, 256, (c) => { c.clearRect(0, 0, 256, 256); for (let i = 0; i < 80; i++) { const x = 16 + r.next() * 224, h = 80 + r.next() * 120, b = (r.next() - 0.5) * 34; c.strokeStyle = `rgb(${40 + r.next() * 40},${78 + r.next() * 50},${22 + r.next() * 18})`; c.lineWidth = 2.4; c.beginPath(); c.moveTo(x, 256); c.quadraticCurveTo(x, 256 - h * 0.6, x + b, 256 - h); c.stroke(); if (i % 2) for (let j = 0; j < 6; j++) { const l = 0.6 + r.next() * 0.5, a = r.next() * 6.3, d = r.next() * 9; c.fillStyle = `rgb(${hue[0] * l | 0},${hue[1] * l | 0},${hue[2] * l | 0})`; const X = x + b + Math.cos(a) * d, Y = 256 - h + Math.sin(a) * d + j * 2.4; for (let q = 0; q < 5; q++) { c.beginPath(); c.ellipse(X + Math.cos(q * 1.256 + a) * 3, Y + Math.sin(q * 1.256 + a) * 3, 3.1, 2, q * 1.256 + a, 0, 7); c.fill(); } } } });
  const m = new THREE.MeshLambertMaterial({ map, alphaTest: 0.4, side: THREE.DoubleSide, emissive: 0xffffff, emissiveMap: map, emissiveIntensity: 0.07 });
  chainShaderPatch(m, 'blossom', (sh) => { sh.uniforms.uT = wetU.uT; sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\n uniform float uT;').replace('#include <begin_vertex>', 'vec3 transformed = position; vec3 gAt = (modelMatrix * instanceMatrix[3]).xyz; transformed.y *= 1.0 - smoothstep(120.0, 185.0, distance(gAt.xz, cameraPosition.xz)); transformed.x += (sin(uT * 1.7 + gAt.x * 0.09 + gAt.z * 0.13) * 0.6 + sin(uT * 3.9 + gAt.x) * 0.25 + 0.4) * position.y * position.y * 0.16;').replace('#include <beginnormal_vertex>', 'vec3 objectNormal = vec3(0.0, 1.0, 0.0);'); leafCard(sh); });
  return m;
}
export const crossCard = (n: number, w: number): THREE.BufferGeometry => { const p: number[] = [], u: number[] = [], nn: number[] = [], id: number[] = []; for (let a = 0; a < n; a++) { const t = a * Math.PI / n, x = Math.cos(t) * w, z = Math.sin(t) * w, b = p.length / 3; p.push(-x, 0, -z, x, 0, z, x, 1, z, -x, 1, -z); u.push(0, 0, 1, 0, 1, 1, 0, 1); for (let i = 0; i < 4; i++) nn.push(0, 1, 0); id.push(b, b + 1, b + 2, b, b + 2, b + 3); } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(u, 2)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nn, 3)); g.setIndex(id); return g; };
/** Marigold strings: thousands of small flowers in one draw. */
export function garlands(lines: [THREE.Vector3, THREE.Vector3, number][], r: Rng): THREE.InstancedMesh {
  const at: THREE.Vector3[] = []; for (const [a, b, sag] of lines) { const n = Math.ceil(a.distanceTo(b) / 0.2); for (let i = 0; i <= n; i++) { const t = i / n, p = a.clone().lerp(b, t); p.y -= 4 * sag * t * (1 - t); at.push(p); } }
  const o = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.16, 0), new THREE.MeshStandardMaterial({ roughness: 0.9, emissive: 0x7a3400, emissiveIntensity: 0.25 }), at.length), m = new THREE.Matrix4(), c = new THREE.Color();
  at.forEach((p, i) => { o.setMatrixAt(i, m.makeScale(0.8 + r.next() * 0.4, 0.7 + r.next() * 0.3, 0.8 + r.next() * 0.4).setPosition(p)); o.setColorAt(i, c.setHex(i % 9 < 6 ? 0xe07a10 : 0xe8b81c).multiplyScalar(0.75 + r.next() * 0.4)); }); o.name = 'garlands'; o.computeBoundingSphere(); return reflect(o);
}
export { ss as smooth };

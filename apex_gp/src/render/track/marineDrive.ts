import * as THREE from 'three';
import { createProjection } from '../../sim/track/trackModel';
import type { CityKit } from './cityKit';
import { airU } from './realKit';
import { chainShaderPatch } from './shaderPatch';
import { SKY_GLSL, skyU } from './skyBake';

/** The Marine Drive moment (visual only): coconut palms, the skyline over the bay, lamps waking along the curve, birds, wet road. */
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

/** Rain still lies on the road from s0 to s1: it darkens and mirrors the sunset. `along` is the GLSL for metres round the lap. */
export function wetGround(mat: THREE.Material, key: string, along: string, s0: number, s1: number, most: number): void {
  chainShaderPatch(mat, key, (sh) => wetPatch(sh, along, s0, s1, most));
}
export function wetPatch(sh: THREE.WebGLProgramParametersWithUniforms, along: string, s0: number, s1: number, most: number): void {
  Object.assign(sh.uniforms, skyU);
  sh.vertexShader = sh.vertexShader.replace('void main() {', `varying float vLap; void main() { vLap = ${along};`);
  sh.fragmentShader = sh.fragmentShader.replace('void main() {', `varying float vLap; ${SKY_GLSL} void main() { float wetHere = smoothstep(${s0.toFixed(1)}, ${(s0 + 90).toFixed(1)}, vLap) * (1.0 - smoothstep(${(s1 - 90).toFixed(1)}, ${s1.toFixed(1)}, vLap)), pool = 0.0;`)
    .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
      if (wetHere > 0.001) { vec4 w0 = texture2D(uNoise, vWp.xz / 43.0), w1 = texture2D(uNoise, vWp.xz / 9.0); pool = smoothstep(0.44, 0.66, w0.g * 0.72 + w1.r * 0.28) * wetHere; diffuseColor.rgb *= 1.0 - (0.34 + 0.24 * pool) * wetHere; roughnessFactor = mix(roughnessFactor, mix(0.52, 0.30, pool), wetHere); }`)
    .replace('#include <opaque_fragment>', `
      if (wetHere > 0.001) { vec3 eye = normalize(-vViewPosition) * mat3(viewMatrix), up = normalize(mix(normal * mat3(viewMatrix), vec3(0.0, 1.0, 0.0), 0.72 + 0.25 * pool)), r = reflect(eye, up); r.y = abs(r.y);
        float f = 0.03 + 0.97 * pow(1.0 - clamp(dot(-eye, up), 0.0, 1.0), 5.0), blur = mix(5.0, 1.6, pool);
        vec3 m = (skyAt(r, blur) * 2.0 + skyAt(normalize(r + vec3(0.0, 0.07, 0.0)), blur + 0.6) + skyAt(normalize(r + vec3(0.0, 0.16, 0.0)), blur + 1.0)) * 0.25;
        float shade_ = mix(1.0, open_, 0.8); outgoingLight = mix(outgoingLight, m * shade_, clamp(f * mix(0.62, 1.15, pool), 0.0, 0.92) * wetHere * ${most.toFixed(2)}); }
      #include <opaque_fragment>`);
}

/** Coconut palms: slim leaning trunks and long feathered fronds that hang and swing. */
export function coconuts(k: CityKit, at: { x: number; z: number; lean?: number }[]): THREE.Group {
  const r = k.rng, out = new THREE.Group(), cv = document.createElement('canvas'); cv.width = 256; cv.height = 1024; const c = cv.getContext('2d')!; out.name = 'coconuts';
  // One half of a frond: the rib along the left edge, leaflets sweeping out towards the tip.
  for (let pass = 0; pass < 2; pass++) for (let i = 0; i < 74; i++) { const y = 1010 - i * 13.2 - pass * 5, t = i / 74, L = (90 + 160 * Math.sin(Math.min(1, t * 1.5 + 0.12) * 2.2)) * (0.86 + r.next() * 0.2) * (1 - 0.35 * t * t), drop = -58 - 60 * t + r.next() * 22, v = 0.62 + r.next() * 0.5, w = 5.6 - 2 * t;
    const q = c.createLinearGradient(0, y, L, y + drop); q.addColorStop(0, `rgb(${58 * v},${84 * v},${26 * v})`); q.addColorStop(0.75, `rgb(${92 * v},${116 * v},${36 * v})`); q.addColorStop(1, `rgb(${150 * v},${132 * v},${62 * v})`); c.fillStyle = q; c.beginPath(); c.moveTo(0, y + w); c.quadraticCurveTo(L * 0.5, y + drop * 0.32 + w, L, y + drop); c.quadraticCurveTo(L * 0.5, y + drop * 0.32 - w, 0, y - w); c.fill(); }
  c.fillStyle = 'rgb(146,132,66)'; c.beginPath(); c.moveTo(0, 0); c.lineTo(3, 0); c.lineTo(11, 1024); c.lineTo(0, 1024); c.fill();
  const map = new THREE.CanvasTexture(cv); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 4;
  const pos: number[] = [], nor: number[] = [], uv: number[] = [], idx: number[] = [], FR = 19, SEG = 7;
  for (let f = 0; f < FR; f++) { const a = f * 2.39996, tier = f / FR, up0 = 1.15 - 1.55 * tier, L = 4.6 + r.next() * 0.9, dx = Math.cos(a), dz = Math.sin(a); let x: number, y: number, ang: number;
    for (const side of [-1, 1]) { x = 0.12; y = 0; ang = up0; const b = pos.length / 3; for (let i = 0; i <= SEG; i++) { const t = i / SEG, w = 1.15 * Math.sin(Math.min(1, t * 1.6 + 0.10) * 1.9), hang = 0.42 + 0.55 * t; pos.push(dx * x, y, dz * x, dx * x - dz * w * side * Math.cos(hang), y - w * Math.sin(hang), dz * x + dx * w * side * Math.cos(hang)); for (let n = 0; n < 2; n++) nor.push(dx * 0.25 - dz * side * 0.35, 0.85, dz * 0.25 + dx * side * 0.35); uv.push(0.004, t, 0.996, t); x += Math.cos(ang) * L / SEG; y += Math.sin(ang) * L / SEG; ang -= (0.20 + 0.10 * tier) * (1 + t); if (i < SEG) { const q = b + i * 2; idx.push(q, q + 1, q + 2, q + 1, q + 3, q + 2); } } } }
  const crown = new THREE.BufferGeometry(); crown.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); crown.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); crown.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); crown.setIndex(idx);
  const leaf = new THREE.MeshLambertMaterial({ map, alphaTest: 0.35, side: THREE.DoubleSide, emissive: 0xc8963a, emissiveMap: map, emissiveIntensity: 0.34 });
  chainShaderPatch(leaf, 'coconut', (sh) => { sh.uniforms.uT = airU.uT; sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\n uniform float uT;').replace('#include <begin_vertex>', `#include <begin_vertex>
    { vec3 a = instanceMatrix[3].xyz; float reach = length(position.xz), g = sin(uT * 1.1 + a.x * 0.05 + a.z * 0.07) * 0.6 + sin(uT * 2.7 + a.x + position.x * 0.8) * 0.4; transformed += vec3(0.9, -0.55, 0.5) * g * reach * reach * 0.016; }`); });
  const RINGS = 9, trunk = new THREE.CylinderGeometry(0.62, 1, 1, 8, RINGS, true).translate(0, 0.5, 0), tp = trunk.getAttribute('position'); for (let i = 0; i < tp.count; i++) { const y = tp.getY(i), flare = 1 + 0.7 * Math.exp(-y * 22); tp.setX(i, tp.getX(i) * flare); tp.setZ(i, tp.getZ(i) * flare); } trunk.computeVertexNormals();
  const bc = document.createElement('canvas'); bc.width = 64; bc.height = 512; const b2 = bc.getContext('2d')!; b2.fillStyle = '#8d8172'; b2.fillRect(0, 0, 64, 512); for (let y = 0; y < 512; y += 9) { b2.fillStyle = `rgba(50,42,34,${0.35 + r.next() * 0.4})`; b2.fillRect(0, y + r.next() * 3, 64, 2.4); b2.fillStyle = `rgba(190,178,158,${r.next() * 0.35})`; b2.fillRect(0, y + 4, 64, 2); } const bt = new THREE.CanvasTexture(bc); bt.colorSpace = THREE.SRGBColorSpace;
  const wood = new THREE.MeshStandardMaterial({ map: bt, roughness: 0.95 }), nut = new THREE.MeshStandardMaterial({ color: 0x8a7a2c, roughness: 0.6 }), ball = new THREE.SphereGeometry(0.17, 7, 5);
  const cells = new Map<string, typeof at>(); for (const p of at) { const key = `${Math.floor(p.x / 160)},${Math.floor(p.z / 160)}`; (cells.get(key) ?? cells.set(key, []).get(key)!).push(p); }
  const Q = new THREE.Quaternion(), M = new THREE.Matrix4();
  for (const list of cells.values()) { const T = new THREE.InstancedMesh(trunk, wood, list.length), C = new THREE.InstancedMesh(crown, leaf, list.length), N = new THREE.InstancedMesh(ball, nut, list.length * 5);
    list.forEach((p, i) => { const h = 9.5 + r.next() * 4.5, a = r.next() * 6.283, tilt = 0.03 + r.next() * 0.10, axis = V(Math.cos(a), 0, Math.sin(a)), q = Q.setFromAxisAngle(axis, tilt).clone(), top = V(0, h, 0).applyQuaternion(q).add(V(p.x, -0.1, p.z)), w = 0.19 + r.next() * 0.04, z = 0.92 + r.next() * 0.22;
      T.setMatrixAt(i, M.compose(V(p.x, -0.1, p.z), q, V(w, h, w))); C.setMatrixAt(i, M.compose(top, new THREE.Quaternion().setFromAxisAngle(V(0, 1, 0), r.next() * 6.283), V(z, z, z))); for (let j = 0; j < 5; j++) { const e = j * 1.257 + a; N.setMatrixAt(i * 5 + j, M.compose(V(top.x + Math.cos(e) * 0.27, top.y - 0.28, top.z + Math.sin(e) * 0.27), Q.identity(), V(1, 1.2, 1))); } });
    for (const o of [T, C, N]) { o.castShadow = o !== N; o.receiveShadow = true; o.computeBoundingSphere(); out.add(o); } C.onBeforeRender = () => { airU.uT.value = performance.now() / 1000; }; }
  return out;
}

/** The far shore: layers of the city painted in haze, windows beginning to light. Stands on an arc round the bay. */
export function farShore(k: CityKit, sMid: number, radius = 1950): THREE.Mesh {
  const r = k.rng, W = 4096, H = 256, cv = document.createElement('canvas'); cv.width = W; cv.height = H; const c = cv.getContext('2d')!; c.fillStyle = '#000'; c.fillRect(0, 0, W, H);
  // Red: how solid (nearer = darker). Green: light. Blue: cover.
  const mass = (u: number) => 0.32 + 0.68 * Math.max(Math.exp(-(((u - 0.30) / 0.07) ** 2)), 0.85 * Math.exp(-(((u - 0.72) / 0.09) ** 2)), 0.5 * Math.exp(-(((u - 0.10) / 0.06) ** 2)));
  for (let layer = 0; layer < 3; layer++) { const solid = [70, 120, 178][layer], tall = [1, 0.82, 0.5][layer];
    for (let x = -20; x < W; ) { const m = mass(x / W), w = 9 + r.next() * 22 + (layer === 2 ? 12 : 0), h = (10 + 128 * m * r.next() ** 1.7) * tall + 7, top = H - 14 - h, col = `rgb(${solid},0,255)`; c.fillStyle = col; c.fillRect(x, top, w, h + 14);
      const kind = r.next(); if (h > 48) { if (kind < 0.3) { c.fillRect(x + w * 0.22, top - h * 0.10, w * 0.56, h * 0.1 + 1); c.fillRect(x + w * 0.4, top - h * 0.16, w * 0.2, h * 0.08); } else if (kind < 0.45) { c.beginPath(); c.moveTo(x, top + 1); c.lineTo(x + w, top + 1); c.lineTo(x + w, top - h * 0.16); c.fill(); } else if (kind < 0.62) c.fillRect(x + w * 0.5, top - h * 0.24, 1.3, h * 0.25); else if (kind < 0.70) { c.fillRect(x + w * 0.5, top - 26, 1.4, 27); c.fillRect(x + w * 0.5 - 9, top - 24, 34, 1.3); } }
      for (let yy = top + 5; yy < H - 18; yy += 4.4) for (let xx = x + 2.5; xx < x + w - 2.5; xx += 3.2) if (r.next() < 0.10 + 0.05 * layer) { c.fillStyle = `rgb(${solid},${90 + Math.floor(r.next() * 165)},255)`; c.fillRect(xx, yy, 1.5, 1.7); }
      x += w * (0.62 + r.next() * (m > 0.6 ? 0.45 : 1.3)); } }
  c.fillStyle = 'rgb(150,0,255)'; for (let x = 0; x < W; x += 3) { const h = 9 + 9 * Math.abs(Math.sin(x * 0.004) + 0.4 * Math.sin(x * 0.021)) + r.next() * 3; c.fillRect(x, H - h, 3, h); }
  const map = new THREE.CanvasTexture(cv); map.anisotropy = 4; map.wrapS = THREE.RepeatWrapping;
  const mid = k.track.poseAt(sMid, 0), off = k.track.poseAt(sMid, 100), a0 = Math.atan2(-(off.y - mid.y), off.x - mid.x), pos: number[] = [], uv: number[] = [], idx: number[] = [], n = 110;
  for (let i = 0; i <= n; i++) { const u = i / n, a = a0 + (u - 0.5) * 5.6, x = mid.x + Math.cos(a) * radius, z = -mid.y + Math.sin(a) * radius; pos.push(x, -1, z, x, 300, z); uv.push(u * 2, 0, u * 2, 1); if (i < n) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx);
  const m = new THREE.ShaderMaterial({ side: THREE.DoubleSide, transparent: true, depthWrite: false, fog: false, uniforms: { t: { value: map }, ...skyU },
    vertexShader: 'varying vec2 v; varying vec3 w; void main() { v = uv; w = (modelMatrix * vec4(position, 1.0)).xyz; gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0); }',
    fragmentShader: `varying vec2 v; varying vec3 w; uniform sampler2D t; uniform vec3 uSkySun, uSkyHaze;
      void main() { vec4 s = texture2D(t, v); if (s.b < 0.02) discard; vec3 d = normalize(w - cameraPosition); float to = max(dot(d, uSkySun), 0.0); vec3 air = uSkyHaze * mix(vec3(0.82, 0.94, 1.12), vec3(1.50, 0.92, 0.50), pow(to, 5.0)) * 0.92, body = mix(vec3(0.050, 0.040, 0.075), vec3(0.13, 0.06, 0.05), pow(to, 5.0));
        float solid = s.r * (0.55 + 0.45 * smoothstep(0.0, 0.30, v.y)); vec3 c = mix(air, body, solid) + vec3(1.0, 0.62, 0.28) * s.g * s.g * 0.85; gl_FragColor = vec4(c, s.b); }` });
  const o = new THREE.Mesh(g, m); o.name = 'far shore'; o.renderOrder = -5; o.frustumCulled = false; return o;
}

/** Street lamps that come on one after another round the bay once the car reaches it. Points are [x, y, z, metres round the lap]. */
export function wakingLamps(k: CityKit, lamps: [number, number, number, number][], s0: number, s1: number, front: { value: number }): THREE.Points {
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(lamps.flatMap(([x, y, z]) => [x, y, z]), 3)); g.setAttribute('aS', new THREE.Float32BufferAttribute(lamps.map((l) => l[3]), 1));
  const u = { front, uT: { value: 0 }, high: { value: 720 } };
  const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: u,
    vertexShader: `attribute float aS; uniform float front, uT, high; varying float on; void main() { float past = (front - aS) / 210.0; on = past < 0.0 ? 0.0 : past < 0.55 ? step(0.45, fract(sin(floor(uT * 19.0) + aS) * 437.5)) * 0.8 : 1.0; on *= 1.0 + 1.6 * exp(-max(past - 0.55, 0.0) * 3.0) * step(0.55, past);
      vec4 v = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * v; gl_PointSize = clamp(6.5 * high * projectionMatrix[1][1] * 0.5 / -v.z, 9.0, 260.0) * step(0.01, on); }`,
    fragmentShader: `varying float on; void main() { float r = length(gl_PointCoord - 0.5) * 2.0; if (r > 1.0) discard; float a = smoothstep(0.17, 0.08, r) * 2.6 + pow(1.0 - r, 3.0) * 0.55 + pow(1.0 - r, 9.0) * 1.2; gl_FragColor = vec4(vec3(1.0, 0.82, 0.58) * a * on, 1.0); }` });
  const o = new THREE.Points(g, m), at = createProjection(); let last = 0; o.name = 'waking lamps'; o.frustumCulled = false;
  o.onBeforeRender = (R, _s, cam) => { const now = performance.now() / 1000, dt = Math.min(0.1, now - last); if (now === last) return; last = now; u.uT.value = now; u.high.value = R.getDrawingBufferSize(new THREE.Vector2()).y;
    k.track.project(cam.position.x, -cam.position.z, at); const here = Math.abs(at.lateral) < 60 && at.s > s0 - 130 && at.s < s1 + 60; if (here) u.front.value = Math.max(u.front.value + dt * 210, at.s - 40); else if (at.s < s0 - 260 || at.s > s1 + 500) u.front.value = -1e4; };
  return o;
}

/** Each lamp's light drawn out along the wet road towards the driver. Points as above; those that never sleep have s = -1e6. */
export function lampStreaks(lamps: [number, number, number, number][], front: { value: number }): THREE.Mesh {
  const g = new THREE.InstancedBufferGeometry(), q = new THREE.PlaneGeometry(1, 1); g.index = q.index; g.setAttribute('position', q.getAttribute('position')); g.setAttribute('aL', new THREE.InstancedBufferAttribute(new Float32Array(lamps.flat()), 4)); g.instanceCount = lamps.length;
  const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -20, uniforms: { front, uNoise: airU.uNoise },
    vertexShader: `attribute vec4 aL; uniform float front; varying vec2 v, w; varying float on; void main() {
      vec2 to = aL.xz - cameraPosition.xz; float dist = length(to), f = cameraPosition.y / (cameraPosition.y + aL.y); vec2 d = to / max(dist, 0.1); float at = dist * f, len = at * 0.95;
      on = step(aL.w + 116.0, front) * smoothstep(420.0, 160.0, dist) * smoothstep(14.0, 34.0, dist) * step(0.5, cameraPosition.y) * step(cameraPosition.y, 14.0);
      v = position.xy * 2.0; w = cameraPosition.xz + d * (at + position.y * len) + vec2(-d.y, d.x) * position.x * (0.35 + at * 0.045); gl_Position = on < 0.01 ? vec4(2.0, 2.0, 2.0, 1.0) : projectionMatrix * viewMatrix * vec4(w.x, 0.03, w.y, 1.0); }`,
    fragmentShader: `varying vec2 v, w; varying float on; uniform sampler2D uNoise; void main() { float n = texture2D(uNoise, w / 9.0).r * 0.6 + texture2D(uNoise, w / 2.3).g * 0.4, a = pow(1.0 - min(abs(v.x), 1.0), 2.0) * pow(1.0 - min(abs(v.y), 1.0), 1.4) * smoothstep(0.30, 0.68, n); gl_FragColor = vec4(vec3(1.0, 0.80, 0.56) * a * on * 0.6, 1.0); }` });
  const o = new THREE.Mesh(g, m); o.name = 'lamp streaks'; o.frustumCulled = false; o.renderOrder = 3; return o;
}

/** Kites and gulls wheeling between the road and the sun. */
export function birds(k: CityKit, s: number, lat: number, n = 26): THREE.InstancedMesh {
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0.32, 0, 0, -0.38, 0.75, 0.10, 0.02, 0.75, 0.10, 0.02, 0.45, 0.06, -0.22, 1.5, 0, -0.20, 0, 0, 0.32, -0.75, 0.10, 0.02, 0, 0, -0.38, -0.75, 0.10, 0.02, -1.5, 0, -0.20, -0.45, 0.06, -0.22], 3));
  const m = new THREE.ShaderMaterial({ side: THREE.DoubleSide, uniforms: { uT: airU.uT }, vertexShader: `uniform float uT; void main() { vec3 a = instanceMatrix[3].xyz, k = instanceMatrix[0].xyz; float t = uT * (0.10 + 0.07 * k.y) + k.x * 6.283, R = 24.0 + 60.0 * k.z, f = sin(uT * (5.0 + 3.0 * k.y) + k.x * 40.0) * smoothstep(-0.2, 0.5, sin(uT * 0.7 + k.x * 9.0));
      vec3 p = position * 1.25; p.y += abs(position.x) * f * 0.55; float c = cos(t), s = sin(t); vec3 w = a + vec3(c * R - (p.x * c + p.z * s), p.y + sin(t * 2.3) * 5.0, s * R * 0.7 + (-p.x * s + p.z * c)); gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0); }`, fragmentShader: 'void main() { gl_FragColor = vec4(0.045, 0.035, 0.045, 1.0); }' });
  const o = new THREE.InstancedMesh(g, m, n), r = k.rng, M = new THREE.Matrix4(); for (let i = 0; i < n; i++) { const p = k.track.poseAt(s + (r.next() - 0.4) * 520, lat + (r.next() - 0.5) * 90); M.set(r.next(), 0, 0, p.x, r.next(), 1, 0, 24 + r.next() * 34, r.next(), 0, 1, -p.y, 0, 0, 0, 1); o.setMatrixAt(i, M); }
  o.frustumCulled = false; o.name = 'birds'; o.onBeforeRender = () => { airU.uT.value = performance.now() / 1000; }; return o;
}

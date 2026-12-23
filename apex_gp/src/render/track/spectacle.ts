import * as THREE from 'three';
import type { CityKit } from './cityKit';
import { airU, vn } from './realKit';

/** Moving things that make each country a surprise (visual only): birds, falling petals and confetti, fireworks, a dragon, a river that mirrors a palace. */
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const live = <T extends THREE.Object3D>(o: T): T => { o.onBeforeRender = () => { airU.uT.value = performance.now() / 1000; }; o.frustumCulled = false; return o; };
const HAZE = 'float f = smoothstep(uFogR.x, uFogR.y, vD); c = mix(c, uHaze, f);';

/** A flock circling over (x, y, z): each bird flaps and glides; `cols` are body colours, `span` the wingspan. */
export function flock(x: number, y: number, z: number, R: number, n: number, cols: number[], span: number, speed = 11): THREE.Mesh {
  const g = new THREE.InstancedBufferGeometry(), p: number[] = [], w: number[] = [], idx: number[] = [];
  // Body, tail and two three-part wings; w = how far out along the wing (signed).
  const v = (a: number, b: number, c: number, e: number) => { p.push(a, b, c); w.push(e); return p.length / 3 - 1; };
  const beak = v(0.42, 0, 0, 0), top = v(0, 0.07, 0, 0), bot = v(0, -0.07, 0, 0), tl = v(-0.75, 0, -0.07, 0), tr = v(-0.75, 0, 0.07, 0), sl = v(0.02, 0, -0.08, 0), sr = v(0.02, 0, 0.08, 0);
  idx.push(beak, top, sl, beak, sr, top, beak, sl, bot, beak, bot, sr, top, tl, sl, top, sr, tr, top, tr, tl);
  for (const s of [-1, 1]) { const a = v(0.2, 0, s * 0.06, 0), b = v(-0.18, 0, s * 0.06, 0), c = v(0.22, 0, s * 0.25, s * 0.5), d = v(-0.2, 0, s * 0.25, s * 0.5), e = v(0.0, 0, s * 0.52, s), f = v(-0.12, 0, s * 0.46, s * 0.9); idx.push(a, c, b, b, c, d, c, e, d, d, e, f); }
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('aW', new THREE.Float32BufferAttribute(w, 1)); g.setIndex(idx);
  const seed: number[] = [], col: number[] = [], c = new THREE.Color(); for (let i = 0; i < n; i++) { seed.push((i * 0.618) % 1, (i * 0.3819 + 0.2) % 1, (i * 0.7548) % 1, (i * 0.5698) % 1); c.set(cols[i % cols.length]); col.push(c.r, c.g, c.b); }
  g.setAttribute('aSeed', new THREE.InstancedBufferAttribute(new Float32Array(seed), 4)); g.setAttribute('aCol', new THREE.InstancedBufferAttribute(new Float32Array(col), 3)); g.instanceCount = n;
  const m = new THREE.ShaderMaterial({ side: THREE.DoubleSide, uniforms: { ...airU, uAt: { value: V(x, y, z) }, uR: { value: R }, uSpan: { value: span }, uV: { value: speed } },
    vertexShader: `attribute float aW; attribute vec4 aSeed; attribute vec3 aCol; uniform float uT, uR, uSpan, uV; uniform vec3 uAt; varying vec3 vC; varying float vD;
      vec3 way(float t) { float a = t * uV / uR + aSeed.x * 1.3; float r = uR * (0.75 + 0.35 * aSeed.y + 0.18 * sin(a * 2.0 + aSeed.z * 6.0)); return uAt + vec3(cos(a) * r, (aSeed.w - 0.5) * uR * 0.22 + sin(a * 3.0 + aSeed.z * 6.0) * uR * 0.05, sin(a) * r * 0.62); }
      void main() { vec3 o = way(uT), d = normalize(way(uT + 0.1) - o), s = normalize(cross(d, vec3(0.0, 1.0, 0.0))), u = cross(s, d); float beat = sin(uT * (7.0 + 3.0 * aSeed.y) + aSeed.z * 40.0) * smoothstep(-0.5, 0.3, sin(uT * 0.7 + aSeed.x * 20.0));
        vec3 q = position * uSpan; q.y += abs(aW) * uSpan * 0.42 * (beat * 0.9 + 0.15); q.z *= 1.0 - 0.2 * abs(aW) * abs(beat); vec4 mv = viewMatrix * vec4(o + d * q.x + u * q.y + s * q.z, 1.0); vD = -mv.z; vC = aCol * (0.6 + 0.5 * (0.5 + 0.5 * beat)) ; if (abs(aW) > 0.7) vC = mix(vC, vC.bgr, 0.55); gl_Position = projectionMatrix * mv; }`,
    fragmentShader: `uniform vec3 uHaze; uniform vec2 uFogR; varying vec3 vC; varying float vD; void main() { vec3 c = vC; ${HAZE} gl_FragColor = vec4(c, 1.0); }` });
  const o = live(new THREE.Mesh(g, m)); o.name = 'flock'; return o;
}

/** Petals, leaves or confetti drifting down along the road from s0 to s1, within `reach` of the centreline and up to `H` high. */
export function flutter(k: CityKit, s0: number, s1: number, n: number, reach: number, H: number, size: number, cols: number[], glow = 1): THREE.Mesh {
  const g = new THREE.InstancedBufferGeometry(), q = new THREE.PlaneGeometry(1, 0.62), at: number[] = [], col: number[] = [], c = new THREE.Color(), r = k.rng; g.index = q.index; g.setAttribute('position', q.getAttribute('position'));
  for (let i = 0; i < n; i++) { const p = k.track.poseAt(s0 + r.next() * (s1 - s0), (r.next() * 2 - 1) * reach); at.push(p.x, r.next() * H, -p.y, r.next()); c.set(cols[Math.floor(r.next() * cols.length)]); col.push(c.r * glow, c.g * glow, c.b * glow); }
  g.setAttribute('aAt', new THREE.InstancedBufferAttribute(new Float32Array(at), 4)); g.setAttribute('aCol', new THREE.InstancedBufferAttribute(new Float32Array(col), 3)); g.instanceCount = n;
  const m = new THREE.ShaderMaterial({ side: THREE.DoubleSide, uniforms: { ...airU, uH: { value: H }, uS: { value: size } },
    vertexShader: `attribute vec4 aAt; attribute vec3 aCol; uniform float uT, uH, uS; varying vec3 vC; varying float vD;
      void main() { float t = uT + aAt.w * 90.0; vec3 o = aAt.xyz; o.y = mod(o.y - uT * (0.8 + aAt.w * 0.9), uH); o.x += sin(t * 0.8) * 1.6 + sin(t * 0.23) * 2.5; o.z += cos(t * 0.66) * 1.6;
        float a = t * (1.6 + aAt.w * 2.0), b = t * 1.1; vec3 p = position * uS * (0.7 + 0.6 * aAt.w); p = vec3(p.x, p.y * cos(a), p.y * sin(a)); p = vec3(p.x * cos(b) - p.z * sin(b), p.y, p.x * sin(b) + p.z * cos(b)); vC = aCol * (0.6 + 0.4 * abs(cos(a))); vec4 mv = viewMatrix * vec4(o + p, 1.0); vD = -mv.z; gl_Position = projectionMatrix * mv; }`,
    fragmentShader: `uniform vec3 uHaze; uniform vec2 uFogR; varying vec3 vC; varying float vD; void main() { vec3 c = vC; ${HAZE} gl_FragColor = vec4(c, 1.0); }` });
  const o = live(new THREE.Mesh(g, m)); o.name = 'flutter'; return o;
}

/** Fireworks over (x, z): shells burst one after another, bloom, hang and fall. */
export function fireworks(x: number, z: number, w: number, y: number): THREE.Points {
  const pos: number[] = [], a: number[] = [], shells = 9, per = 130;
  for (let s = 0; s < shells; s++) for (let i = 0; i < per; i++) { const u = 1 - 2 * (i + 0.5) / per, t = i * 2.39996, r = Math.sqrt(1 - u * u); pos.push(Math.cos(t) * r, u, Math.sin(t) * r); a.push(s / shells, ((i * 0.618) % 1)); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('aS', new THREE.Float32BufferAttribute(a, 2));
  const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { ...airU, uAt: { value: V(x, y, z) }, uW: { value: w } },
    vertexShader: `attribute vec2 aS; uniform float uT, uW; uniform vec3 uAt; varying vec3 vC; varying float vA; float h(float n) { return fract(sin(n * 91.7) * 4375.5); }
      void main() { float cyc = uT / 6.3 + aS.x, n = floor(cyc) + aS.x * 57.0, t = fract(cyc) * 6.3; float R = (55.0 + 45.0 * h(n + 3.0)) * (1.0 - exp(-t * 1.7)); vec3 c = uAt + vec3((h(n) - 0.5) * uW, (h(n + 1.0) - 0.4) * 90.0, (h(n + 2.0) - 0.5) * uW * 0.4);
        vec3 p = c + position * R * (0.86 + 0.14 * aS.y) - vec3(0.0, 5.0 * t * t * 0.55, 0.0); float k = h(n + 5.0); vC = k < 0.25 ? vec3(1.0, 0.72, 0.25) : k < 0.5 ? vec3(1.0, 0.25, 0.35) : k < 0.75 ? vec3(0.3, 0.75, 1.0) : vec3(0.4, 1.0, 0.45);
        vA = smoothstep(0.0, 0.08, t) * smoothstep(3.6, 1.0, t) * (0.6 + 0.4 * sin(uT * 30.0 + aS.y * 90.0)); vec4 mv = viewMatrix * vec4(p, 1.0); gl_PointSize = clamp(5200.0 / -mv.z, 3.0, 14.0); gl_Position = projectionMatrix * mv; if (vA < 0.01) gl_Position = vec4(2.0, 2.0, 2.0, 1.0); }`,
    fragmentShader: 'varying vec3 vC; varying float vA; void main() { vec2 q = gl_PointCoord * 2.0 - 1.0; float d = dot(q, q); if (d > 1.0) discard; gl_FragColor = vec4(mix(vC, vec3(1.0, 0.95, 0.85), smoothstep(0.10, 0.0, d)) * 1.5, vA * smoothstep(1.0, 0.35, d)); }' });
  const o = live(new THREE.Points(g, m)); o.name = 'fireworks'; o.renderOrder = 6; return o;
}

/** A golden dragon flying round (x, z): modelled straight, then bent along its path in the shader so the whole body swims. */
export function dragon(x: number, z: number, A: number, B: number, y: number, len: number, phase = 0, jadeBody = false): THREE.Mesh {
  const pos: number[] = [], nor: number[] = [], col: number[] = [];
  const add = (g: THREE.BufferGeometry, c: (p: THREE.Vector3, n: THREE.Vector3) => number[]) => { const t = g.index ? g.toNonIndexed() : g; t.computeVertexNormals(); const p = t.getAttribute('position'), n = t.getAttribute('normal'), a = V(0, 0, 0), b = V(0, 0, 0); for (let i = 0; i < p.count; i++) { a.fromBufferAttribute(p, i); b.fromBufferAttribute(n, i); pos.push(a.x, a.y, a.z); nor.push(b.x, b.y, b.z); col.push(...c(a, b)); } };
  const girth = (u: number) => 3.1 * Math.min(1, 0.55 + u * 5) * (1 - u) ** 0.55 + 0.25, gold = jadeBody ? [0.80, 0.09, 0.05] : [1.0, 0.58, 0.12], red = jadeBody ? [0.95, 0.52, 0.10] : [0.78, 0.07, 0.04], jade = jadeBody ? [1.0, 0.62, 0.15] : [0.05, 0.45, 0.33], cream = [1.0, 0.86, 0.55];
  // Body: x runs from 0 (neck) back to -len; overlapping scales in rows, pale plates under the belly.
  const rings = 170, seg = 18, p: number[] = [], id: number[] = []; for (let i = 0; i <= rings; i++) { const u = i / rings, R = girth(u); for (let j = 0; j <= seg; j++) { const a = (j / seg) * Math.PI * 2; p.push(-u * len, Math.cos(a) * R * 1.05, Math.sin(a) * R); } } for (let i = 0; i < rings; i++) for (let j = 0; j < seg; j++) { const a = i * (seg + 1) + j; id.push(a, a + 1, a + seg + 1, a + 1, a + seg + 2, a + seg + 1); }
  const body = new THREE.BufferGeometry(); body.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); body.setIndex(id); body.computeVertexNormals();
  { const bp = body.getAttribute('position'), bn = body.getAttribute('normal'); for (const i of id) { const u = -bp.getX(i) / len, a = Math.atan2(bp.getZ(i), bp.getY(i)), belly = Math.abs(a) > 2.3; const c = belly ? cream : gold; pos.push(bp.getX(i), bp.getY(i), bp.getZ(i)); nor.push(bn.getX(i), bn.getY(i), bn.getZ(i)); const t = belly ? 0 : Math.max(0, Math.cos(a)) ** 2 * 0.75 + u * 0.1; col.push(...c.map((v, q) => v * (1 - t) + red[q] * t)); } }
  // Flame-shaped fins down the back, a fan at the tail.
  for (let i = 0; i < 74; i++) { const u = 0.012 + i / 76, h = 1.5 + 2.2 * (1 - u), R = girth(u); add(new THREE.ConeGeometry(0.9, h, 4).scale(1, 1, 0.22).rotateZ(0.75).translate(-u * len - 0.5, R + h * 0.3, 0), (q) => (q.y > R + h * 0.35 ? [1, 0.5, 0.05] : jade)); }
  for (let i = -3; i <= 3; i++) add(new THREE.ConeGeometry(0.9, 11 - Math.abs(i) * 1.6, 4).scale(1, 1, 0.2).rotateZ(Math.PI / 2 + i * 0.2).translate(-len - 4, i * 1.1, 0), (q) => (q.x < -len - 6 ? [1, 0.5, 0.05] : red));
  // Head: skull, long snout, open jaw, teeth, eyes, stag horns, whiskers and a mane of flames.
  const shell = (a: number, b: number, c: number, X: number, Y: number, Z: number) => new THREE.SphereGeometry(1, 16, 12).scale(a, b, c).translate(X, Y, Z);
  add(shell(3.9, 2.7, 2.7, 1.6, 0.5, 0), (_q, n) => (n.y > 0.5 ? red : gold)); add(shell(4.2, 1.25, 1.75, 6.2, 0.6, 0), (_q, n) => (n.y > 0.45 ? red : gold)); add(shell(1.2, 0.95, 1.6, 9.7, 1.35, 0), () => red); add(shell(4.0, 0.62, 1.4, 5.2, -2.3, 0).rotateZ(-0.12), () => cream); add(shell(2.6, 0.25, 0.7, 5.6, -1.5, 0), () => [0.9, 0.1, 0.12]);
  for (const s of [-1, 1]) {
    add(shell(0.85, 0.85, 0.5, 3.4, 2.1, s * 1.75), () => [3, 2.6, 1.2]); add(shell(0.4, 0.45, 0.3, 3.85, 2.15, s * 2.1), () => [0.02, 0.02, 0.02]); add(shell(1.5, 0.45, 0.7, 3.0, 3.0, s * 1.6).rotateZ(0.06), () => jade);
    for (let i = 0; i < 6; i++) { add(new THREE.ConeGeometry(0.24, 1.1, 5).rotateX(Math.PI).translate(4.6 + i * 0.95, -0.75, s * 1.35), () => [1, 0.97, 0.85]); add(new THREE.ConeGeometry(0.2, 0.9, 5).translate(4.4 + i * 0.9, -1.75, s * 1.15), () => [1, 0.97, 0.85]); }
    const limb = (pts: THREE.Vector3[], r: number, c: number[]) => add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 18, r, 6), () => c);
    limb([V(0.6, 2.4, s * 1.2), V(-1.6, 5.2, s * 2.2), V(-5.2, 6.8, s * 2.9)], 0.42, cream); limb([V(-1.9, 5.3, s * 2.3), V(-1.3, 7.2, s * 3.1), V(-2.4, 8.8, s * 3.6)], 0.3, cream); limb([V(-3.6, 6.3, s * 2.6), V(-3.4, 8.0, s * 3.4)], 0.22, cream);
    limb([V(9.6, 0.9, s * 1.2), V(11.5, -0.4, s * 4), V(7, -2.4, s * 7), V(0, -1.2, s * 9)], 0.16, [1, 0.8, 0.3]);
    for (let i = 0; i < 11; i++) { const a = i / 10 * 2.7 - 0.3; add(new THREE.ConeGeometry(0.75, 5.2 + (i % 3) * 1.4, 4).scale(1, 1, 0.3).rotateZ(Math.PI / 2 - 0.1).translate(-3.4 - (i % 2), 0, 0).applyMatrix4(new THREE.Matrix4().makeRotationX(s * a).multiply(new THREE.Matrix4().makeTranslation(0, 2.7, 0))), (q) => (q.x < -4 ? [1, 0.5, 0.05] : red)); }
    for (const X of [-len * 0.17, -len * 0.52]) { limb([V(X, -1.6, s * 2), V(X + 2.6, -4.6, s * 4.4), V(X - 0.6, -7.2, s * 4.8)], 0.72, gold); for (let i = -1; i <= 2; i++) add(new THREE.ConeGeometry(0.3, 2.3, 5).rotateX(Math.PI).rotateZ(0.5 * i).translate(X - 0.6 + i * 0.75, -8.1, s * (4.8 + 0.25 * i)), () => [1, 0.97, 0.85]); }
  }
  add(new THREE.SphereGeometry(1.7, 20, 14).translate(17, -0.5, 0), () => [4.5, 3.2, 1.4]); // the pearl it chases
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  const L = Math.PI * 2 * Math.sqrt((A * A + B * B) / 2), m = new THREE.ShaderMaterial({ side: THREE.DoubleSide, uniforms: { ...airU, uAt: { value: V(x, y, z) }, uE: { value: new THREE.Vector3(A, B, L) } },
    vertexShader: `attribute vec3 color; uniform float uT; uniform vec3 uAt, uE; varying vec3 vC, vN, vW, vQ; varying float vD;
      vec3 way(float s) { float a = s / uE.z * 6.28318; float b = s * 0.052; return uAt + vec3(cos(a) * uE.x, sin(a * 3.0) * 13.0 + sin(b * 1.7) * 6.0, sin(a) * uE.y) + vec3(-sin(a), 0.0, cos(a)).zyx * vec3(1.0, 0.0, -1.0) * sin(b * 2.3) * 8.0; }
      void main() { float s = uT * 21.0 + position.x + ${(phase * Math.PI * 2 * Math.sqrt((A * A + B * B) / 2)).toFixed(1)}; vec3 o = way(s), d = normalize(way(s + 0.8) - way(s - 0.8)), r = normalize(cross(d, vec3(0.0, 1.0, 0.0))), u = cross(r, d); vec3 w = o + u * position.y + r * position.z; vN = normalize(d * normal.x + u * normal.y + r * normal.z); vW = w; vC = color; vQ = position; vec4 mv = viewMatrix * vec4(w, 1.0); vD = -mv.z; gl_Position = projectionMatrix * mv; }`,
    fragmentShader: `uniform vec3 uHaze, uSunC; uniform vec2 uFogR; varying vec3 vC, vN, vW, vQ; varying float vD;
      void main() { vec3 n = normalize(vN), v = normalize(cameraPosition - vW); if (dot(n, v) < 0.0) n = -n; vec3 c = vC; if (vQ.x < 0.0) { float an = atan(vQ.z, vQ.y), row = -vQ.x * 0.95; vec2 q = vec2(an * 4.2 + 0.5 * mod(floor(row), 2.0), fract(row)); float e = length(vec2(fract(q.x) - 0.5, q.y * 0.9)); c *= 0.45 + 0.8 * smoothstep(0.62, 0.3, e); }
        vec3 L = normalize(vec3(-0.55, 0.62, 0.55)); float k = max(dot(n, L), 0.0), sp = pow(max(dot(n, normalize(L + v)), 0.0), 40.0), rim = pow(1.0 - max(dot(n, v), 0.0), 3.0); c = c * (0.30 + 0.28 * n.y + 1.0 * k) + vec3(1.0, 0.85, 0.5) * sp * 0.9 + vec3(1.0, 0.6, 0.25) * rim * 0.25; if (vC.r > 2.0) c = vC; ${HAZE.replace('uFogR.y, vD)', 'uFogR.y * 1.5, vD)')} gl_FragColor = vec4(c, 1.0); }` });
  const o = live(new THREE.Mesh(g, m)); o.name = 'dragon'; return o;
}

/** The picture is stretched upwards, because from a car this low only the palace's foot would show. River water that mirrors `palace` (facing south, its front at z = zp, from x0 to x1 and `H` high): its picture is taken once, then found by bouncing each ray off the ripples. */
export function mirrorWater(palace: THREE.Object3D, zp: number, x0: number, x1: number, H: number): THREE.ShaderMaterial & { userData: { capture: (r: THREE.WebGLRenderer) => void } } {
  const rt = new THREE.WebGLRenderTarget(1024, 1024, { generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
  const m = new THREE.ShaderMaterial({ uniforms: { ...airU, uPic: { value: rt.texture }, uBox: { value: new THREE.Vector4(x0, x1, H, zp) } },
    vertexShader: 'varying vec3 vP; varying float vD; void main() { vec4 w = modelMatrix * vec4(position, 1.0); vP = w.xyz; vec4 mv = viewMatrix * w; vD = -mv.z; gl_Position = projectionMatrix * mv; }',
    fragmentShader: `uniform sampler2D uPic, uNoise; uniform vec4 uBox; uniform float uT; uniform vec3 uHaze, uSunC; uniform vec2 uFogR; varying vec3 vP; varying float vD;
      void main() { vec3 I = normalize(vP - cameraPosition); vec2 q = vP.xz; float a = texture2D(uNoise, q / vec2(34.0, 13.0) + uT * vec2(0.004, 0.007)).r + texture2D(uNoise, q / vec2(11.0, 5.0) - uT * vec2(0.008, 0.004)).g - 1.0, b = texture2D(uNoise, q / vec2(47.0, 19.0) - uT * 0.004).b - 0.5;
        vec3 R = vec3(I.x + a * 0.018, -I.y + abs(b) * 0.02, I.z); R.y = max(R.y, 0.001); R = normalize(R); vec3 sky = mix(uHaze, vec3(0.72, 0.60, 0.52), smoothstep(0.02, 0.22, R.y)) * 0.86; sky = mix(sky, vec3(0.24, 0.40, 0.52), smoothstep(0.12, 0.6, R.y)); sky *= vec3(0.70, 0.76, 0.82);
        float t = (uBox.w - vP.z) / R.z; vec3 h = vP + R * t; vec2 uv = vec2((h.x - uBox.x) / (uBox.y - uBox.x), h.y * 3.2 / uBox.z); vec3 c = sky; if (t > 0.0 && uv.x > 0.0 && uv.x < 1.0 && uv.y > 0.0 && uv.y < 1.0) { vec4 pic = texture2D(uPic, uv, 0.4); c = mix(c, pic.rgb / max(pic.a, 0.01), pic.a * 0.86); }
        float F = 0.30 + 0.58 * pow(1.0 - max(-I.y, 0.0), 4.0); c = mix(vec3(0.16, 0.20, 0.23), c, F) + uSunC * smoothstep(0.32, 0.5, a) * 0.05; float f = smoothstep(uFogR.x, uFogR.y, vD); gl_FragColor = vec4(mix(c, uHaze, f), 1.0); }` });
  let done = false;
  m.userData.capture = (r: THREE.WebGLRenderer) => {
    if (done) return; done = true;
    const sc = new THREE.Scene(), cam = new THREE.OrthographicCamera(x0, x1, H, 0, 1, 900); cam.position.set(0, 0, zp + 400); cam.updateMatrixWorld();
    const paint = new THREE.ShaderMaterial({ side: THREE.DoubleSide, vertexShader: 'varying vec3 vN; void main() { vN = normal; gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(position, 1.0); }', fragmentShader: 'varying vec3 vN; void main() { vec3 n = normalize(vN); float l = 0.62 + 0.30 * max(dot(n, normalize(vec3(-0.6, 0.45, 0.65))), 0.0) + 0.1 * n.y; gl_FragColor = vec4(vec3(1.0, 0.86, 0.83) * l, 1.0); }' });
    palace.updateMatrixWorld(true); palace.traverse((o) => { const s = o as THREE.Mesh; if (s.isMesh && s.geometry.getAttribute('normal')) { const c = new THREE.Mesh(s.geometry, paint); c.matrixAutoUpdate = false; c.matrix.copy(s.matrixWorld); sc.add(c); } });
    const old = r.getRenderTarget(), sh = r.shadowMap.autoUpdate, col = r.getClearColor(new THREE.Color()), al = r.getClearAlpha(); r.shadowMap.autoUpdate = false; r.setRenderTarget(rt); r.setClearColor(0, 0); r.clear(); r.render(sc, cam); r.setRenderTarget(old); r.setClearColor(col, al); r.shadowMap.autoUpdate = sh; paint.dispose();
  };
  return m as THREE.ShaderMaterial & { userData: { capture: (r: THREE.WebGLRenderer) => void } };
}

/** Rough a surface's points along its normals (for hand-shaped rock). */
export const rough = (x: number, y: number): number => vn(x, y) * 0.6 + vn(x * 2.7, y * 2.7) * 0.28 + vn(x * 7.1, y * 7.1) * 0.12;

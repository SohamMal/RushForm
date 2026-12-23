import * as THREE from 'three';
import type { CityKit, Frame } from './cityKit';
import { chainShaderPatch } from './shaderPatch';

/**
 * Lifelike nature and old stone for the India universe (visual only): rock with grass on every ledge, jungle trees with
 * real bark and leaves, grass, weathered masonry, falling water and mist. Carried over from the Sahyadri circuit, but for
 * a dry evening: everything is lit by the low sun, and nothing needs the monsoon mirror.
 */
type Rng = { next(): number };
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z), ss = (x: number, a: number, b: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/** Shared time, light and haze for the water and mist. */
export const airU = { uT: { value: 0 }, uNoise: { value: null as THREE.Texture | null }, uSunC: { value: new THREE.Color(1, 0.8, 0.6) }, uHaze: { value: new THREE.Color() }, uFogR: { value: new THREE.Vector2(200, 3000) } };
const live = <T extends THREE.Object3D>(o: T): T => { o.onBeforeRender = () => { airU.uT.value = performance.now() / 1000; }; return o; };
/** Scenery that never moves: work its place out once, not every frame. */
export function still<T extends THREE.Object3D>(g: T): T { const place = g.updateMatrixWorld.bind(g); let done = false; g.updateMatrixWorld = () => { if (!done) { done = true; place(true); } }; return g; }
export function setAir(sun: number, haze: number, near: number, far: number): void { airU.uNoise.value ??= noiseTexture(); airU.uSunC.value.set(sun); airU.uHaze.value.set(haze); airU.uFogR.value.set(near, far); }

/** Tileable noise: four independent fractal fields, each evened out to fill 0..1 around a mean of one half. */
function noiseTexture(): THREE.DataTexture {
  const n = 256, out = new Uint8Array(n * n * 4);
  let seed = 4711; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let ch = 0; ch < 4; ch++) {
    const f = new Float32Array(n * n);
    for (let o = 0, cells = 4, amp = 1; o < 6; o++, cells *= 2, amp *= 0.55) {
      const g = Float32Array.from({ length: cells * cells }, rnd), at = (i: number, j: number) => g[(j % cells) * cells + (i % cells)];
      for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
        const u = x / n * cells, v = y / n * cells, i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j, p = a * a * (3 - 2 * a), q = b * b * (3 - 2 * b);
        f[y * n + x] += amp * ((at(i, j) * (1 - p) + at(i + 1, j) * p) * (1 - q) + (at(i, j + 1) * (1 - p) + at(i + 1, j + 1) * p) * q);
      }
    }
    let mean = 0, dev = 0; for (const v of f) mean += v; mean /= f.length; for (const v of f) dev += (v - mean) ** 2; dev = Math.sqrt(dev / f.length);
    f.forEach((v, i) => { out[i * 4 + ch] = THREE.MathUtils.clamp(127.5 + (v - mean) / dev * 48, 0, 255); });
  }
  const t = new THREE.DataTexture(out, n, n);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true;
  return t;
}

function hash(i: number, j: number): number { let h = (Math.imul(i, 374761393) + Math.imul(j, 668265263)) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }
export function vn(x: number, z: number): number { const i = Math.floor(x), j = Math.floor(z), a = x - i, b = z - j, u = a * a * (3 - 2 * a), v = b * b * (3 - 2 * b), p = hash(i, j), q = hash(i + 1, j), r = hash(i, j + 1), s = hash(i + 1, j + 1); return p + (q - p) * u + (r - p) * v + (p - q - r + s) * u * v; }
export function fbm(x: number, z: number, o = 4): number { let s = 0, a = 0.5, t = 0; for (let i = 0; i < o; i++) { s += a * vn(x, z); t += a; const y = 0.8 * z * 2.03 - 0.6 * x * 2.03; x = 0.8 * x * 2.03 + 0.6 * z * 2.03 + 11.3; z = y; a *= 0.5; } return s / t; }
function paint(w: number, h: number, draw: (c: CanvasRenderingContext2D) => void, colour = true): THREE.CanvasTexture {
  const cv = document.createElement('canvas'); cv.width = w; cv.height = h; const c = cv.getContext('2d', { willReadFrequently: true }); if (c) draw(c);
  const t = new THREE.CanvasTexture(cv); if (colour) t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4; return t;
}
/** Normal map from a grey height picture. */
function bumps(src: THREE.CanvasTexture, k: number): THREE.CanvasTexture {
  const a = src.image as HTMLCanvasElement, w = a.width, h = a.height;
  return paint(w, h, (c) => {
    const s = a.getContext('2d', { willReadFrequently: true })?.getImageData(0, 0, w, h).data; if (!s) return;
    const o = c.createImageData(w, h), d = o.data, g = new Float32Array(w * h); for (let i = 0; i < g.length; i++) g[i] = (s[i * 4] + s[i * 4 + 1] + s[i * 4 + 2]) / 765;
    for (let y = 0; y < h; y++) {
      const row = y * w, up = ((y + h - 1) % h) * w, down = ((y + 1) % h) * w;
      for (let x = 0; x < w; x++) {
        const dx = (g[row + (x ? x - 1 : w - 1)] - g[row + (x + 1 < w ? x + 1 : 0)]) * k, dy = (g[down + x] - g[up + x]) * k, l = 127.5 / Math.sqrt(dx * dx + dy * dy + 1), i = (row + x) * 4;
        d[i] = 127.5 + dx * l; d[i + 1] = 127.5 + dy * l; d[i + 2] = 127.5 + l; d[i + 3] = 255;
      }
    }
    c.putImageData(o, 0, 0);
  }, false);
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

/** A coconut palm's head: long feathered leaves, the young ones upright, the old ones hanging, each folded along its spine. */
function palmHead(r: Rng): THREE.BufferGeometry {
  const pos: number[] = [], nor: number[] = [], uv: number[] = [], col: number[] = [], idx: number[] = [], N = 26, M = 7;
  for (let f = 0; f < N; f++) { const old = f / (N - 1), a = f * 2.4 + r.next() * 0.4, L = 0.86 + r.next() * 0.28, up0 = 1.25 - old * 1.65 + (r.next() - 0.5) * 0.25, bend = 1.15 + r.next() * 0.5 + old * 0.35, w = 0.125 + r.next() * 0.03, dx = Math.cos(a), dz = Math.sin(a), b = pos.length / 3; let d = 0, y = 0;
    for (let i = 0; i <= M; i++) { const t = i / M, e = up0 - bend * t * t; if (i) { d += Math.cos(e) * L / M; y += Math.sin(e) * L / M; } const W = w * Math.min(1, 0.35 + t * 3) * (1 - 0.35 * t), l = (0.34 + 0.62 * t) * (1 - 0.32 * old); for (const s of [-1, 0, 1]) { pos.push(dx * d - dz * W * s, y - Math.abs(s) * W * (0.55 + 0.5 * old), dz * d + dx * W * s); nor.push(-dz * s * 0.5 - dx * Math.sin(e) * 0.4, 0.85, dx * s * 0.5 - dz * Math.sin(e) * 0.4); uv.push((s + 1) / 2, t); col.push(l * (1 + 0.35 * old), l * (1 - 0.06 * old), l * 0.82); } if (i < M) for (const s of [0, 1]) { const k = b + i * 3 + s; idx.push(k, k + 1, k + 3, k + 1, k + 4, k + 3); } } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setIndex(idx); return g;
}

/** Grass and flower cards: light both faces alike, and take the black out of the cut edges. */
export function leafCard(sh: { fragmentShader: string }): void {
  sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\n normal = normalize(vNormal);')
    .replace('#include <map_fragment>', '#include <map_fragment>\n diffuseColor.rgb /= clamp(diffuseColor.a, 0.35, 1.0);').replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n totalEmissiveRadiance /= clamp(diffuseColor.a, 0.35, 1.0);');
}

/** Falling water draped over a line of points down a cliff: `path` from lip to pool, `w` metres wide, across `side`. */
export function fall(path: THREE.Vector3[], side: THREE.Vector3, w: number, seed: number): THREE.BufferGeometry {
  const pos: number[] = [], uv: number[] = [], idx: number[] = [], n = 6; let run = 0;
  path.forEach((p, i) => {
    if (i) run += p.distanceTo(path[i - 1]);
    const W = w * (0.8 + 0.75 * i / path.length);
    for (let j = 0; j <= n; j++) { const f = j / n - 0.5; pos.push(p.x + side.x * f * W, p.y, p.z + side.z * f * W); uv.push(j / n, run, w, seed); }
    if (i) for (let j = 0; j < n; j++) { const a = (i - 1) * (n + 1) + j; idx.push(a, a + n + 1, a + 1, a + 1, a + n + 1, a + n + 2); }
  });
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('aF', new THREE.Float32BufferAttribute(uv, 4)); g.setIndex(idx); return g;
}
export function fallMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: airU, transparent: true, depthWrite: false, side: THREE.DoubleSide,
    vertexShader: 'attribute vec4 aF; varying vec4 vF; varying vec3 vWp; void main() { vF = aF; vWp = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: /* glsl */ `varying vec4 vF; varying vec3 vWp; uniform sampler2D uNoise; uniform float uT; uniform vec3 uHaze, uSunC; uniform vec2 uFogR;
      void main() {
        float x = vF.x * vF.z, y = vF.y, s = vF.w; // long threads that speed up as they drop
        float a = texture2D(uNoise, vec2(x / 13.0 + s, y / 150.0 - uT * 0.16)).r, b = texture2D(uNoise, vec2(x / 4.7 - s, y / 62.0 - uT * 0.42)).g, k = texture2D(uNoise, vec2(x / 29.0 + s, y / 95.0 - uT * 0.24)).b;
        float rag = texture2D(uNoise, vec2(s, y / 73.0 - uT * 0.02)).g, split = texture2D(uNoise, vec2(x / 41.0 + s * 3.1, y / 700.0 + s)).r; // torn sides, and gaps where rock parts the water
        float edge = 1.0 - pow(min(1.0, abs(vF.x * 2.0 - 1.0) * (0.85 + rag * 0.75)), 1.6), body = edge * 0.80 - 0.18 + (a - 0.5) * 1.5 + (b - 0.5) * 1.0 + (split - 0.5) * 1.5 * smoothstep(8.0, 22.0, vF.z);
        float dist = length(cameraPosition - vWp); body += 0.42 * smoothstep(120.0, 480.0, dist) * edge; float al = smoothstep(0.16, 0.95, body) * smoothstep(0.0, 0.25, edge) * smoothstep(0.0, 9.0, y - 11.0 * texture2D(uNoise, vec2(x / 17.0 - s, s)).b * step(8.0, vF.z)); if (al < 0.02) discard;
        vec3 c = mix(vec3(0.20, 0.26, 0.31), vec3(0.90, 0.95, 1.0), clamp(0.42 + (a - 0.5) * 1.2 + (k - 0.5) * 1.5 + (b - 0.5) * 1.5, 0.0, 1.0)) * (0.46 + 0.26 * uSunC);
        c = mix(c, uHaze, smoothstep(uFogR.x, uFogR.y, dist));
        if (s < 0.0) al *= 0.72 * smoothstep(1.0, 0.0, y / 118.0); // blown upwards: thins to spray
        gl_FragColor = vec4(c, al * 0.96);
      }`,
  });
}

/** Drifting mist: camera-facing soft clouds. Each entry is x, y, z, width, height, strength. */
export function mist(at: number[][]): THREE.Mesh {
  const g = new THREE.InstancedBufferGeometry(), q = new THREE.PlaneGeometry(1, 1);
  g.index = q.index; g.setAttribute('position', q.getAttribute('position')); g.setAttribute('uv', q.getAttribute('uv'));
  g.setAttribute('aP', new THREE.InstancedBufferAttribute(new Float32Array(at.flatMap((a) => a.slice(0, 3))), 3)); g.setAttribute('aS', new THREE.InstancedBufferAttribute(new Float32Array(at.flatMap((a) => a.slice(3, 6))), 3)); g.instanceCount = at.length;
  const m = new THREE.ShaderMaterial({
    uniforms: airU, transparent: true, depthWrite: false,
    vertexShader: `attribute vec3 aP, aS; uniform float uT; varying vec2 vU; varying vec3 vI; varying float vDist;
      void main() { vU = uv; vI = vec3(aP.x * 0.013 + aP.z * 0.017, aS.z, aS.x / aS.y); vec3 c = aP; c.x += sin(uT * 0.05 + aP.z) * aS.x * 0.08; vec4 v = viewMatrix * vec4(c, 1.0); vDist = -v.z; vec3 up = mat3(viewMatrix) * vec3(0.0, 1.0, 0.0); v.xyz += vec3(1.0, 0.0, 0.0) * position.x * aS.x + up * position.y * aS.y; gl_Position = projectionMatrix * v; }`,
    fragmentShader: `varying vec2 vU; varying vec3 vI; varying float vDist; uniform sampler2D uNoise; uniform float uT; uniform vec3 uHaze, uSunC;
      void main() { vec2 p = vU * 2.0 - 1.0; float r = dot(p, p); if (r > 1.0) discard; vec2 q = vU * vec2(vI.z, 1.0) * 0.22 + vI.x;
        float n = texture2D(uNoise, q + uT * vec2(0.004, -0.003)).r * 0.6 + texture2D(uNoise, q * 2.3 - uT * vec2(0.006, 0.002)).g * 0.4;
        float a = pow(1.0 - r, 1.5) * smoothstep(0.28, 0.72, n) * vI.y * smoothstep(4.0, 60.0, vDist);
        gl_FragColor = vec4(mix(uHaze, vec3(0.86, 0.93, 1.0), 0.45) * (0.74 + 0.18 * uSunC), a); }`,
  });
  const o = new THREE.Mesh(g, m); o.name = 'mist'; o.frustumCulled = false; o.renderOrder = 5; return live(o);
}


/** Rock in weathered bands, grass and moss wherever it is flat enough to hold soil; all from slope and position, so no seams.
 *  With `vertex`, the mesh's own colours set the hue and only the detail is added. World-space geometry only. */
/** A country's rock and turf: rock colour range, grass colour range (linear). */
export interface RockLook { name: string; dark: number[]; light: number[]; low: number[]; high: number[]; /** Coloured layers in the rock. */ strata?: number[][]; /** How strongly lanterns at the foot light it. */ glow?: number; /** Dressed smooth by hand: less cracked and streaked (0-1). */ smooth?: number }
const gl3 = (v: number[]) => v.map((x) => x.toFixed(4)).join(', ');
export function rockMaterial(vertex = false, green = 1, look?: RockLook): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, vertexColors: vertex });
  chainShaderPatch(m, `real-rock-${vertex}-${green}-${look?.name ?? ''}`, (sh) => {
    sh.uniforms.uNoise = airU.uNoise;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\n varying vec3 vWp, vWn;').replace('#include <begin_vertex>', '#include <begin_vertex>\n vWp = position; vWn = normal;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
        varying vec3 vWp, vWn; uniform sampler2D uNoise; float gRock;
        vec4 tri(vec3 p, vec3 w) { return texture2D(uNoise, p.zy) * w.x + texture2D(uNoise, p.xz) * w.y + texture2D(uNoise, p.xy) * w.z; }`)
      .replace('#include <color_fragment>', `
        vec3 wn = normalize(vWn), w = pow(abs(wn), vec3(4.0)); w /= w.x + w.y + w.z; vec3 tall = vec3(1.0, 0.42, 1.0), wide = vec3(1.0, 2.2, 1.0);
        float dist = length(vViewPosition); vec4 a = tri(vWp / 97.0, w), a2 = tri(vWp.zyx * tall / 163.0 + 0.37, w), b = mix(tri(vWp * tall / 31.0 + (a.rgb - 0.5) * 0.35, w), a2, 0.55 * smoothstep(120.0, 420.0, dist)), c = mix(tri(vWp * wide / 9.0, w), tri(vWp.zyx * wide / 47.0, w), smoothstep(50.0, 220.0, dist)), e = mix(tri(vWp / 2.7, w), tri(vWp / 13.0, w), smoothstep(30.0, 160.0, dist));
        float slope = wn.y + (b.r - 0.5) * 0.36 + (c.g - 0.5) * 0.24; gRock = 1.0 - smoothstep(0.52, 0.68, slope);
        gRock *= 1.0 - 0.8 * smoothstep(0.58, 0.68, c.b * 0.55 + a.b * 0.45);
        float streak = smoothstep(0.52, 0.72, texture2D(uNoise, vec2((vWp.x + vWp.z * 0.7) / 71.0 + (a.g - 0.5) * 0.12, vWp.y / 430.0)).b * 0.7 + b.b * 0.3), crack = smoothstep(0.10, 0.0, abs(b.g - 0.5)) * 0.6 + smoothstep(0.07, 0.0, abs(c.r - 0.5)) * 0.4;
        ${vertex ? 'vec3 hue = vColor.rgb; float warm = 0.0;' : ''}
        vec3 rock = mix(vec3(0.075, 0.070, 0.066), vec3(0.34, 0.30, 0.25), clamp(a.r * 0.5 + (b.g - 0.5) * 0.9 + (c.r - 0.5) * 0.6 + 0.22, 0.0, 1.0));
        ${look ? `rock = mix(vec3(${gl3(look.dark)}), vec3(${gl3(look.light)}), clamp(a.r * 0.5 + (b.g - 0.5) * 0.9 + (c.r - 0.5) * 0.6 + 0.22, 0.0, 1.0));` : ''}
        ${look?.strata ? `{ float ly = vWp.y * 0.34 + (a.g - 0.5) * 2.4 + (b.r - 0.5) * 0.7, s1 = 0.5 + 0.5 * sin(ly), s2 = 0.5 + 0.5 * sin(ly * 2.7 + a.b * 6.0), s3 = 0.5 + 0.5 * sin(ly * 7.3 + b.g * 3.0); vec3 st = mix(vec3(${gl3(look.strata[0])}), vec3(${gl3(look.strata[1])}), s1); st = mix(st, vec3(${gl3(look.strata[2])}), s2 * 0.6); rock = mix(rock, st * (0.62 + 1.0 * dot(rock, vec3(0.7))) * (0.86 + 0.2 * s3), 0.88); }` : ''}
        ${look?.smooth ? `streak *= ${(1 - look.smooth).toFixed(2)}; crack *= ${(1 - look.smooth).toFixed(2)}; e.r = mix(e.r, 0.5, ${look.smooth.toFixed(2)}); gRock = 1.0;` : ''}
        ${vertex ? 'rock = mix(rock, hue * (0.55 + 1.1 * dot(rock, vec3(1.5))), 0.75);' : ''}
        rock *= (0.55 + 0.9 * e.r) * (1.0 - 0.55 * streak) * (1.0 - 0.55 * crack);
        vec3 grass = mix(vec3(0.030, 0.062, 0.014), vec3(0.150, 0.190, 0.042), clamp(a.g * 0.65 + (b.b - 0.5) * 0.7 + 0.12, 0.0, 1.0)) * (0.5 + 1.0 * e.b);
        ${look ? `grass = mix(vec3(${gl3(look.low)}), vec3(${gl3(look.high)}), clamp(a.g * 0.65 + (b.b - 0.5) * 0.7 + 0.12, 0.0, 1.0)) * (0.5 + 1.0 * e.b);` : ''}
        grass = mix(grass, ${look ? `vec3(${gl3(look.low)})` : 'vec3(0.016, 0.036, 0.012)'} * (0.5 + e.r), smoothstep(0.50, 0.60, c.a * 0.6 + b.a * 0.4) * 0.8);
        ${vertex ? 'grass = mix(grass, hue * (0.5 + 1.0 * e.b), smoothstep(0.0, 0.06, hue.r - hue.g));' : ''}
        diffuseColor.rgb = mix(rock * vec3(0.8, 1.0, 0.7), grass, ${green.toFixed(2)}); diffuseColor.rgb = mix(diffuseColor.rgb, rock, gRock);`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n roughnessFactor = mix(1.0, 0.86, gRock);')
      .replace('#include <emissivemap_fragment>', look?.glow ? `#include <emissivemap_fragment>\n { float g1 = texture2D(uNoise, (vWp.xz + vWp.y * 0.3) / 23.0).r; totalEmissiveRadiance += diffuseColor.rgb * vec3(1.0, 0.52, 0.20) * ${(look.glow * 1.6).toFixed(2)} * exp(-max(vWp.y, 0.0) / 13.0) * smoothstep(0.25, 0.75, g1 + 0.12); }` : '#include <emissivemap_fragment>')
      .replace('#include <normal_fragment_maps>', `
        { float hgt = (c.r * 0.9 + b.g * 2.0 - crack * 0.5) * mix(0.5, ${look?.strata ? '1.2' : '2.6'}, gRock) + e.r * 0.3; vec3 dpx = dFdx(-vViewPosition), dpy = dFdy(-vViewPosition), r1 = cross(dpy, normal), r2 = cross(normal, dpx); float det = dot(dpx, r1), far = 1.0 / (1.0 + length(vViewPosition) * 0.007);
          vec3 gr = sign(det) * (dFdx(hgt) * r1 + dFdy(hgt) * r2) * far; normal = normalize(abs(det) * normal - gr); }`);
  });
  return m;
}

/** Old masonry: courses of worn blocks (8 m a tile), stained by rain, with lichen and moss that follow the building, not the tile. */
export function masonry(seed: number, rgb: [number, number, number], rows: number, rubble = 0, age = 1): THREE.MeshStandardMaterial {
  let q = seed; const r: Rng = { next: () => ((q = (q * 16807) % 2147483647) / 2147483647) }, N = 512;
  const draw = (c: CanvasRenderingContext2D, grey: boolean) => { q = seed;
    c.fillStyle = grey ? '#000' : `rgb(${rgb[0] * 0.28 | 0},${rgb[1] * 0.26 | 0},${rgb[2] * 0.24 | 0})`; c.fillRect(0, 0, N, N); const h = N / rows;
    for (let j = 0; j < rows; j++) { const cuts = [0]; while (cuts[cuts.length - 1] < N - h * 1.2) cuts.push(cuts[cuts.length - 1] + h * (0.9 + r.next() * 1.5)); cuts[cuts.length - 1] = N;
      for (let i = 0; i + 1 < cuts.length; i++) { const x = cuts[i], w = cuts[i + 1] - x, v = 0.72 + 0.21 * (1 - Math.min(1, age)) * 1.1 + r.next() * 0.42 * (0.3 + 0.7 * Math.min(1, age)), t = r.next() * 0.1, y = j * h, g = 1 + rubble * r.next() * 3, k = 3 + rubble * h * 0.25;
        c.fillStyle = grey ? `rgb(${150 + v * 60 | 0},0,0)` : `rgb(${rgb[0] * (v + t) | 0},${rgb[1] * v | 0},${rgb[2] * (v - t) | 0})`; c.beginPath(); c.roundRect(x + g, y + g, w - 2 * g, h - 2 * g, k); c.fill();
        for (let n = 0; n < 22; n++) { const px = x + 3 + r.next() * (w - 8), py = y + 3 + r.next() * (h - 8), s = 1 + r.next() * 5, d = r.next(); c.fillStyle = grey ? `rgba(${d < 0.6 ? 60 : 255},0,0,0.22)` : d < 0.6 ? 'rgba(40,30,20,0.20)' : 'rgba(255,240,215,0.14)'; c.beginPath(); c.ellipse(px, py, s, s * 0.6, d * 6, 0, 7); c.fill(); } } } };
  const map = paint(N, N, (c) => draw(c, false)), hgt = paint(N, N, (c) => draw(c, true), false); map.anisotropy = 8;
  const m = new THREE.MeshStandardMaterial({ map, normalMap: bumps(hgt, 2.4), normalScale: new THREE.Vector2(1.1, 1.1), roughness: 0.95 });
  chainShaderPatch(m, `old-masonry-${age}`, (sh) => { sh.uniforms.uNoise = airU.uNoise;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\n varying vec3 vWp, vWn;').replace('#include <begin_vertex>', '#include <begin_vertex>\n vWp = position; vWn = normal;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\n varying vec3 vWp, vWn; uniform sampler2D uNoise;').replace('#include <map_fragment>', `#include <map_fragment>
      { vec2 h = vec2(vWp.x + vWp.z * 0.7, vWp.y); vec4 a = texture2D(uNoise, h / 41.0 + vWn.xz * 0.13), b = texture2D(uNoise, vec2(h.x / 7.0, h.y / 55.0)), c = texture2D(uNoise, (vWp.xz + vWp.y) / 5.3);
        diffuseColor.rgb *= mix(1.0, 0.66 + 0.68 * a.r, ${(0.35 + 0.65 * age).toFixed(2)}); diffuseColor.rgb *= 1.0 - ${(0.18 + 0.32 * age).toFixed(2)} * smoothstep(0.52, 0.78, b.g) * (1.0 - vWn.y);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(dot(diffuseColor.rgb, vec3(0.33))) * vec3(1.05, 1.05, 0.95), 0.6 * smoothstep(0.5, 0.7, a.b));
        float moss = smoothstep(0.60, 0.80, c.r * 0.6 + a.g * 0.4 + 0.22 * smoothstep(0.5, 0.9, vWn.y) + 0.12 * smoothstep(5.0, 0.0, vWp.y)); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.055, 0.080, 0.022) * (0.6 + c.g), moss * ${(0.55 * age).toFixed(2)}); }`); });
  return m;
}
/** A block whose masonry keeps one size; `taper` leans the walls in. */
export function block(w: number, h: number, d: number, taper = 0): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(w, h, d), a = g.getAttribute('uv'), p = g.getAttribute('position');
  for (let i = 0; i < 24; i++) { const [u, v] = i < 8 ? [d, h] : i < 16 ? [w, d] : [w, h]; a.setXY(i, a.getX(i) * u / 8, a.getY(i) * v / 8); if (taper && p.getY(i) > 0) p.setXYZ(i, p.getX(i) - Math.sign(p.getX(i)) * taper, p.getY(i), p.getZ(i) - Math.sign(p.getZ(i)) * taper); }
  g.computeVertexNormals(); return g;
}
/** A band following the road: `line` is [lateral, height] from the outside in or the ground up; hard edges between its faces. */
export function ribbon(k: CityKit, mat: THREE.Material, s0: number, s1: number, side: 1 | -1, line: [number, number][], rough = 0, step = 4): THREE.Mesh {
  const pos: number[] = [], uv: number[] = [], idx: number[] = [], n = Math.ceil((s1 - s0) / step); let run = 0;
  for (let q = 0; q + 1 < line.length; q++) { const b = pos.length / 3, len = Math.hypot(line[q + 1][0] - line[q][0], line[q + 1][1] - line[q][1]);
    for (let i = 0; i <= n; i++) { const s = s0 + (s1 - s0) * i / n; for (let e = 0; e < 2; e++) { const [lat, y] = line[q + e], p = k.track.poseAt(s, side * lat), j = y > 0.1 ? (vn(s / 3.1, lat * 0.2) - 0.5) * rough : 0; pos.push(p.x, y + j, -p.y); uv.push((s - s0) / 8, (run + e * len) / 8); }
      if (i) { const a = b + i * 2; if (side > 0) idx.push(a - 2, a, a - 1, a, a + 1, a - 1); else idx.push(a - 2, a - 1, a, a, a - 1, a + 1); } }
    run += len; }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
  mat.side = THREE.DoubleSide; const m = new THREE.Mesh(g, mat); m.castShadow = true; m.receiveShadow = true; return m;
}

/** Cloud-forest mountains after the granite spires of the Vilcabamba: sheer faces, green shoulders, deep gullies. */
export class Spires {
  look?: RockLook;
  private readonly pts: number[] = [];
  constructor(private readonly k: CityKit, readonly list: { x: number; z: number; r: number; h: number }[], private readonly flat: (x: number, z: number) => number) { for (let s = 0; s < k.track.length; s += 8) { const p = k.track.poseAt(s, 0); this.pts.push(p.x, -p.y); } }
  private road(x: number, z: number): number { let d = 1e9; const p = this.pts; for (let i = 0; i < p.length; i += 2) { const a = p[i] - x, b = p[i + 1] - z, e = a * a + b * b; if (e < d) d = e; } return Math.sqrt(d); }
  height(x: number, z: number): number {
    let v = 0; const w1 = fbm(x / 120 + 3, z / 120, 4) - 0.5, w2 = fbm(x / 34, z / 34 + 7, 3) - 0.5, gully = Math.abs(2 * vn(x / 30 + 5, z / 30) - 1);
    for (const p of this.list) { const q = Math.hypot(x - p.x, z - p.z) / p.r + 0.62 * w1 + 0.24 * w2 - 0.07 * gully; if (q > 1.7) continue; const tower = 1 - ss(q, 0.02, 0.60), skirt = 1 - ss(q, 0.25, 1.6); v = Math.max(v, p.h * (0.30 * skirt ** 1.25 + 0.70 * tower ** 0.85)); }
    v += Math.min(1, v / 50) * (16 * w2 + 9 * (gully - 0.4)); if (v < 0.3) return 0;
    return v * ss(this.road(x, z), this.k.B + 12, this.k.B + 90) * this.flat(x, z);
  }
  build(x0: number, z0: number, x1: number, z1: number, cell = 8): THREE.Group {
    const nx = Math.ceil((x1 - x0) / cell) + 1, nz = Math.ceil((z1 - z0) / cell) + 1, H = new Float32Array(nx * nz), g = new THREE.Group(), mat = rockMaterial(false, 1, this.look), T = 44, v = V(0, 0, 0);
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) H[j * nx + i] = this.height(x0 + i * cell, z0 + j * cell);
    const at = (i: number, j: number) => H[Math.min(nz - 1, Math.max(0, j)) * nx + Math.min(nx - 1, Math.max(0, i))];
    for (let tj = 0; tj < nz - 1; tj += T) for (let ti = 0; ti < nx - 1; ti += T) { const pos: number[] = [], nor: number[] = [], idx: number[] = [], id = new Map<number, number>();
      const vert = (i: number, j: number) => { const key = j * nx + i, had = id.get(key); if (had !== undefined) return had; v.set(at(i - 1, j) - at(i + 1, j), 2 * cell, at(i, j - 1) - at(i, j + 1)).normalize(); const h = H[key]; id.set(key, pos.length / 3); pos.push(x0 + i * cell, h - 0.6 * (1 - ss(h, 0, 2)), z0 + j * cell); nor.push(v.x, v.y, v.z); return pos.length / 3 - 1; };
      for (let j = tj; j < Math.min(nz - 1, tj + T); j++) for (let i = ti; i < Math.min(nx - 1, ti + T); i++) { if (Math.max(at(i, j), at(i + 1, j), at(i, j + 1), at(i + 1, j + 1)) < 0.05) continue; const a = vert(i, j), b = vert(i + 1, j), c = vert(i, j + 1), d = vert(i + 1, j + 1); if (Math.abs(at(i, j) - at(i + 1, j + 1)) < Math.abs(at(i + 1, j) - at(i, j + 1))) idx.push(a, c, d, a, d, b); else idx.push(a, c, b, b, c, d); }
      if (!idx.length) continue; const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); geo.setIndex(idx); const m = new THREE.Mesh(geo, mat); m.receiveShadow = true; m.name = 'spires'; g.add(m); }
    return g;
  }
}

/** Mesh of a rolled grid in world space; `ring` joins the last column to the first. */
function skin(rows: THREE.Vector3[][], mat: THREE.Material, ring = false): THREE.Mesh {
  const W = rows[0].length, pos = rows.flatMap((r) => r.flatMap((p) => [p.x, p.y, p.z])), idx: number[] = [];
  for (let i = 0; i + 1 < rows.length; i++) for (let j = 0; j < (ring ? W : W - 1); j++) { const a = i * W + j, b = i * W + ((j + 1) % W); idx.push(a, b, a + W, b, b + W, a + W); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals(); const m = new THREE.Mesh(g, mat); m.castShadow = true; m.receiveShadow = true; return m;
}
const bump3 = (p: THREE.Vector3, d: number) => (fbm(p.x / d + p.y / d * 0.6, p.z / d - p.y / d * 0.8, 4) + fbm(p.y / d * 1.1 + 9, (p.x + p.z) / d, 4)) - 1;

/** A natural rock arch over the road, with thin veils of water falling from both lips. */
export function rockArch(k: CityKit, s: number, tops: THREE.Vector4[], look?: RockLook): THREE.Group {
  const g = new THREE.Group(), p = k.track.poseAt(s, 0), f = k.at(p.x, -p.y, p.heading + Math.PI / 2), A = k.B + 17, H = 27, rows: THREE.Vector3[][] = [];
  for (let i = 0; i <= 64; i++) { const t = -0.12 + i / 64 * 1.24, th = Math.PI * t, cx = -Math.cos(th) * A, cy = Math.sin(th) * H, foot = 1 + 0.9 * ss(Math.abs(t - 0.5), 0.28, 0.62), row: THREE.Vector3[] = [], nx = -Math.cos(th) / A, ny = Math.sin(th) / H, l = Math.hypot(nx, ny);
    for (let j = 0; j < 36; j++) { const a = j / 36 * Math.PI * 2, out = Math.cos(a), R = out > 0 ? 13 * foot : 11, q = V(cx + nx / l * out * R, cy + ny / l * out * R, Math.sin(a) * 13 * (0.8 + 0.2 * foot)), wq = q.clone().applyMatrix4(f), b = bump3(wq, 17) * 13 + bump3(wq, 5) * 2.2, amp = out > 0 ? 1 : 0.35;
      q.x += nx / l * out * b * amp; q.y += ny / l * out * b * amp; q.z += Math.sin(a) * b * 0.8; if (Math.abs(q.x) < k.B + 1.6 && q.y < 12) q.x = Math.sign(q.x || 1) * (k.B + 1.6); row.push(q.applyMatrix4(f)); if (out > 0.75 && i > 8 && i < 56 && (i * 7 + j) % 4 === 0) tops.push(new THREE.Vector4(q.x, q.y + 0.6, q.z, 1.6 + ((i * 13 + j * 5) % 7) * 0.28)); }
    rows.push(row); }
  g.add(skin(rows, rockMaterial(false, 1, look), true));
  const fm = fallMaterial(), side = V(1, 0, 0).applyMatrix4(new THREE.Matrix4().extractRotation(f));
  for (const [x, w, z, sd] of [[-9.5, 9, 9.5, 0.7], [1, 8, 9.8, 2.3], [11, 7, 9.2, 4.1], [-4, 10, -9.5, 5.2], [9, 9, -9.8, 6.6]] as const) { const path: THREE.Vector3[] = []; for (let i = 0; i <= 14; i++) { const t = i / 14; path.push(V(x, 19 * (1 - t), z + Math.sign(z) * 1.6 * Math.sqrt(t)).applyMatrix4(f)); } const o = live(new THREE.Mesh(fall(path, side, w, sd), fm)); o.name = 'waterfall'; o.renderOrder = 2; g.add(o); }
  g.add(mist([-1, 1].flatMap((e) => [-12, 0, 12].map((x) => { const q = V(x, 2.2, e * 12).applyMatrix4(f); return [q.x, q.y, q.z, 22, 7, 0.34]; }))));
  return g;
}

/** A cliff beside the road with a great fall into a pool. */
export function crag(k: CityKit, s: number, lat: number, H: number, tops: THREE.Vector4[], look?: RockLook): THREE.Group {
  const g = new THREE.Group(), p = k.track.poseAt(s, lat), r = k.track.poseAt(s, 0), f = k.at(p.x, -p.y, Math.atan2(r.y - p.y, r.x - p.x) + Math.PI / 2), rows: THREE.Vector3[][] = [];
  const face = (x: number, y: number) => { const w = V(x, y, 0).applyMatrix4(f); return -12 - y * 0.16 + bump3(w, 34) * 26 + bump3(w, 8) * 5 - 9 * ss(Math.abs(x), 14, 3) - 0.004 * x * x; }, env = (x: number) => H * (1 - ss(Math.abs(x + 6), 34, 112)) * (0.86 + 0.34 * fbm(x / 26 + 4, 2.5, 3));
  for (let i = 0; i <= 80; i++) { const x = -116 + i * 2.9, row: THREE.Vector3[] = [], h = env(x); for (let j = 0; j <= 44; j++) { const t = j / 44; let y: number, z: number; if (t < 0.64) { y = h * t / 0.64 - 1; z = face(x, y); } else { const q = (t - 0.64) / 0.36; y = h * (1 - q ** 1.7) - 1 + 4 * (fbm(x / 13, q * 5) - 0.5) * (1 - q); z = face(x, h) - q * 74; } const v = V(x, y, z).applyMatrix4(f); row.push(v); if (h > 6 && j > 27 && j < 42 && (i * 5 + j * 3) % 3 === 0) tops.push(new THREE.Vector4(v.x, v.y + 1, v.z, 2.2 + ((i * 11 + j * 7) % 9) * 0.35)); } rows.push(row); }
  g.add(skin(rows, rockMaterial(false, 1, look)));
  const fm = fallMaterial(), side = V(1, 0, 0).applyMatrix4(new THREE.Matrix4().extractRotation(f));
  for (const [x, w, o, sd] of [[0, 15, 0, 1.1], [-3, 8, 2.2, 3.7], [17, 4, 0.8, 5.9], [-21, 3.4, 0.8, 8.3]] as const) { const path: THREE.Vector3[] = []; let z = -99; const h = env(x) - 0.4; for (let i = 0; i <= 30; i++) { const y = h * (1 - i / 30); z = Math.max(z + 0.12, face(x, y) + 1.4 + o); path.push(V(x, y, z).applyMatrix4(f)); } const m = live(new THREE.Mesh(fall(path, side, w, sd), fm)); m.name = 'waterfall'; m.renderOrder = 2; g.add(m); }
  const at = (x: number, y: number, z: number, w: number, h: number, a: number) => { const q = V(x, y, z).applyMatrix4(f); return [q.x, q.y, q.z, w, h, a]; };
  g.add(mist([at(0, 7, 6, 46, 22, 0.55), at(-14, 5, 12, 40, 14, 0.4), at(15, 5, 12, 40, 14, 0.4), at(0, 3, 30, 60, 9, 0.28), at(4, 3, 50, 60, 7, 0.18)]));
  return g;
}

/** Threads of water down a mountainside towards (tx, tz), draped over the ground. */
export function hillFalls(sp: Spires, tx: number, tz: number): THREE.Group {
  const g = new THREE.Group(), fm = fallMaterial(), fog: number[][] = [];
  sp.list.forEach((p, n) => { const a0 = Math.atan2(tz - p.z, tx - p.x); for (const [da, q0, q1, w] of [[0.42, 0.24, 0.66, 13], [-0.5, 0.30, 0.6, 6]] as const) { if ((n + (w > 8 ? 0 : 1)) % 3 === 2) continue; const a = a0 + da * (n % 2 ? 1 : -1), path: THREE.Vector3[] = []; for (let i = 0; i <= 40; i++) { const R = p.r * (q0 + (q1 - q0) * i / 40), b = a + 0.05 * Math.sin(i * 0.4 + n), x = p.x + Math.cos(b) * R, z = p.z + Math.sin(b) * R; path.push(V(x, Math.min(sp.height(x, z) + 2, i ? path[i - 1].y - 0.4 : 1e9), z)); }
      const o = live(new THREE.Mesh(fall(path, V(-Math.sin(a), 0, Math.cos(a)), w, n * 1.7 + w), fm)); o.name = 'waterfall'; o.renderOrder = 2; g.add(o); const e = path[40]; fog.push([e.x, e.y + 14, e.z, 110, 46, 0.5]); }
    fog.push([p.x + Math.cos(a0) * p.r * 0.8, p.h * 0.34, p.z + Math.sin(a0) * p.r * 0.8, 340, 44, 0.42], [p.x + Math.cos(a0 + 0.9) * p.r * 0.7, p.h * 0.55, p.z + Math.sin(a0 + 0.9) * p.r * 0.7, 260, 34, 0.32]); });
  g.add(mist(fog)); return g;
}

/** A sinkhole: a ragged ring of rock, high at the back where a thread of water falls into the pool. `back` is the angle of the high side. */
export function sinkhole(k: CityKit, x: number, z: number, r: number, back: number, tops: THREE.Vector4[]): THREE.Group {
  const g = new THREE.Group(), rows: THREE.Vector3[][] = [], rim = (a: number) => 1.6 + 17 * (0.5 + 0.5 * Math.cos(a - back)) ** 3 * (0.8 + 0.5 * vn(a * 3 + 9, 4)) + 1.6 * vn(a * 5, 2);
  for (let i = 0; i < 72; i++) { const a = i / 72 * Math.PI * 2, h = rim(a), row: THREE.Vector3[] = []; for (const [o, y] of [[-3.5, -0.03], [-2.6, 0.3], [-1.8, 0.62], [-1.2, 0.9], [0.4, 1], [3, 0.97], [6, 0.72], [9, 0.4], [13, -0.04]] as const) { const p = V(x + Math.cos(a) * (r + o * (o > 0 ? 0.6 + h / 26 : 1)), y * h, z + Math.sin(a) * (r + o * (o > 0 ? 0.6 + h / 26 : 1))), b = bump3(p, 7) * Math.min(3.4, h * 0.4); p.x += Math.cos(a) * b; p.z += Math.sin(a) * b; p.y += y > 0.5 ? b * 0.4 : 0; row.push(p); if (h > 5 && o >= 3 && o < 9 && i % 2) tops.push(new THREE.Vector4(p.x, p.y + 0.5, p.z, 1.5 + (i % 5) * 0.3)); } rows.push(row); }
  rows.push(rows[0]); g.add(skin(rows, rockMaterial()));
  const ux = Math.cos(back), uz = Math.sin(back), h = rim(back), fm = fallMaterial(); for (const [o, w, sd] of [[0, 6, 2.2], [6, 2.5, 5.1]] as const) { const path: THREE.Vector3[] = []; for (let i = 0; i <= 16; i++) { const t = i / 16, R = r - 1.5 - 3 * Math.sqrt(t); path.push(V(x + ux * R - uz * o, h * 0.97 * (1 - t) + 0.2, z + uz * R + ux * o)); } const m = live(new THREE.Mesh(fall(path, V(-uz, 0, ux), w, sd), fm)); m.name = 'waterfall'; m.renderOrder = 2; g.add(m); }
  g.add(mist([[x + ux * r * 0.6, 3, z + uz * r * 0.6, 22, 7, 0.35]])); return g;
}

/** How a tree grows: a spreading forest tree, a coconut palm, a flat-topped stone pine or a column of cypress. */
export type TreeKind = 'broad' | 'palm' | 'pine' | 'cypress';
export type Planting = { x: number; z: number; young: boolean; kind?: TreeKind };
/** A country's trees: leaf colour multiplier, height against a tall rainforest tree, and bark colour. */
export interface LeafLook { /** Paved ground: nothing grows at the foot. */ street?: boolean; tint: [number, number, number]; height: number; bark: number; /** Autumn: one of these per tree in place of `tint`. */ tints?: [number, number, number][] }
/** Jungle trees with bark, limbs and leaves at the given points, ferns at their feet, and `bushes` (x, y, z, radius) on the slopes. */
export function jungle(k: CityKit, trees: Planting[], bushes: THREE.Vector4[], height: (x: number, z: number) => number, look: LeafLook = { tint: [1, 1, 1], height: 1, bark: 0xffffff }): THREE.Group {
  const r = k.rng, out = new THREE.Group(), bk = bark(r), lf = leaves(r), fr = frond(r), up = V(0, 1, 0), q = new THREE.Quaternion(), col = new THREE.Color(), spin = () => q.setFromAxisAngle(up, r.next() * 6.283).clone(); out.name = 'jungle';
  const wood = new THREE.MeshStandardMaterial({ color: look.bark, map: bk, normalMap: bumps(bk, 2.6), normalScale: new THREE.Vector2(1.3, 1.3), roughness: 0.9, vertexColors: true });
  const sway = (m: THREE.Material, amp: number) => chainShaderPatch(m, `dry-leaf-${amp}`, (sh) => { sh.uniforms.uT = airU.uT; sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\n uniform float uT;').replace('#include <begin_vertex>', `#include <begin_vertex>\n { vec3 a = instanceMatrix[3].xyz; float w = sin(uT * 0.9 + a.x * 0.13 + a.z * 0.17) + 0.4 * sin(uT * 2.7 + a.x + position.x * 1.3); transformed.xz += w * ${amp.toFixed(3)} * (0.4 + abs(position.y)); }`); leafCard(sh); });
  const leafM = new THREE.MeshLambertMaterial({ map: lf, alphaTest: 0.42, side: THREE.DoubleSide, vertexColors: true, emissive: look.street ? 0x9a8a3a : 0x7d8a40, emissiveMap: lf, emissiveIntensity: look.street ? 0.42 : 0.13 }), fernM = new THREE.MeshLambertMaterial({ map: fr, alphaTest: 0.4, side: THREE.DoubleSide, vertexColors: true, emissive: 0x8a9a50, emissiveMap: fr, emissiveIntensity: 0.12 }); sway(leafM, 0.05); sway(fernM, 0.03);
  const trunks = [trunk(r, 0.5), trunk(r, 0.9), trunk(r, 0.3)], canopy = tuft(r, 11, 4.4, 1.15), crown = look.street ? fern(r) : palmHead(r), droop = look.street ? fern(r).scale(1, 0.45, 1) : crown, under = tuft(r, 8, 1.5, 0.9), ferns = fern(r), limb = new THREE.CylinderGeometry(0.35, 1, 1, 6, 1, true).translate(0, 0.5, 0); limb.setAttribute('color', new THREE.BufferAttribute(new Float32Array(limb.getAttribute('position').count * 3).fill(0.7), 3));
  type Put = (g: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number, rot: THREE.Quaternion, sx: number, sy: number) => void;
  const cells = <T>(list: T[], size: number, at: (t: T) => [number, number]) => { const c = new Map<string, T[]>(); for (const t of list) { const [x, z] = at(t), key = `${Math.floor(x / size)},${Math.floor(z / size)}`, l = c.get(key); if (l) l.push(t); else c.set(key, [t]); } return [...c.values()]; };
  const grow = new THREE.Matrix4().makeScale(1.32, 1.2, 1.32);
  const group = (O: THREE.Vector3, far: number, fill: (put: Put) => void) => { const lists = new Map<THREE.BufferGeometry, { m: THREE.Material; at: THREE.Matrix4[] }>(); fill((g, m, x, y, z, rot, sx, sy) => { let l = lists.get(g); if (!l) lists.set(g, (l = { m, at: [] })); l.at.push(new THREE.Matrix4().compose(V(x, y, z).sub(O), rot, V(sx, sy, sx))); });
    const near = new THREE.Group(), wide = new THREE.Group(); near.userData = wide.userData = { x: O.x, z: O.z }; const into = (to: THREE.Group, g: THREE.BufferGeometry, m: THREE.Material, at: THREE.Matrix4[]) => { const o = live(new THREE.InstancedMesh(g, m, at.length)); at.forEach((x, i) => { o.setMatrixAt(i, x); const b = 0.72 + ((i * 0.618) % 1) * 0.5; { const pick = look.tints, e = x.elements, t = m === wood ? [1, 1, 1] : pick ? pick[Math.floor(hash(Math.round((e[12] + to.userData.x) / 11), Math.round((e[14] + to.userData.z) / 11)) * pick.length)] : look.tint; o.setColorAt(i, col.setRGB(b * (0.94 + ((i * 0.37) % 1) * 0.2) * t[0], b * t[1], b * (0.8 + ((i * 0.73) % 1) * 0.2) * t[2])); } }); o.computeBoundingSphere(); o.castShadow = to === near && (g === canopy || m === wood); o.receiveShadow = to === near; to.add(o); };
    for (const [g, { m, at }] of lists) { into(near, g, m, at); if (g === ferns || g === under || g === limb) continue; const few = g === canopy ? at.filter((_, i) => i % 2 === 0).map((x) => x.clone().multiply(grow)) : at; if (few.length) into(wide, g, m, few); }
    const lod = new THREE.LOD(); lod.position.copy(O); lod.addLevel(near, 0); lod.addLevel(wide, 230); lod.addLevel(new THREE.Object3D(), far); out.add(lod); };
  for (const l of cells(trees, look.street ? 70 : 105, (t) => [t.x, t.z])) group(V(l[0].x, 0, l[0].z), 1000, (put) => { for (const { x, z, young, kind = 'broad' } of l) { const y = Math.max(0, height(x, z)), R = young ? 0.09 + r.next() * 0.07 : 0.24 + r.next() ** 2 * 0.5, H = (young ? 4 + r.next() * 6 : 13 + r.next() * 9 + R * 5) * (young ? Math.max(0.7, look.height) : look.height); if (kind === 'palm') { const h = (young ? 7 : 11) + r.next() * 7; put(trunks[2], wood, x, y - 0.2, z, spin(), 0.2 + r.next() * 0.06, h); if (look.street) { const n = look.street ? 5 : 3, big = look.street ? 1.25 : 1; for (let j = 0; j < n; j++) put(j < n - 2 ? crown : droop, fernM, x, y + h - 0.5 - j * 0.2, z, spin(), (3.6 + r.next() * 0.9) * big, 3.4 * big * (1 - j * 0.12)); } else { const w = 4.3 + r.next() * 0.9; put(crown, fernM, x, y + h - 0.35, z, spin(), w, w); } continue; }
      if (kind === 'pine') { const h = 13 + r.next() * 7, w = 4.2 + r.next() * 1.8; put(trunks[2], wood, x, y - 0.2, z, spin(), 0.34 + r.next() * 0.14, h); for (let j = 0; j < 6; j++) put(limb, wood, x, y + h * (0.72 + 0.03 * j), z, new THREE.Quaternion().setFromAxisAngle(up, j * 1.05 + r.next()).multiply(new THREE.Quaternion().setFromAxisAngle(V(1, 0, 0), 0.95)), 0.13, w * 0.95); for (let j = 0; j < 15; j++) { const a = j * 2.4, d = w * Math.sqrt((j + 0.4) / 15); put(canopy, leafM, x + Math.cos(a) * d, y + h * 0.985 - d * d * 0.035 + r.next() * 0.4, z + Math.sin(a) * d, spin(), 0.62 + r.next() * 0.2, 0.34); } continue; }
      if (kind === 'cypress') { const h = 9 + r.next() * 6; put(trunks[2], wood, x, y - 0.2, z, spin(), 0.16, h * 0.7); for (let j = 0; j < 15; j++) { const t = j / 14, w = 0.44 * (1 - t) ** 0.55 * (0.72 + 0.28 * Math.min(1, t * 6)) + 0.07; put(canopy, leafM, x, y + 0.7 + t * (h - 1), z, spin(), w, 0.5); } continue; }
      put(trunks[Math.floor(r.next() * 3)], wood, x, y - 0.2, z, spin(), R, H);
      if (!young) for (let j = 0; j < 4; j++) { const e = new THREE.Quaternion().setFromAxisAngle(up, r.next() * 6.283).multiply(new THREE.Quaternion().setFromAxisAngle(V(1, 0, 0), 0.6 + r.next() * 0.6)), b = R * (0.2 + r.next() * 0.16); put(limb, wood, x, y + H * (0.42 + r.next() * 0.4), z, e, b, 2.6 + R * 5); }
      const m = young ? 4 : 8 + Math.floor(R * 9); for (let j = 0; j < m; j++) { const a = r.next() * 6.283, d = r.next() * (young ? 1.3 : 2.8 + R * 5), q0 = young ? 0.4 + r.next() * 0.35 : 0.7 + r.next() * 0.65; put(canopy, leafM, x + Math.cos(a) * d, y + H * (0.56 + r.next() * 0.46), z + Math.sin(a) * d, spin(), q0, q0); }
      if (!look.street) for (let j = 0; j < 3; j++) { const a = r.next() * 6.283, d = 1 + r.next() * 4, X = x + Math.cos(a) * d, Z = z + Math.sin(a) * d, w = 0.7 + r.next() * 0.9; if (k.distance(X, Z) > k.B + 1.6) put(j ? under : ferns, j ? leafM : fernM, X, Math.max(0, height(X, Z)) + (j ? 0.5 * w : 0), Z, spin(), w, w); } } });
  for (const l of cells(bushes, 170, (b) => [b.x, b.z])) group(V(l[0].x, l[0].y, l[0].z), 1500, (put) => { for (const b of l) put(canopy, leafM, b.x, b.y, b.z, spin(), b.w / 3.6, b.w / 4); });
  return out;
}

/** Grass from s0 to s1: short turf inside the walls, long seeding grass behind, and `extra` tufts at world points (x, y, z, size). */
export function meadow(k: CityKit, s0: number, s1: number, open: (s: number, side: 1 | -1, lat: number) => boolean, extra: THREE.Vector4[], tone: [number, number, number] = [1, 1, 1]): THREE.Group {
  const r = k.rng, out = new THREE.Group(), half = k.track.def.width / 2; out.name = 'grass';
  const card = (n: number, lo: number, hi: number, bend: number, wide: number, extra: number, root = 1) => {
    const cv = document.createElement('canvas'); cv.width = 512; cv.height = 256; const c = cv.getContext('2d', { willReadFrequently: true });
    if (c) for (let i = 0; i < n; i++) {
      const x = 14 + r.next() * 484, h = lo + r.next() ** 1.3 * (hi - lo), b = (r.next() - 0.5) * bend, v = r.next(), back = i / n, w = wide * (0.7 + r.next() * 0.6);
      const f = c.createLinearGradient(0, 256, 0, 256 - h), l = 0.55 + back * 0.55; f.addColorStop(0, `rgb(${22 * root * l},${36 * root * l},${10 * root * l})`); f.addColorStop(0.45, `rgb(${58 * l},${96 * l},${22 * l})`); f.addColorStop(1, v < 0.06 ? `rgb(${172 * l},${156 * l},${92 * l})` : `rgb(${(92 + v * 48) * l},${(140 + v * 40) * l},${(34 + v * 22) * l})`);
      c.fillStyle = f; c.beginPath(); c.moveTo(x - w, 256); c.quadraticCurveTo(x - w * 0.3, 256 - h * 0.6, x + b, 256 - h); c.quadraticCurveTo(x + w * 0.9, 256 - h * 0.55, x + w, 256); c.fill();
      if (v < extra) { c.fillStyle = 'rgba(176,152,104,0.95)'; for (let j = 0; j < 9; j++) { c.beginPath(); c.ellipse(x + b * (1 - j * 0.03) + (j % 2 ? 2.2 : -2.2), 256 - h + j * 4.2, 1.5, 3.4, j % 2 ? 0.5 : -0.5, 0, 7); c.fill(); } }
    }
    const map = new THREE.CanvasTexture(cv); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 4;
    return map;
  };
  const material = (map: THREE.Texture, far: number, sway: number) => {
    const mat = new THREE.MeshLambertMaterial({ map, alphaTest: 0.36, side: THREE.DoubleSide, emissive: 0x9fbf5a, emissiveMap: map, emissiveIntensity: 0.06 });
    chainShaderPatch(mat, `monsoon-grass-${far}`, (sh) => { sh.uniforms.uT = airU.uT; sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\n uniform float uT;')
      .replace('#include <begin_vertex>', `vec3 transformed = position; vec3 gAt = (modelMatrix * instanceMatrix[3]).xyz; float fade = 1.0 - smoothstep(${(far * 0.62).toFixed(1)}, ${far.toFixed(1)}, distance(gAt.xz, cameraPosition.xz)); transformed.y *= fade;
        float gust = sin(uT * 1.7 + gAt.x * 0.09 + gAt.z * 0.13) * 0.6 + sin(uT * 3.9 + gAt.x * 0.6 + gAt.z * 0.31) * 0.28 + 0.45; transformed.x += gust * position.y * position.y * ${sway.toFixed(2)};`)
      .replace('#include <beginnormal_vertex>', 'vec3 objectNormal = vec3(0.0, 1.0, 0.0);'); leafCard(sh); });
    return mat;
  };
  const cross = (n: number, w: number) => { const pos: number[] = [], uv: number[] = [], nor: number[] = [], idx: number[] = []; for (let a = 0; a < n; a++) { const t = a * Math.PI / n, x = Math.cos(t) * w, z = Math.sin(t) * w, b = pos.length / 3; pos.push(-x, 0, -z, x, 0, z, x, 1, z, -x, 1, -z); uv.push(0, 0, 1, 0, 1, 1, 0, 1); for (let i = 0; i < 4; i++) nor.push(0, 1, 0); idx.push(b, b + 1, b + 2, b, b + 2, b + 3); } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setIndex(idx); return g; };
  const turf = material(card(260, 70, 225, 70, 3.0, 0, 2.3), 105, 0.05), tall = material(card(190, 90, 250, 110, 2.6, 0.13), 190, 0.3), low = cross(2, 0.42), high = cross(3, 0.95), q = new THREE.Quaternion(), up = V(0, 1, 0), tint = new THREE.Color();
  const kerbed = (s: number, side: 1 | -1) => (k.track.kerbMask[Math.round(s / k.track.segmentLength) % k.track.path.count] & (side > 0 ? 1 : 2)) !== 0;
  const add = (O: THREE.Vector3, list: THREE.Matrix4[], geo: THREE.BufferGeometry, mat: THREE.Material, far: number) => { if (!list.length) return; const m = live(new THREE.InstancedMesh(geo, mat, list.length)); list.forEach((x, i) => { m.setMatrixAt(i, x); const v = 0.72 + r.next() * 0.42; m.setColorAt(i, tint.setRGB(v * (1.15 + r.next() * 0.45) * tone[0], v * 1.12 * tone[1], v * (0.8 + r.next() * 0.3) * tone[2])); }); m.computeBoundingSphere(); m.receiveShadow = true; m.name = 'grass'; const lod = new THREE.LOD(); lod.position.copy(O); lod.addLevel(m, 0); lod.addLevel(new THREE.Object3D(), far); out.add(lod); };
  const tuftAt = (O: THREE.Vector3, x: number, y: number, z: number, w: number, h: number) => new THREE.Matrix4().compose(V(x - O.x, y - 0.02 - O.y, z - O.z), q.setFromAxisAngle(up, r.next() * 6.3), V(w, h, w));
  for (let c = s0; c < s1; c += 50) for (const side of [1, -1] as const) { const c0 = k.track.poseAt(c + 25, side * 10), O = V(c0.x, 0, -c0.y), a: THREE.Matrix4[] = [], b: THREE.Matrix4[] = [];
    for (let i = 0; i < 1150; i++) { const s = c + r.next() * 50, inner = half + (kerbed(s, side) ? 4.6 : 0.75), lat = inner + r.next() * (k.B - 0.35 - inner); if (!open(s, side, lat)) continue; const p = k.track.poseAt(s, side * lat); if (k.distance(p.x, -p.y) < inner - 0.2) continue; a.push(tuftAt(O, p.x, 0, -p.y, 0.75 + r.next() * 0.5, (0.10 + r.next() * 0.17) * (0.55 + 0.45 * Math.min(1, (lat - inner) / 1.2)) + (lat > k.B - 1.1 ? 0.14 : 0))); }
    for (let i = 0; i < 400; i++) { const s = c + r.next() * 50, lat = k.B + 0.9 + r.next() ** 1.5 * 24, h = 0.6 + r.next() ** 1.6 * 1.0; if (!open(s, side, lat)) continue; const p = k.track.poseAt(s, side * lat); if (k.distance(p.x, -p.y) < k.B + 0.7) continue; b.push(tuftAt(O, p.x, 0, -p.y, h * 1.15, h)); }
    add(O, a, low, turf, 135); add(O, b, high, tall, 225); }
  const cells = new Map<string, THREE.Vector4[]>(); for (const e of extra) { const key = `${Math.floor(e.x / 60)},${Math.floor(e.z / 60)}`, l = cells.get(key); if (l) l.push(e); else cells.set(key, [e]); }
  for (const l of cells.values()) { const O = V(l[0].x, l[0].y, l[0].z); add(O, l.map((e) => tuftAt(O, e.x, e.y, e.z, e.w * 1.15, e.w)), high, tall, 225); }
  return out;
}
export type { Frame };

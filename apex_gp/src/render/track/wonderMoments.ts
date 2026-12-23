import * as THREE from 'three';
import type { CityKit } from './cityKit';
import { seaMaterial } from './cityKit';
import { chainShaderPatch } from './shaderPatch';
import { archPath, pierced } from './indiaKit';

/**
 * The Seven Wonders "moments" (concept paintings, docs/india-concept/seven-wonders/dream): a sea of cloud round the
 * Great Wall, waterfalls and mist under Machu Picchu with a rainbow, a glowing cenote and fireflies at Chichén Itzá,
 * and lantern-lit Petra. Visual only; everything is cheap (unlit or few materials) for ordinary laptops.
 */

const clock = { value: 0 };
const tick = (): void => { clock.value = performance.now() / 1000; };

function hash2(i: number, j: number): number {
  let h = (Math.imul(i, 374761393) + Math.imul(j, 668265263)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
function vnoise(x: number, z: number): number {
  const i = Math.floor(x), j = Math.floor(z), fx = x - i, fz = z - j, u = fx * fx * (3 - 2 * fx), v = fz * fz * (3 - 2 * fz);
  const a = hash2(i, j), b = hash2(i + 1, j), c = hash2(i, j + 1), d = hash2(i + 1, j + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

/** A soft round dot, for mist, glows and fireflies. */
function softDot(): THREE.CanvasTexture {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d', { willReadFrequently: true });
  if (g) { const r = g.createRadialGradient(32, 32, 0, 32, 32, 32); r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(0.35, 'rgba(255,255,255,0.55)'); r.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = r; g.fillRect(0, 0, 64, 64); }
  return new THREE.CanvasTexture(c);
}

/** Road centreline points binned for fast "how far from the road, and at which s" lookups. */
class RoadIndex {
  private readonly bins = new Map<number, number[]>();
  /** Points of the road (every `step` m) whose s passes `keep`, in square bins `size` m across. */
  constructor(k: CityKit, keep: (s: number) => boolean, private readonly size: number, step = 4) {
    for (let s = 0; s < k.track.length; s += step) {
      if (!keep(s)) continue;
      const p = k.track.poseAt(s, 0), key = this.key(Math.floor(p.x / size), Math.floor(-p.y / size));
      (this.bins.get(key) ?? this.bins.set(key, []).get(key)!).push(p.x, -p.y);
    }
  }
  private key(i: number, j: number): number { return i * 8192 + j; }
  /** Distance to the nearest of those points, looking `rings` bins out (Infinity beyond). */
  near(x: number, z: number, rings = 1): number {
    const bx = Math.floor(x / this.size), bz = Math.floor(z / this.size);
    let d = Infinity;
    for (let i = -rings; i <= rings; i++) for (let j = -rings; j <= rings; j++) {
      const l = this.bins.get(this.key(bx + i, bz + j));
      if (l) for (let q = 0; q < l.length; q += 2) d = Math.min(d, (l[q] - x) ** 2 + (l[q + 1] - z) ** 2);
    }
    return Math.sqrt(d);
  }
}

/* ------------------------------------------------------------------ above the clouds */

/** Four painted cumulus puffs in a 2x2 atlas: round bumps lit from the upper left, lavender shade below. */
function cumulusAtlas(): THREE.CanvasTexture {
  // Four wisps: long thin streaks of mist, brighter along the top edge, fading out at every side.
  const S = 256, c = document.createElement('canvas'); c.width = c.height = 2 * S;
  const g = c.getContext('2d', { willReadFrequently: true });
  if (g) for (let v = 0; v < 4; v++) {
    const ox = (v % 2) * S, oy = Math.floor(v / 2) * S;
    g.save(); g.beginPath(); g.rect(ox, oy, S, S); g.clip();
    for (let b = 0; b < 16; b++) {
      const cx = ox + S * (0.18 + 0.64 * hash2(v, b)), cy = oy + S * (0.44 + 0.14 * (hash2(b, v) - 0.5)), rx = S * (0.16 + 0.2 * hash2(v + 9, b)), ry = rx * (0.12 + 0.08 * hash2(b, v + 3));
      g.save(); g.translate(cx, cy); g.scale(1, ry / rx);
      const gr = g.createRadialGradient(0, -rx * 0.25, 0, 0, 0, rx);
      gr.addColorStop(0, 'rgba(255,255,255,0.22)'); gr.addColorStop(0.5, 'rgba(236,242,250,0.11)'); gr.addColorStop(1, 'rgba(210,222,238,0)');
      g.fillStyle = gr; g.beginPath(); g.arc(0, 0, rx, 0, 7); g.fill(); g.restore();
    }
    g.restore();
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/**
 * A sea of cloud filling the land either side of the Great Wall (track s0..s1), level with the foot of the
 * parapets, so the wall and the peaks seem to ride above it. Unlit, coloured by the sunset; it heaves slowly.
 * Returns a test for "is this point under the clouds" (to keep trees out).
 */
export function cloudSea(k: CityKit, s0: number, s1: number, reach: number, avoid: (x: number, z: number) => boolean): (x: number, z: number) => boolean {
  const onWall = (s: number) => s > s0 && s < s1, wall = new RoadIndex(k, onWall, 200, 6), other = new RoadIndex(k, (s) => !onWall(s), 120), B = k.B, t0 = performance.now();
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  for (let s = s0; s <= s1; s += 20) { const p = k.track.poseAt(s, 0); x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); z0 = Math.min(z0, -p.y); z1 = Math.max(z1, -p.y); }
  x0 -= reach; x1 += reach; z0 -= reach; z1 += reach;
  const cell = 9, nx = Math.ceil((x1 - x0) / cell) + 1, nz = Math.ceil((z1 - z0) / cell) + 1, rings = Math.ceil(reach / 200) + 1;
  const E = new Float32Array(nx * nz);
  const cover = (x: number, z: number): number => {
    const dw = wall.near(x, z, rings);
    if (dw > reach) return 0;
    const dOther = other.near(x, z, 1);
    let e = THREE.MathUtils.smoothstep(dw, B + 1.5, B + 45) * (1 - THREE.MathUtils.smoothstep(dw, reach * 0.7, reach)) * THREE.MathUtils.smoothstep(dOther, B + 30, B + 180);
    if (e > 0 && avoid(x, z)) e = 0;
    return e;
  };
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) E[j * nx + i] = cover(x0 + i * cell, z0 + j * cell);
  const pos: number[] = [], col: number[] = [], idx: number[] = [], id = new Int32Array(nx * nz).fill(-1);
  // Heights first: round billows from layered noise, sharpened so they bulge, rising away from the wall.
  const Y = new Float32Array(nx * nz), P = new Float32Array(nx * nz);
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const n = j * nx + i, x = x0 + i * cell, z = z0 + j * cell;
    const b = 0.5 * vnoise(x / 46, z / 46) + 0.32 * vnoise(x / 19 + 7, z / 19 - 3) + 0.18 * vnoise(x / 8, z / 8);
    const puff = THREE.MathUtils.smoothstep(b, 0.3, 0.85) ** 1.4;
    P[n] = puff; Y[n] = -1.5 + E[n] * (1.2 + 2.6 * puff);
  }
  // Colour: lavender in the hollows, rose on the slopes, gold where the low sun (in the west) catches a billow.
  const lav = new THREE.Color(0x8fa6c2), pink = new THREE.Color(0xdfe8f0), gold = new THREE.Color(0xfff2dc), c = new THREE.Color(), sun = new THREE.Vector3(0.8, 0.45, -0.42).normalize(), nrm = new THREE.Vector3();
  const vert = (i: number, j: number): number => {
    const n = j * nx + i;
    if (id[n] >= 0) return id[n];
    const x = x0 + i * cell, z = z0 + j * cell, at = (a: number, b: number) => Y[Math.min(nz - 1, Math.max(0, b)) * nx + Math.min(nx - 1, Math.max(0, a))];
    nrm.set(at(i - 1, j) - at(i + 1, j), 2 * cell, at(i, j - 1) - at(i, j + 1)).normalize();
    const lit = THREE.MathUtils.clamp(nrm.dot(sun) * 3.2 + 0.25, 0, 1), top = P[n];
    c.copy(lav).lerp(pink, THREE.MathUtils.clamp(0.3 + top * 0.5, 0, 1)).lerp(gold, lit * 0.2);
    c.multiplyScalar((0.85 + 0.25 * lit) * 0.8);
    id[n] = pos.length / 3; pos.push(x, Y[n], z); col.push(c.r, c.g, c.b);
    return id[n];
  };
  for (let j = 0; j + 1 < nz; j++) for (let i = 0; i + 1 < nx; i++) {
    const n = j * nx + i;
    if (Math.max(E[n], E[n + 1], E[n + nx], E[n + nx + 1]) <= 0) continue;
    const a = vert(i, j), b = vert(i + 1, j), cc = vert(i, j + 1), d = vert(i + 1, j + 1);
    idx.push(a, cc, b, b, cc, d);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setIndex(idx);
  g.computeVertexNormals();
  const m = new THREE.MeshBasicMaterial({ vertexColors: true });
  chainShaderPatch(m, 'cloud-sea', (sh) => {
    sh.uniforms.uTime = clock;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform float uTime;').replace('#include <begin_vertex>', `#include <begin_vertex>
      transformed.y += smoothstep(-0.9, 1.5, position.y) * 0.6 * sin(uTime * 0.35 + position.x * 0.013 + position.z * 0.017);`);
    // Brighter on the crests, soft and glowing.
    sh.fragmentShader = sh.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\n diffuseColor.rgb *= 1.0;');
  });
  const mesh = new THREE.Mesh(g, m);
  mesh.name = 'cloud sea'; mesh.onBeforeRender = tick;
  console.info(`cloud sea ${nx}x${nz} in ${(performance.now() - t0).toFixed(0)} ms, ${idx.length / 3} tris`);
  k.group.add(mesh);
  // Painted cumulus puffs on the billows: lit gold-pink on top, lavender underneath, soft edges.
  const wp: number[] = [], ws: number[] = [];
  for (let q = 0; q < 20000 && ws.length < 1000; q++) {
    const i = Math.floor(hash2(q, 1) * nx), j = Math.floor(hash2(q, 2) * nz), n = j * nx + i;
    if (E[n] < 0.3) continue;
    wp.push(x0 + i * cell + (hash2(q, 4) - 0.5) * cell, Y[n] + 1 + hash2(q, 8) * 6, z0 + j * cell + (hash2(q, 5) - 0.5) * cell);
    ws.push(Math.floor(hash2(q, 6) * 4) + Math.round(40 + 60 * hash2(q, 7) * E[n]) * 10);
  }
  const wg = new THREE.BufferGeometry(); wg.setAttribute('position', new THREE.Float32BufferAttribute(wp, 3)); wg.setAttribute('aInfo', new THREE.Float32BufferAttribute(ws, 1));
  const fogColor = { value: new THREE.Color(0xe8b8a0) }, fogRange = { value: new THREE.Vector2(300, 3800) };
  const pm = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: { uMap: { value: cumulusAtlas() }, uTime: clock, uFogColor: fogColor, uFog: fogRange, uScale: { value: 900 } },
    vertexShader: `attribute float aInfo; uniform float uTime; uniform float uScale; varying float vV; varying float vFog; varying float vFade;
      void main(){ float v = mod(aInfo, 10.0); float size = floor(aInfo / 10.0); vV = v;
        float h = fract(sin(dot(position.xz, vec2(12.9898, 78.233))) * 43758.5); float ph = fract(uTime * 0.012 + h); vec3 p = position; p.x += (ph - 0.5) * 90.0; p.z += (ph - 0.5) * 25.0; vFade = sin(ph * 3.14159);
        vec4 mv = modelViewMatrix * vec4(p, 1.0); float d = -mv.z; vFog = smoothstep(0.0, 1.0, (d - 0.0) / 1.0);
        gl_PointSize = clamp(size * uScale / d, 1.0, 320.0); gl_Position = projectionMatrix * mv; vFog = d; }`,
    fragmentShader: `uniform sampler2D uMap; uniform vec3 uFogColor; uniform vec2 uFog; varying float vV; varying float vFog; varying float vFade;
      void main(){ vec2 uv = gl_PointCoord * 0.5 + vec2(mod(vV, 2.0), floor(vV / 2.0)) * 0.5; uv.y = 1.0 - uv.y; vec4 c = texture2D(uMap, vec2(uv.x, uv.y));
        if (c.a * vFade < 0.05) discard; float f = smoothstep(uFog.x, uFog.y, vFog); gl_FragColor = vec4(mix(c.rgb, uFogColor, f * 0.85), c.a * vFade);
        #include <colorspace_fragment>
      }`,
  });
  const puffs = new THREE.Points(wg, pm); puffs.name = 'cloud puffs'; puffs.frustumCulled = false;
  puffs.onBeforeRender = (r, scene, cam) => { tick(); const f = scene.fog as THREE.Fog | null; if (f) { fogColor.value.copy(f.color); fogRange.value.set(f.near, f.far); } pm.uniforms.uScale.value = r.getDrawingBufferSize(new THREE.Vector2()).y / (2 * Math.tan(((cam as THREE.PerspectiveCamera).fov * Math.PI) / 360)); };
  k.group.add(puffs);
  // Wisps rolling over the wall and across the road towards the oncoming car: each drifts back along the lap
  // (against the direction of travel) and a little sideways, fading in and out, so you drive into them.
  const rp: number[] = [], rd: number[] = [], ri: number[] = [];
  for (let q = 0; q < 300; q++) {
    const s = s0 + 40 + hash2(q, 51) * (s1 - s0 - 80), lat = (hash2(q, 52) - 0.5) * 2 * (B + 22), p = k.track.poseAt(s, lat);
    rp.push(p.x, 0.4 + hash2(q, 53) * 2.4, -p.y);
    const side = (hash2(q, 54) - 0.5) * 0.5; // a little drift across the road
    rd.push(-Math.cos(p.heading) - Math.sin(p.heading) * side, Math.sin(p.heading) - Math.cos(p.heading) * side);
    ri.push(Math.floor(hash2(q, 55) * 4) + Math.round(14 + 22 * hash2(q, 56)) * 10);
  }
  const rg = new THREE.BufferGeometry(); rg.setAttribute('position', new THREE.Float32BufferAttribute(rp, 3)); rg.setAttribute('aDir', new THREE.Float32BufferAttribute(rd, 2)); rg.setAttribute('aInfo', new THREE.Float32BufferAttribute(ri, 1));
  const rm = pm.clone(); rm.uniforms = { ...pm.uniforms };
  rm.vertexShader = rm.vertexShader.replace('attribute float aInfo;', 'attribute float aInfo; attribute vec2 aDir;')
    .replace(/vec3 p = position;[^;]*;[^;]*;/, 'vec3 p = position; p.xz += aDir * (ph - 0.5) * 70.0;')
    .replace('fract(uTime * 0.012 + h)', 'fract(uTime * 0.05 + h)');
  const roadMist = new THREE.Points(rg, rm); roadMist.name = 'road mist'; roadMist.frustumCulled = false; k.group.add(roadMist);
  return (x, z) => {
    const i = Math.round((x - x0) / cell), j = Math.round((z - z0) / cell);
    return i >= 0 && j >= 0 && i < nx && j < nz && E[j * nx + i] > 0.05;
  };
}

/* ------------------------------------------------------------------ water: falls, mist, pools */

let fallTexture: THREE.CanvasTexture | null = null;
function fallTex(): THREE.CanvasTexture {
  if (fallTexture) return fallTexture;
  const c = document.createElement('canvas'); c.width = 64; c.height = 256;
  const g = c.getContext('2d', { willReadFrequently: true });
  if (g) {
    g.clearRect(0, 0, 64, 256);
    for (let i = 0; i < 70; i++) { const x = hash2(i, 9) * 64, w = 1 + hash2(i, 8) * 4, y = hash2(i, 7) * 256, l = 40 + hash2(i, 6) * 160, a = 0.35 + hash2(i, 5) * 0.6; const gr = g.createLinearGradient(0, y, 0, y + l); gr.addColorStop(0, 'rgba(255,255,255,0)'); gr.addColorStop(0.5, `rgba(255,255,255,${a})`); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(x, y, w, l); g.fillRect(x, y - 256, w, l); }
  }
  fallTexture = new THREE.CanvasTexture(c); fallTexture.wrapS = fallTexture.wrapT = THREE.RepeatWrapping;
  return fallTexture;
}

/**
 * A waterfall pouring down a slope from (xa, za) to (xb, zb), lying on the ground given by `ground`, `w` wide,
 * with white water streaming down and a plume of mist at the foot.
 */
export function waterfall(k: CityKit, ground: (x: number, z: number) => number, xa: number, za: number, xb: number, zb: number, w: number, tint = 0xf2fbff): void {
  const n = 30, dx = xb - xa, dz = zb - za, L = Math.hypot(dx, dz), px = -dz / L, pz = dx / L, pos: number[] = [], uv: number[] = [], idx: number[] = [];
  let run = 0, prev: THREE.Vector3 | null = null;
  for (let i = 0; i <= n; i++) {
    const t = i / n, x = xa + dx * t, z = za + dz * t, y = ground(x, z) + 1.8, ww = w * (0.55 + 0.45 * t);
    const here = new THREE.Vector3(x, y, z); if (prev) run += here.distanceTo(prev); prev = here;
    pos.push(x - px * ww / 2, y, z - pz * ww / 2, x + px * ww / 2, y, z + pz * ww / 2); uv.push(0, run / 30, 1, run / 30);
    if (i < n) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx);
  const tex = fallTex();
  const m = new THREE.MeshBasicMaterial({ map: tex, color: tint, transparent: true, opacity: 0.95, depthWrite: false, side: THREE.DoubleSide });
  const body = new THREE.MeshBasicMaterial({ color: 0xbcd8e4, transparent: true, opacity: 0.55, depthWrite: false, side: THREE.DoubleSide });
  const under = new THREE.Mesh(g, body); under.renderOrder = 1; k.group.add(under);
  const mesh = new THREE.Mesh(g, m); mesh.renderOrder = 2; mesh.name = 'waterfall';
  mesh.onBeforeRender = () => { tex.offset.y = (performance.now() / 1000) * 0.9; };
  k.group.add(mesh);
  mist(k, xb, ground(xb, zb) + 6, zb, w * 2.2, 5);
}

/** A sheet of falling water w wide and h tall, standing in frame f (x across, y up), its face at z. */
function fallSheet(k: CityKit, f: THREE.Matrix4, w: number, h: number, z: number, speed = 1.1, thin = 1): void {
  const g = new THREE.PlaneGeometry(w, h, 1, 1).translate(0, h / 2, z), uv = g.getAttribute('uv');
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * (w / 12), uv.getY(i) * (h / 30));
  g.applyMatrix4(f);
  const tex = fallTex();
  const body = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: 0xbcd8e4, transparent: true, opacity: 0.4 * thin, depthWrite: false, side: THREE.DoubleSide }));
  const face = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ map: tex, color: 0xf2fbff, transparent: true, opacity: 0.9 * Math.sqrt(thin), depthWrite: false, side: THREE.DoubleSide }));
  body.renderOrder = 1; face.renderOrder = 2; face.name = 'waterfall';
  face.onBeforeRender = () => { tex.offset.y = (performance.now() / 1000) * speed; };
  k.group.add(body, face);
}

/** A very soft round haze, no visible edge or core, so overlapping puffs melt into one cloud of spray. */
function hazeDot(): THREE.CanvasTexture {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d', { willReadFrequently: true });
  if (g) { const r = g.createRadialGradient(32, 32, 0, 32, 32, 32); for (let i = 0; i <= 8; i++) { const t = i / 8; r.addColorStop(t, `rgba(255,255,255,${(0.5 * Math.exp(-t * t * 4.5)) * (1 - t)})`); } g.fillStyle = r; g.fillRect(0, 0, 64, 64); }
  return new THREE.CanvasTexture(c);
}

/** Spray: soft white puffs drifting from (x, z) along (dx, dz), rising and fading, over r metres. */
function spray(k: CityKit, x: number, z: number, dx: number, dz: number, r: number, n: number, y0 = 0.5): void {
  const pos: number[] = [], seed: number[] = [];
  for (let i = 0; i < n; i++) { pos.push(x + (hash2(i, 61) - 0.5) * r * 0.6, y0, z + (hash2(i, 62) - 0.5) * r * 0.6); seed.push(hash2(i, 63)); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('aSeed', new THREE.Float32BufferAttribute(seed, 1));
  const m = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, uniforms: { uMap: { value: hazeDot() }, uTime: clock, uDir: { value: new THREE.Vector2(dx, dz).normalize().multiplyScalar(r) } },
    vertexShader: `attribute float aSeed; uniform float uTime; uniform vec2 uDir; varying float vA;
      void main(){ float ph = fract(uTime * 0.18 + aSeed); vec3 p = position; p.xz += uDir * ph; p.y += ph * 9.0 * (0.5 + aSeed);
        vA = sin(ph * 3.14159) * 0.3; vec4 mv = modelViewMatrix * vec4(p, 1.0); gl_PointSize = clamp((9.0 + 18.0 * ph) * 500.0 / -mv.z, 1.0, 420.0); gl_Position = projectionMatrix * mv; }`,
    fragmentShader: `uniform sampler2D uMap; varying float vA; void main(){ vec4 c = texture2D(uMap, gl_PointCoord); if (c.a * vA < 0.03) discard; gl_FragColor = vec4(vec3(0.97, 0.99, 1.0), c.a * vA); }`,
  });
  const pts = new THREE.Points(g, m); pts.name = 'spray'; pts.frustumCulled = false; pts.onBeforeRender = () => { clock.value = performance.now() / 1000; }; k.group.add(pts);
}

/** Through the falls: a mossy rock arch across the road at s, water pouring off its lip as a curtain the cars drive through. */
export function fallArch(k: CityKit, s: number): void {
  const B = k.B, p = k.track.poseAt(s, 0), f = k.at(p.x, -p.y, p.heading + Math.PI / 2), H = 14, W = 2 * B + 40;
  const rock = k.paint(0x5a5650, 0.95), moss = k.paint(0x3f6a34, 0.95), dark = k.paint(0x3a3834, 0.95);
  k.put(rock, pierced(W, H + 10, 16, [archPath(0, 2 * B + 2, H, 0.15)]), f, 0, -0.4, 0);
  for (let i = 0; i < 26; i++) { const x = (hash2(i, 71) - 0.5) * W, y = H + 6 + hash2(i, 72) * 9, z = (hash2(i, 73) - 0.5) * 18; k.put(i % 3 ? moss : dark, boulder(i + 100).scale(5 + hash2(i, 74) * 6, 3 + hash2(i, 75) * 4, 4 + hash2(i, 76) * 4), f, x, y, z); }
  for (const side of [-1, 1]) for (let i = 0; i < 8; i++) k.put(i % 2 ? moss : rock, boulder(i + 130 + side).scale(6 + hash2(i, side + 77) * 5, 8 + hash2(i, 78) * 10, 7), f, side * (B + 14 + hash2(i, 79) * 12), 3 + hash2(i, 80) * 6, (hash2(i, 81) - 0.5) * 16);
  // The curtain: across the whole opening, from the lip down to the road, both faces of the arch.
  fallSheet(k, f, 2 * B + 2, H + 0.2, 8.2, 1.3, 0.35);
  fallSheet(k, f, 2 * B + 2, H + 0.2, -8.2, 1.3, 0.35);
  const dir = new THREE.Vector3(0, 0, 1).applyMatrix4(new THREE.Matrix4().extractRotation(f));
  for (const e of [-1, 1]) spray(k, p.x + dir.x * e * 9, -p.y + dir.z * e * 9, dir.x * e, dir.z * e, 26, 40);
  mist(k, p.x, 2, -p.y, 2 * B, 4, 0xffffff, 0.2);
}

/** Beside the plunge: a cliff right beside the road at (s, lat) with a great fall thundering into a pool,
 *  its spray rolling across the road and a rainbow standing in it. */
export function plunge(k: CityKit, s: number, lat: number, H: number): void {
  const p = k.track.poseAt(s, lat), r = k.track.poseAt(s, 0), face = Math.atan2(-((-r.y) - (-p.y)), r.x - p.x); // turned to face the road
  const f = k.at(p.x, -p.y, face + Math.PI / 2), rock = k.paint(0x4c4a46, 0.95), moss = k.paint(0x3a6a32, 0.95), wet = k.paint(0x2e2e30, 0.6);
  // The cliff: a wall of boulders, mossy at the edges, the fall in a dark wet notch in the middle.
  for (let i = 0; i < 40; i++) { const x = (hash2(i, 91) - 0.5) * 140, y = hash2(i, 92) * H, z = -14 - hash2(i, 93) * 16; const m = Math.abs(x) < 14 ? wet : i % 3 ? rock : moss; k.put(m, boulder(i + 200).scale(14 + hash2(i, 94) * 12, 12 + hash2(i, 95) * 14, 10), f, x, y, z); }
  k.put(rock, new THREE.BoxGeometry(160, H, 20), f, 0, H / 2 - 2, -32);
  fallSheet(k, f, 36, H + 4, -6, 1.6);
  fallSheet(k, f, 18, H + 4, -4, 2.1);
  // The pool at the foot, churned white, and the spray thrown towards and across the road.
  const pool = new THREE.Mesh(new THREE.CircleGeometry(22, 24).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x6ab8c8, roughness: 0.15, metalness: 0.1, emissive: 0x1a4a58 }));
  pool.position.set(p.x, 0.05, -p.y); k.group.add(pool);
  const dx = r.x - p.x, dz = -r.y + p.y;
  spray(k, p.x, -p.y, dx, dz, Math.hypot(dx, dz) + 30, 110, 1);
  mist(k, p.x, 4, -p.y, 40, 5, 0xffffff, 0.22);
  k.keepouts.push({ x0: p.x, z0: -p.y, x1: r.x, z1: -r.y, r: 50 }); // no trees between the fall and the road
  rainbow(k, p.x + dx * 0.35, -p.y + dz * 0.35, 46, r.x, -r.y, 0.45);
}

/** A plume of soft mist. */
export function mist(k: CityKit, x: number, y: number, z: number, r: number, n: number, color = 0xffffff, opacity = 0.42): void {
  const p: number[] = [];
  for (let i = 0; i < n; i++) p.push(x + (hash2(i, x | 0) - 0.5) * r, y + hash2(i, 3) * r * 0.4, z + (hash2(i, z | 0) - 0.5) * r);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  const pts = new THREE.Points(g, new THREE.PointsMaterial({ map: hazeDot(), color, size: r * 1.6, transparent: true, opacity: Math.min(1, opacity * 1.8), depthWrite: false }));
  pts.name = 'mist'; k.group.add(pts);
}

/** A rainbow arc standing at (x, z), radius r, turned to face (fx, fz). */
export function rainbow(k: CityKit, x: number, z: number, r: number, fx: number, fz: number, opacity = 0.32): void {
  const g = new THREE.RingGeometry(r * 0.9, r, 96, 1, 0, Math.PI);
  const m = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    uniforms: { uR: { value: r }, uO: { value: opacity } },
    vertexShader: 'varying vec2 vP; void main(){ vP = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `varying vec2 vP; uniform float uR; uniform float uO;
      vec3 hue(float h){ return clamp(abs(mod(h * 6.0 + vec3(0.0, 4.0, 2.0), 6.0) - 3.0) - 1.0, 0.0, 1.0); }
      void main(){ float t = (length(vP) - uR * 0.9) / (uR * 0.1); float edge = smoothstep(0.0, 0.15, t) * smoothstep(1.0, 0.85, t);
        float foot = smoothstep(0.0, 0.25, vP.y / uR); gl_FragColor = vec4(hue(0.8 * (1.0 - t)) * uO * edge * foot, 1.0); }`,
  });
  const mesh = new THREE.Mesh(g, m);
  mesh.position.set(x, -r * 0.05, z); mesh.rotation.y = Math.atan2(fx - x, fz - z); mesh.name = 'rainbow';
  k.group.add(mesh);
}

/** Fireflies: blinking green-gold sparks drifting over the ground round (x, z). */
export function fireflies(k: CityKit, x: number, z: number, r0: number, r1: number, n: number): void {
  const p: number[] = [], seed: number[] = [];
  for (let i = 0; i < n; i++) {
    const a = hash2(i, 41) * Math.PI * 2, r = r0 + Math.sqrt(hash2(i, 42)) * (r1 - r0), px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r;
    if (k.distance(px, pz) < k.B + 3) continue;
    p.push(px, 0.8 + hash2(i, 43) * 7, pz); seed.push(hash2(i, 44) * 100);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('aSeed', new THREE.Float32BufferAttribute(seed, 1));
  const m = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uTime: clock, uMap: { value: softDot() } },
    vertexShader: `attribute float aSeed; uniform float uTime; varying float vA;
      void main(){ vec3 p = position; p.x += sin(uTime * 0.4 + aSeed) * 2.5; p.y += sin(uTime * 0.7 + aSeed * 1.7) * 1.2; p.z += cos(uTime * 0.33 + aSeed * 0.6) * 2.5;
        vA = pow(0.5 + 0.5 * sin(uTime * 2.2 + aSeed * 5.0), 3.0);
        vec4 mv = modelViewMatrix * vec4(p, 1.0); gl_PointSize = clamp(900.0 / -mv.z, 2.0, 22.0); gl_Position = projectionMatrix * mv; }`,
    fragmentShader: 'uniform sampler2D uMap; varying float vA; void main(){ gl_FragColor = vec4(vec3(0.85, 1.0, 0.45) * texture2D(uMap, gl_PointCoord).a * vA, 1.0); }',
  });
  const pts = new THREE.Points(g, m); pts.name = 'fireflies'; pts.frustumCulled = false; pts.onBeforeRender = tick;
  k.group.add(pts);
}

/** A cenote: a round sinkhole of pale rock with a glowing turquoise pool, hung with vines, a fall pouring in. */
export function cenote(k: CityKit, x: number, z: number, r: number, leafAt: THREE.Matrix4[], back = 1.2): void {
  const rock = k.paint(0xb9a98a, 1), dark = k.paint(0x6a5a48, 1), vine = k.paint(0x3f6a2c, 1);
  // The rim: broken blocks of limestone in a ring, higher at the back.
  for (let i = 0; i < 40; i++) {
    const a = (i / 40) * Math.PI * 2, back2 = 0.5 + 0.5 * Math.cos(a - back), h = 1 + back2 * back2 * 12 + hash2(i, 5) * 2, w = (2 * Math.PI * r) / 40 + 1.5;
    const f = k.at(x + Math.cos(a) * r, z + Math.sin(a) * r, -a + Math.PI / 2);
    k.put(i % 3 ? rock : dark, boulder(i).scale(w * 0.62, h * 0.6, 3 + hash2(i, 6) * 2), f, 0, h * 0.42 - 0.5, 0);
    if (i % 2 === 0) k.put(vine, new THREE.BoxGeometry(0.5, h * 0.8, 0.4), f, (hash2(i, 7) - 0.5) * w, h * 0.55, -3, 0, false);
  }
  // The pool: lit from below, so it glows turquoise even at dusk.
  const water = seaMaterial(0x24c8c0); water.emissive.setHex(0x0fb5b0); water.emissiveIntensity = 1.1; water.roughness = 0.15;
  const pool = new THREE.Mesh(new THREE.CircleGeometry(r - 1.5, 48).rotateX(-Math.PI / 2), water);
  pool.position.set(x, 0.25, z); pool.name = 'cenote';
  const t = water.normalMap; if (t) pool.onBeforeRender = () => { const s = performance.now() / 1000; t.offset.set(s * 0.01, s * 0.007); };
  k.group.add(pool);
  // Turquoise light rising out of the hole: you cannot see into a sinkhole from a car, but you see it glow.
  const glowPts: number[] = [];
  for (let i = 0; i < 26; i++) { const a = hash2(i, 31) * Math.PI * 2, rr = Math.sqrt(hash2(i, 32)) * r * 0.8; glowPts.push(x + Math.cos(a) * rr, 2 + hash2(i, 33) * 14, z + Math.sin(a) * rr); }
  const gg = new THREE.BufferGeometry(); gg.setAttribute('position', new THREE.Float32BufferAttribute(glowPts, 3));
  const glowM = new THREE.Points(gg, new THREE.PointsMaterial({ map: softDot(), color: 0x3fffe8, size: r * 1.1, transparent: true, opacity: 0.32, depthWrite: false, blending: THREE.AdditiveBlending }));
  glowM.name = 'cenote glow'; k.group.add(glowM);
  // The fall from a ledge at the back of the rim.
  const bx = x + Math.cos(back) * (r + 3), bz = z + Math.sin(back) * (r + 3);
  for (const [w, h, o, y] of [[9, 14, 0, 18], [11, 12, -3, 8], [12, 10, 5, 6], [8, 8, 7, 15], [14, 8, 0, 2]] as const) k.put(o > 3 ? dark : rock, boulder(w + h).scale(w * 0.6, h * 0.6, 6), k.at(bx, bz, -back + Math.PI / 2), o, y, 0);
  const fall = (fx: number, fz: number) => { const d = Math.hypot(fx - bx, fz - bz); return Math.max(0.6, 25 - d * 2.2); };
  waterfall(k, fall, bx, bz, x + Math.cos(back) * (r - 12), z + Math.sin(back) * (r - 12), 10);
  for (let i = 0; i < 26; i++) { const a = back + (hash2(i, 77) - 0.5) * 3.4, rr = r + 8 + hash2(i, 78) * 22, px = x + Math.cos(a) * rr, pz = z + Math.sin(a) * rr; if (k.free(px, pz, 5)) leafAt.push(new THREE.Matrix4().compose(new THREE.Vector3(px, 0, pz), new THREE.Quaternion(), new THREE.Vector3(1.1, 1.1, 1.1))); }
}

/** A rough boulder of unit size: a lumpy icosahedron, different for each seed. */
function boulder(seed: number): THREE.BufferGeometry {
  const g = new THREE.IcosahedronGeometry(1, 1), p = g.getAttribute('position');
  for (let i = 0; i < p.count; i++) { const f = 0.75 + 0.45 * hash2(seed * 31 + Math.round(p.getX(i) * 7), Math.round(p.getY(i) * 7) * 13 + Math.round(p.getZ(i) * 7)); p.setXYZ(i, p.getX(i) * f, p.getY(i) * f, p.getZ(i) * f); }
  g.computeVertexNormals();
  return g;
}

/* ------------------------------------------------------------------ the marble mirror */

/** Lotus lamps drifting on still water: pink petals round a flame, bobbing slowly. */
export function lotusLamps(k: CityKit, x0: number, x1: number, z0: number, z1: number, n: number, open: (x: number, z: number) => boolean): void {
  const petal = k.paint(0xff9fc0, 0.7, 0, 0.9), flame = k.paint(0xffc860, 0.5, 0, 2), pool = k.paint(0xffb060, 1, 0, 1.2);
  const shine = new THREE.CircleGeometry(2.2, 10); shine.rotateX(-Math.PI / 2);
  const petals = new THREE.ConeGeometry(1.0, 0.6, 8, 1, true); petals.rotateX(Math.PI); petals.translate(0, 0.32, 0);
  for (let i = 0, made = 0; i < n * 4 && made < n; i++) {
    const x = x0 + hash2(i, 41) * (x1 - x0), z = z0 + hash2(i, 42) * (z1 - z0);
    if (!open(x, z)) continue;
    made++;
    const f = k.at(x, z, hash2(i, 43) * 6);
    k.put(petal, petals, f, 0, 0.02, 0, 0, false);
    k.put(flame, new THREE.SphereGeometry(0.2, 5, 4), f, 0, 0.7, 0, 0, false);
    k.put(pool, shine, f, 0, 0.04, 0, 0, false);
    k.light(f, 0, 0.8, 0);
  }
}

/* ------------------------------------------------------------------ Petra by candlelight */

/** Paper lanterns on the ground along both edges of the road from s0 to s1, and in niches up the canyon walls. */
export function lanterns(k: CityKit, s0: number, s1: number, every: number, wallHeight: (s: number) => number): void {
  const paper = k.paint(0xffb04a, 0.6, 0, 1.4), base = k.paint(0x4a2a1a, 0.9);
  for (let s = s0 + 6; s < s1 - 6; s += every) for (const side of [1, -1] as const) {
    const f = k.frame(s, side, k.B + 0.9);
    k.put(base, new THREE.BoxGeometry(0.55, 0.15, 0.55), f, 0, 0.07, 0, 0, false);
    k.put(paper, new THREE.CylinderGeometry(0.22, 0.26, 0.5, 6), f, 0, 0.4, 0, 0, false);
    k.light(f, 0, 0.55, 0);
    if (Math.floor(s / every) % 3 === (side > 0 ? 0 : 1)) {
      const H = wallHeight(s), y = 4 + hash2(Math.floor(s), side + 5) * H * 0.55, g = k.frame(s, side, k.B + 2.4 + y * 0.06);
      k.put(paper, new THREE.CylinderGeometry(0.3, 0.34, 0.7, 6), g, 0, y, 0, 0, false);
      k.light(g, 0, y + 0.2, 0);
    }
  }
}

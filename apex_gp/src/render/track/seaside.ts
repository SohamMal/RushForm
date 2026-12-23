import * as THREE from 'three';
import type { CityKit } from './cityKit';
import { chainShaderPatch } from './shaderPatch';
import { airU } from './realKit';
import { SKY_GLSL, skyU } from './skyBake';
import { MUMBAI_NIGHT, cityGloss } from './mumbaiNight';

/**
 * Living sea beside a road (visual only): a tide that rises and falls, swell rolling in, foam on the crests
 * and along the shore, and spray thrown up where it meets the rocks. Plus a cruise ship for the horizon.
 * One draw call for the water and one for all the spray.
 */

/** Seconds, shared by every moving part of the sea. */
const clock = { value: 0 };
const tick = () => { clock.value = (performance.now() / 1000) % 3600; };

/**
 * Rolling water on the driver's left from s0 to s1. `shore(s)` is the distance from the centreline at which
 * the water begins; the swell fades into the flat sea `reach` metres further out.
 */
export function swell(k: CityKit, s0: number, s1: number, shore: (s: number) => number, reach = 170, side: 1 | -1 = 1): THREE.Mesh {
  const across = [0, 2, 4, 6.5, 9, 12, 15, 18.5, 22, 26, 30, 35, 40, 46, 53, 61, 70, 82, 96, 112, 130, reach], step = 5, n = Math.ceil((s1 - s0) / step), W = across.length;
  const pos: number[] = [], nor: number[] = [], uv: number[] = [], info: number[] = [], out: number[] = [], idx: number[] = [];
  for (let i = 0; i <= n; i++) {
    const s = s0 + (s1 - s0) * i / n, a = shore(s), p0 = k.track.poseAt(s, side * a), p1 = k.track.poseAt(s, side * (a + 1)), ends = Math.min(1, (s - s0) / 60, (s1 - s) / 60);
    for (const d of across) {
      const p = k.track.poseAt(s, side * (a + d));
      pos.push(p.x, 0, -p.y); nor.push(0, 1, 0); uv.push(p.x / 23, -p.y / 23); info.push(d, s, Math.max(0, ends) * (1 - THREE.MathUtils.smoothstep(d, reach * 0.45, reach)));
      out.push(p1.x - p0.x, -(p1.y - p0.y));
    }
  }
  for (let i = 0; i < n; i++) for (let j = 0; j < W - 1; j++) { const a = i * W + j; if (side > 0) idx.push(a, a + W, a + 1, a + 1, a + W, a + W + 1); else idx.push(a, a + 1, a + W, a + 1, a + W + 1, a + W); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('aSea', new THREE.Float32BufferAttribute(info, 3)); g.setAttribute('aOut', new THREE.Float32BufferAttribute(out, 2)); g.setIndex(idx);
  const m = new THREE.MeshStandardMaterial({ color: 0x24464a, roughness: 0.16, metalness: 0, side: THREE.DoubleSide, emissive: 0x0b2224, emissiveIntensity: 0.35, envMapIntensity: 1.1, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -12 });
  cityGloss(m);
  chainShaderPatch(m, 'swell', (sh) => {
    sh.uniforms.uSea = clock; sh.uniforms.uNoise = airU.uNoise;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>
        attribute vec3 aSea; attribute vec2 aOut; uniform float uSea; varying vec3 vSea; varying vec2 vAt;
        float seaRoll(float d, float s, float t) {
          float bend = sin(s * 0.021) * 2.2 + sin(s * 0.0083 + 1.0) * 3.0;
          float a = 0.5 + 0.5 * sin(d * 0.21 + t * 1.45 + bend), b = 0.5 + 0.5 * sin(d * 0.37 + t * 2.1 - s * 0.05 + 2.0);
          float gust = 0.65 + 0.35 * sin(s * 0.013 - t * 0.21);
          return (pow(a, 3.0) * 2.5 * gust + b * 0.38) * smoothstep(-6.0, 12.0, d);
        }`)
      .replace('#include <beginnormal_vertex>', `
        float seaH = seaRoll(aSea.x, aSea.y, uSea), seaD = (seaRoll(aSea.x + 0.7, aSea.y, uSea) - seaH) / 0.7 * aSea.z;
        vec3 objectNormal = normalize(vec3(-aOut.x * seaD, 1.0, -aOut.y * seaD));`)
      .replace('#include <begin_vertex>', `
        float tide = 0.42 + 0.22 * sin(uSea * 0.13);
        vec3 transformed = position; transformed.y = 0.1 + (tide + seaH) * aSea.z;
        vSea = vec3(aSea.x, aSea.y, seaH * aSea.z); vAt = position.xz;`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform float uSea; uniform sampler2D uNoise; varying vec3 vSea; varying vec2 vAt;
        float seaHash(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5); }
        float seaNoise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(seaHash(i), seaHash(i + vec2(1, 0)), f.x), mix(seaHash(i + vec2(0, 1)), seaHash(i + vec2(1, 1)), f.x), f.y); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        vec4 n0 = texture2D(uNoise, vAt / 61.0 + uSea * vec2(0.006, 0.004)), n1 = texture2D(uNoise, vec2(vSea.y + sin(uSea * 0.4) * 1.5, vSea.x + uSea * 2.6) / 17.0), n2 = texture2D(uNoise, vec2(vSea.y - uSea * 0.5, vSea.x + uSea * 2.0) / 4.6); // foam rides in with the waves
        // Foam is lace: thin threads round open cells, thick only where a wave has just broken.
        float cell = 1.0 - smoothstep(0.0, 0.13, abs(n1.r - 0.5)), lace = max(cell * 0.7, 1.0 - smoothstep(0.0, 0.10, abs(n2.g - 0.5))) * smoothstep(0.34, 0.62, n0.g + n2.b * 0.2);
        float crest = smoothstep(1.15, 2.0, vSea.z + (n1.b - 0.5) * 1.7), wash = 1.0 - smoothstep(1.0, 11.0 + 5.0 * sin(uSea * 0.7 + vSea.y * 0.05) + 10.0 * (n0.b - 0.5), vSea.x), patches = smoothstep(0.56, 0.72, n0.r) * (1.0 - smoothstep(24.0, 85.0, vSea.x));
        float seaFoam = clamp(crest * (0.35 + 0.65 * lace) * 0.9 + wash * (0.18 + 0.82 * lace) + patches * lace * 0.45, 0.0, 1.0);
        vec3 silt = mix(vec3(0.115, 0.135, 0.105), vec3(0.030, 0.075, 0.080), smoothstep(2.0, 70.0, vSea.x + (n0.a - 0.5) * 34.0)); // muddy inshore, green further out
        diffuseColor.rgb = mix(silt * (0.75 + 0.5 * n1.g) + vec3(0.02, 0.055, 0.045) * max(vSea.z, 0.0), vec3(0.80, 0.80, 0.76), seaFoam * 0.9);`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        { vec4 m0 = texture2D(uNoise, vAt / 11.0 + uSea * vec2(0.110, 0.070)), m1 = texture2D(uNoise, vAt.yx / 3.7 - uSea * vec2(0.24, 0.18)), m2 = texture2D(uNoise, vAt / 29.0 - uSea * 0.055); float far = 1.0 / (1.0 + length(vViewPosition) / 160.0);
          vec2 tilt = ((m0.rg - 0.5) * 0.42 + (m1.rg - 0.5) * 0.30 * far + (m2.ba - 0.5) * 0.30) * (0.45 + 0.55 * far); normal = normalize(normal + mat3(viewMatrix) * vec3(tilt.x, 0.0, tilt.y)); }`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n roughnessFactor = mix(mix(0.13, 0.34, smoothstep(60.0, 500.0, length(vViewPosition))), 0.95, seaFoam);');
    if (!MUMBAI_NIGHT) mirrorSky(sh, 'seaFoam');
  });
  const mesh = new THREE.Mesh(g, m);
  mesh.name = 'swell'; mesh.receiveShadow = true; mesh.frustumCulled = false; mesh.onBeforeRender = tick;
  return mesh;
}

/**
 * Waves breaking on the rocks. Each splash is one upright card whose shader draws a sheet of water that shoots
 * up in uneven fingers, tears into streaks and falls back as mist. No round particles: those read as glitter.
 */
export function spray(k: CityKit, s0: number, s1: number, lat: number, spacing = 9, grand = 1): THREE.Mesh {
  const at: number[] = [], when: number[] = [], size: number[] = [];
  for (let s = s0; s < s1; s += spacing * (0.6 + k.rng.next() * 0.8)) {
    const p = k.track.poseAt(s, lat + (k.rng.next() - 0.3) * 2.5 * Math.sign(lat)), big = k.rng.next() ** 2;
    at.push(p.x, 0.05, -p.y);
    when.push(k.rng.next() * 10, 3.2 + k.rng.next() * 3.2, k.rng.next() * 50);
    size.push((8 + k.rng.next() * 5 + big * 4) * (0.4 + 0.6 * grand), (2.6 + k.rng.next() * 1.6 + big * 4.2) * grand);
  }
  const g = new THREE.InstancedBufferGeometry(), quad = new THREE.PlaneGeometry(1, 1).translate(0, 0.5, 0);
  g.index = quad.index; g.setAttribute('position', quad.getAttribute('position')); g.setAttribute('uv', quad.getAttribute('uv'));
  g.setAttribute('aAt', new THREE.InstancedBufferAttribute(new Float32Array(at), 3)); g.setAttribute('aWhen', new THREE.InstancedBufferAttribute(new Float32Array(when), 3)); g.setAttribute('aSize', new THREE.InstancedBufferAttribute(new Float32Array(size), 2));
  g.instanceCount = at.length / 3;
  const m = new THREE.ShaderMaterial({
    uniforms: { uSea: clock, ...skyU }, transparent: true, depthWrite: false, side: THREE.DoubleSide,
    vertexShader: `attribute vec3 aAt, aWhen; attribute vec2 aSize; uniform float uSea; varying vec2 vP; varying float vT, vSeed, vFar; varying vec3 vRay;
      void main() {
        float beat = (uSea + aWhen.x) / aWhen.y, t = fract(beat) * aWhen.y / 2.3; // one splash lasts 2.3 s
        vT = t; vSeed = aWhen.z + floor(beat) * 7.3; vP = vec2(uv.x * 2.0 - 1.0, uv.y);
        vec3 toCam = cameraPosition - aAt; vec2 d = normalize(toCam.xz);
        vec3 w = aAt + vec3(d.y, 0.0, -d.x) * position.x * aSize.x * (0.75 + 0.35 * min(t, 1.0)); w.y += position.y * aSize.y;
        vec4 v = viewMatrix * vec4(w, 1.0); vFar = -v.z; vRay = w - cameraPosition;
        gl_Position = t > 1.0 ? vec4(2.0, 2.0, 2.0, 1.0) : projectionMatrix * v;
      }`,
    fragmentShader: `varying vec2 vP; varying float vT, vSeed, vFar; varying vec3 vRay; uniform vec3 uSkySun;
      float h1(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float n1(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h1(i), h1(i + vec2(1, 0)), f.x), mix(h1(i + vec2(0, 1)), h1(i + vec2(1, 1)), f.x), f.y); }
      float fbm(vec2 p) { float a = 0.0, w = 0.5; for (int i = 0; i < 4; i++) { a += w * n1(p); p = mat2(1.6, 1.2, -1.2, 1.6) * p; w *= 0.5; } return a / 0.94; }
      void main() {
        float x = vP.x, y = vP.y, t = vT;
        // Height of the sheet across its width: fast up, slower down, with uneven fingers.
        float lift = t < 0.3 ? sin(t / 0.3 * 1.5708) : 1.0 - pow((t - 0.3) / 0.7, 1.7);
        float finger = 0.42 + 0.36 * n1(vec2(x * 3.2 + vSeed, vSeed)) + 0.2 * n1(vec2(x * 7.0 - vSeed, 3.0 + t));
        float top = lift * finger * pow(max(1.0 - x * x, 0.0), 0.8);
        if (y > top + 0.12) discard;
        // Water streaks fan out from the foot and are stretched along their flight.
        float fan = x / (0.55 + 0.6 * y);
        float streak = fbm(vec2(fan * 7.0 + vSeed * 3.0, y * 6.0 - t * 3.0 + vSeed)), body = fbm(vec2(x * 6.5 + vSeed, y * 5.0 - t * 1.8));
        float edge = 1.0 - smoothstep(top * 0.25, top + 0.1, y);
        float torn = mix(0.22, 0.66, smoothstep(0.1, 0.95, t)) + 0.30 * (y / max(top, 0.05));
        float water = smoothstep(torn - 0.04, torn + 0.3, streak * 0.42 + body * 0.58 + 0.14) * edge;
        float mist = edge * smoothstep(0.15, 0.7, body) * 0.26 * (1.0 - 0.7 * t);
        float a = clamp(water * 0.85 + mist, 0.0, 1.0) * smoothstep(1.0, 0.9, abs(x)) * smoothstep(1.0, 0.7, t) * smoothstep(0.0, 0.05, y + 0.02);
        if (a < 0.02) discard;
        vec3 c = mix(vec3(0.40, 0.42, 0.42), vec3(0.93, 0.86, 0.76), clamp(streak * 0.9 + 0.25 * y + water * 0.15, 0.0, 1.0));
        ${MUMBAI_NIGHT ? 'c *= vec3(0.34, 0.29, 0.24);' : 'float behind = pow(max(dot(normalize(vRay), uSkySun), 0.0), 5.0); c = c * vec3(0.52, 0.50, 0.52) + vec3(1.35, 0.50, 0.16) * behind * (0.25 + 0.9 * (1.0 - a));'}
        gl_FragColor = vec4(mix(c, ${MUMBAI_NIGHT ? 'vec3(0.03, 0.025, 0.03)' : 'vec3(0.69, 0.46, 0.27)'}, smoothstep(150.0, 900.0, vFar) * 0.6), a);
      }`,
  });
  const mesh = new THREE.Mesh(g, m);
  mesh.name = 'splashes'; mesh.frustumCulled = false; mesh.onBeforeRender = tick;
  return mesh;
}

/** Open water out to the horizon: chop running before the wind, and white horses that rise, slide and vanish. */
export function runningSea(sh: THREE.WebGLProgramParametersWithUniforms): void {
  sh.uniforms.uSea = clock; sh.uniforms.uNoise = airU.uNoise;
  sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\n varying vec2 vRun;').replace('#include <begin_vertex>', '#include <begin_vertex>\n vRun = position.xz;');
  sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\n varying vec2 vRun; uniform float uSea; uniform sampler2D uNoise; float horses = 0.0;')
    .replace('#include <color_fragment>', `#include <color_fragment>
      { vec2 w = mat2(0.80, 0.60, -0.60, 0.80) * vRun; float a = texture2D(uNoise, vec2(w.x / 95.0, (w.y + uSea * 5.0) / 21.0)).r, b = texture2D(uNoise, w / 130.0 + uSea * vec2(0.013, -0.021)).g, c = texture2D(uNoise, vec2(w.x, w.y + uSea * 4.0) / 8.0).b; horses = smoothstep(0.60, 0.72, a * 0.70 + b * 0.36 + (c - 0.5) * 0.22) * (0.45 + 0.55 * c);
        float roll = texture2D(uNoise, vec2(w.x / 240.0, (w.y + uSea * 7.0) / 52.0)).g; diffuseColor.rgb = mix(diffuseColor.rgb * (0.65 + 0.7 * roll), vec3(0.74, 0.76, 0.76), horses * 0.8); }`)
    .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
      { vec2 w = mat2(0.80, 0.60, -0.60, 0.80) * vRun; float far = 1.0 / (1.0 + length(vViewPosition) / 260.0); vec2 t = (texture2D(uNoise, vec2(w.x / 60.0, (w.y + uSea * 6.0) / 26.0)).rg - 0.5) * 0.55 + (texture2D(uNoise, vec2(w.x + uSea * 1.2, w.y + uSea * 3.2) / 9.0).ba - 0.5) * 0.42 * far; normal = normalize(normal + mat3(viewMatrix) * vec3(t.x, 0.0, t.y) * (0.4 + 0.6 * far)); }`);
}

/** Boats that ride the swell. */
const riding = new Map<THREE.Material, THREE.Material>();
export function afloat(m: THREE.MeshStandardMaterial): THREE.MeshStandardMaterial {
  let q = riding.get(m) as THREE.MeshStandardMaterial | undefined; if (q) return q; const tint = m.userData.tint as { mat: THREE.MeshStandardMaterial; color: THREE.Color } | undefined;
  if (tint) { q = new THREE.MeshStandardMaterial(); q.userData.tint = { mat: afloat(tint.mat), color: tint.color }; riding.set(m, q); return q; }
  q = new THREE.MeshStandardMaterial({ vertexColors: m.vertexColors, color: m.color, roughness: m.roughness, metalness: m.metalness, side: THREE.DoubleSide }); riding.set(m, q);
  chainShaderPatch(q, 'afloat', (sh) => { sh.uniforms.uSea = clock; sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\n uniform float uSea;').replace('#include <begin_vertex>', `#include <begin_vertex>
    { float p = position.x * 0.055 + position.z * 0.047; transformed.y += 0.55 * sin(uSea * 1.25 + p) + 0.28 * sin(uSea * 2.1 - p * 1.7); transformed.xz += vec2(0.8, 0.6) * position.y * 0.07 * sin(uSea * 1.05 + p * 0.5); }`); });
  return q;
}

/** Water that shows the evening above it and carries the sun's path to the shore. */
export function mirrorSky(sh: THREE.WebGLProgramParametersWithUniforms, foam: string): void {
  Object.assign(sh.uniforms, skyU);
  sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\n ${SKY_GLSL}`)
      .replace('#include <opaque_fragment>', `{ vec3 eye = normalize(-vViewPosition) * mat3(viewMatrix), up = normal * mat3(viewMatrix); up = up.y < 0.0 ? -up : up; float dist = length(vViewPosition); up = normalize(mix(up, vec3(0.0, 1.0, 0.0), smoothstep(80.0, 900.0, dist) * 0.55));
        vec3 r = reflect(eye, up); r.y = abs(r.y); float f = 0.025 + 0.975 * pow(1.0 - clamp(dot(-eye, up), 0.0, 1.0), 5.0), to = max(dot(normalize(eye.xz), normalize(uSkySun.xz)), 0.0);
        vec3 path = reflectedLight.directSpecular * vec3(1.0, 0.72, 0.46); path = path / (1.0 + 0.22 * max(path.r, max(path.g, path.b)));
        outgoingLight = (reflectedLight.directDiffuse + reflectedLight.indirectDiffuse + totalEmissiveRadiance) * mix(1.0, 1.0 - f, 1.0 - ${foam}) + skyAt(r, 2.2) * clamp(f, 0.0, 0.88) * (1.0 - ${foam} * 0.9) + path * (1.0 - ${foam} * 0.7) + vec3(1.0, 0.45, 0.16) * ${foam} * pow(to, 6.0) * 0.30; }
        #include <opaque_fragment>`);
}

/** A large cruise ship, about 290 m long, lit for the evening. Our own design and name; bow along local +x. */
export function cruiseShip(): THREE.Group {
  const L = 290, g = new THREE.Group(); g.name = 'cruise ship';
  const std = (color: number, o: THREE.MeshStandardMaterialParameters = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.7, ...o });
  const tex = (w: number, h: number, draw: (c: CanvasRenderingContext2D) => void, rx = 1, ry = 1) => {
    const cv = document.createElement('canvas'); cv.width = w; cv.height = h; const c = cv.getContext('2d', { willReadFrequently: true }); if (c) draw(c);
    const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rx, ry); t.anisotropy = 8; return t;
  };
  // Cabins: a balcony and a glass door each, most of them lit.
  const lit: boolean[] = Array.from({ length: 64 }, (_, i) => (i * 7919) % 11 < 6);
  const cabins = (glow: boolean) => (c: CanvasRenderingContext2D) => {
    c.fillStyle = glow ? '#000' : '#eef0ee'; c.fillRect(0, 0, 512, 128);
    for (let r = 0; r < 4; r++) for (let i = 0; i < 16; i++) {
      const x = i * 32, y = r * 32;
      if (glow) { if (lit[r * 16 + i]) { c.fillStyle = i % 5 ? '#ffcf86' : '#ffe9c4'; c.fillRect(x + 6, y + 7, 20, 15); } continue; }
      c.fillStyle = '#2e3a44'; c.fillRect(x + 4, y + 5, 24, 18); c.fillStyle = '#f9faf8'; c.fillRect(x, y + 23, 32, 3); c.fillStyle = '#8fb3c2'; c.fillRect(x + 2, y + 18, 28, 5); c.fillStyle = '#d4d8d6'; c.fillRect(x, y, 2, 32);
    }
  };
  const wall = (len: number, decks: number) => new THREE.MeshStandardMaterial({ map: tex(512, 128, cabins(false), len / 48, decks / 4), emissiveMap: tex(512, 128, cabins(true), len / 48, decks / 4), emissive: 0xffffff, emissiveIntensity: 0.9, roughness: 0.75 });
  const white = std(0xf1f2ef), navy = std(0x14304e), deck = std(0xb98d5e), glass = std(0x1d2c38, { roughness: 0.25, metalness: 0.4 }), orange = std(0xe8701f), lime = std(0xc9ea3a);
  const add = (geo: THREE.BufferGeometry, m: THREE.Material | THREE.Material[], x: number, y: number, z = 0) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); g.add(o); return o; };
  // Hull: pointed, flared bow and a rounded stern.
  const plan = (grow: number) => { const s = new THREE.Shape(), b = 17 + grow, e = L / 2 + grow * 2; s.moveTo(-e, -b * 0.8); s.lineTo(-e + 9, -b); s.lineTo(e * 0.52, -b); s.quadraticCurveTo(e * 0.82, -b * 0.8, e, 0); s.quadraticCurveTo(e * 0.82, b * 0.8, e * 0.52, b); s.lineTo(-e + 9, b); s.lineTo(-e, b * 0.8); s.closePath(); return s; };
  const slab = (grow: number, h: number) => new THREE.ExtrudeGeometry(plan(grow), { depth: h, bevelEnabled: false, curveSegments: 14 }).rotateX(-Math.PI / 2);
  add(slab(-1.5, 3), std(0x8c2f2a), 0, -1.5); add(slab(-0.8, 7), navy, 0, 1.5); add(slab(0, 5.5), white, 0, 8.5); add(slab(0.5, 0.6), lime, 0, 8.3); add(slab(0.4, 0.5), deck, 0, 14);
  // Superstructure, stepping in as it rises.
  const tier = (x0: number, x1: number, half: number, y: number, decks: number) => { const len = x1 - x0, h = decks * 3.1, side = wall(len, decks), end = wall(half * 2, decks); add(new THREE.BoxGeometry(len, h, half * 2), [end, end, deck, white, side, side], (x0 + x1) / 2, y + h / 2); add(new THREE.BoxGeometry(len + 2.4, 0.5, half * 2 + 2), white, (x0 + x1) / 2, y + h); return y + h; };
  let y = 14.4;
  y = tier(-134, 88, 16.4, y, 2);
  for (const z of [-17.2, 17.2]) for (let x = -112; x < 72; x += 15) { const b = add(new THREE.CapsuleGeometry(1.7, 8, 4, 10).rotateZ(Math.PI / 2), orange, x, y + 1.2, z); b.scale.set(1, 0.9, 1); add(new THREE.BoxGeometry(9, 0.6, 2.4), white, x, y + 2.8, z * 0.98); }
  y = tier(-132, 82, 14.6, y, 2); y = tier(-130, 78, 16, y, 5); y = tier(-112, 62, 14.5, y, 2);
  // Bridge with wings, sun deck, pool lights, slide, funnels and mast.
  add(new THREE.BoxGeometry(9, 3.4, 39), white, 79, y - 9); add(new THREE.BoxGeometry(9.3, 1.5, 37), glass, 79.2, y - 8.6);
  add(new THREE.BoxGeometry(60, 4, 22), glass, 22, y + 2); add(new THREE.BoxGeometry(63, 0.5, 25), white, 22, y + 4.2);
  add(new THREE.BoxGeometry(34, 0.3, 10), std(0x46c8d8, { emissive: 0x2fb7cc, emissiveIntensity: 1 }), -32, y + 0.5);
  add(new THREE.TorusKnotGeometry(5, 0.7, 60, 8, 2, 3), lime, -96, y + 7);
  for (const x of [-66, -80]) { const f = add(new THREE.CylinderGeometry(4, 5.6, 17, 18), navy, x, y + 8.5); f.rotation.z = 0.2; f.scale.z = 0.7; const r = add(new THREE.CylinderGeometry(4.6, 4.9, 3, 18), lime, x - 0.8, y + 11.5); r.rotation.z = 0.2; r.scale.z = 0.7; }
  add(new THREE.CylinderGeometry(0.5, 1.2, 18, 8), white, 46, y + 13); add(new THREE.SphereGeometry(2.4, 14, 10), white, 40, y + 7);
  // Strings of lights from bow to mast to stern.
  const dots: number[] = [];
  for (const [x0, y0, x1, y1] of [[140, 16, 46, y + 22], [46, y + 22, -66, y + 18], [-80, y + 18, -138, 18]]) for (let i = 0; i <= 34; i++) { const t = i / 34; dots.push(x0 + (x1 - x0) * t, y0 + (y1 - y0) * t - Math.sin(t * Math.PI) * 4, 0); }
  const lights = new THREE.BufferGeometry(); lights.setAttribute('position', new THREE.Float32BufferAttribute(dots, 3));
  g.add(new THREE.Points(lights, new THREE.PointsMaterial({ color: 0xffdf9c, size: 2.2, fog: false })));
  // Name on the bow, both sides.
  const name = new THREE.MeshStandardMaterial({ map: tex(1024, 128, (c) => { c.clearRect(0, 0, 1024, 128); c.fillStyle = '#14304e'; c.font = 'bold 92px "Nirmala UI", "Noto Sans Devanagari", sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('सागर राणी', 512, 70); }), transparent: true, roughness: 0.8 });
  for (const z of [1, -1]) { const o = add(new THREE.PlaneGeometry(40, 5), name, 46, 11.3, z * 17.12); if (z < 0) o.rotation.y = Math.PI; }
  return g;
}

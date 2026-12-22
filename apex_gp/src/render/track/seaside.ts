import * as THREE from 'three';
import type { CityKit } from './cityKit';
import { chainShaderPatch } from './shaderPatch';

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
export function swell(k: CityKit, s0: number, s1: number, shore: (s: number) => number, reach = 170): THREE.Mesh {
  const across = [0, 2, 4, 6.5, 9, 12, 15, 18.5, 22, 26, 30, 35, 40, 46, 53, 61, 70, 82, 96, 112, 130, reach], step = 5, n = Math.ceil((s1 - s0) / step), W = across.length;
  const pos: number[] = [], nor: number[] = [], uv: number[] = [], info: number[] = [], out: number[] = [], idx: number[] = [];
  for (let i = 0; i <= n; i++) {
    const s = s0 + (s1 - s0) * i / n, a = shore(s), p0 = k.track.poseAt(s, a), p1 = k.track.poseAt(s, a + 1), ends = Math.min(1, (s - s0) / 60, (s1 - s) / 60);
    for (const d of across) {
      const p = k.track.poseAt(s, a + d);
      pos.push(p.x, 0, -p.y); nor.push(0, 1, 0); uv.push(p.x / 23, -p.y / 23); info.push(d, s, Math.max(0, ends) * (1 - THREE.MathUtils.smoothstep(d, reach * 0.45, reach)));
      out.push(p1.x - p0.x, -(p1.y - p0.y));
    }
  }
  for (let i = 0; i < n; i++) for (let j = 0; j < W - 1; j++) { const a = i * W + j; idx.push(a, a + W, a + 1, a + 1, a + W, a + W + 1); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('aSea', new THREE.Float32BufferAttribute(info, 3)); g.setAttribute('aOut', new THREE.Float32BufferAttribute(out, 2)); g.setIndex(idx);
  const m = new THREE.MeshStandardMaterial({ color: 0x2b7f92, roughness: 0.28, metalness: 0.15, side: THREE.DoubleSide, emissive: 0x0d3a46, emissiveIntensity: 0.5, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -12 });
  chainShaderPatch(m, 'swell', (sh) => {
    sh.uniforms.uSea = clock;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>
        attribute vec3 aSea; attribute vec2 aOut; uniform float uSea; varying vec3 vSea; varying vec2 vAt;
        float seaRoll(float d, float s, float t) {
          float bend = sin(s * 0.021) * 2.2 + sin(s * 0.0083 + 1.0) * 3.0;
          float a = 0.5 + 0.5 * sin(d * 0.21 + t * 1.1 + bend), b = 0.5 + 0.5 * sin(d * 0.37 + t * 1.5 - s * 0.05 + 2.0);
          float gust = 0.65 + 0.35 * sin(s * 0.013 - t * 0.21);
          return (pow(a, 3.0) * 2.0 * gust + b * 0.3) * smoothstep(-6.0, 12.0, d);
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
        uniform float uSea; varying vec3 vSea; varying vec2 vAt;
        float seaHash(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5); }
        float seaNoise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(seaHash(i), seaHash(i + vec2(1, 0)), f.x), mix(seaHash(i + vec2(0, 1)), seaHash(i + vec2(1, 1)), f.x), f.y); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        float ripple = seaNoise(vAt * 0.55 + uSea * 0.5) * 0.6 + seaNoise(vAt * 1.9 - uSea * 0.7) * 0.4;
        float crest = smoothstep(0.95, 1.8, vSea.z + (ripple - 0.5) * 0.9);
        float wash = (1.0 - smoothstep(1.0, 9.0 + 3.0 * sin(uSea * 0.9 + vSea.y * 0.05), vSea.x)) * smoothstep(0.32, 0.62, ripple);
        float streak = smoothstep(0.66, 0.82, ripple) * 0.35 * (1.0 - smoothstep(30.0, 90.0, vSea.x));
        float seaFoam = clamp(max(max(crest, wash), streak), 0.0, 1.0);
        diffuseColor.rgb = mix(diffuseColor.rgb * (0.75 + 0.5 * ripple) + vec3(0.02, 0.07, 0.07) * vSea.z, vec3(0.93, 0.95, 0.94), seaFoam * 0.92);`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n roughnessFactor = mix(roughnessFactor, 0.95, seaFoam);');
  });
  const mesh = new THREE.Mesh(g, m);
  mesh.name = 'swell'; mesh.receiveShadow = true; mesh.frustumCulled = false; mesh.onBeforeRender = tick;
  return mesh;
}

/** Plumes of spray where the waves hit the rocks, each place in its own time. */
export function spray(k: CityKit, s0: number, s1: number, lat: number, spacing = 9, each = 95): THREE.Points {
  const pos: number[] = [], a: number[] = [], b: number[] = [];
  for (let s = s0; s < s1; s += spacing * (0.6 + k.rng.next() * 0.8)) {
    const phase = k.rng.next() * 8, period = 3 + k.rng.next() * 2.2, big = 0.6 + k.rng.next() ** 2 * 0.6;
    for (let i = 0; i < each; i++) {
      const u = k.rng.next() - 0.5, p = k.track.poseAt(s + u * 9, lat + k.rng.next() * 2.5);
      pos.push(p.x, 0.6, -p.y);
      const up = (5 + k.rng.next() * 9) * big * (1 - Math.abs(u) * 0.9);
      a.push(phase + k.rng.next() * 0.35, period, up, 0.3 + k.rng.next() ** 2 * 1.5);
      const q = k.track.poseAt(s, lat - Math.sign(lat)), r = k.track.poseAt(s, lat), drift = k.rng.next() * 2.4;
      b.push((q.x - r.x) * drift + (k.rng.next() - 0.5) * 1.6, -(q.y - r.y) * drift + (k.rng.next() - 0.5) * 1.6);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('aWhen', new THREE.Float32BufferAttribute(a, 4)); g.setAttribute('aDrift', new THREE.Float32BufferAttribute(b, 2));
  const m = new THREE.ShaderMaterial({
    uniforms: { uSea: clock, uTall: { value: 720 } }, transparent: true, depthWrite: false,
    vertexShader: `attribute vec4 aWhen; attribute vec2 aDrift; uniform float uSea, uTall; varying float vA;
      void main() {
        float t = mod(uSea + aWhen.x, aWhen.y), life = aWhen.z / 4.9 + 0.3;
        vec3 p = position + vec3(aDrift.x * t, aWhen.z * t - 4.9 * t * t, aDrift.y * t);
        vA = step(t, life) * smoothstep(0.0, 0.12, t) * (1.0 - smoothstep(life * 0.45, life, t));
        vec4 v = modelViewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * v;
        gl_PointSize = vA <= 0.0 ? 0.0 : min(90.0, aWhen.w * (0.5 + t * 0.9) * uTall / max(1.0, -v.z));
      }`,
    fragmentShader: `varying float vA; void main() { float r = length(gl_PointCoord - 0.5) * 2.0; float a = (1.0 - smoothstep(0.0, 1.0, r)) * vA * 0.6; if (a < 0.01) discard; gl_FragColor = vec4(vec3(1.0, 0.95, 0.9), a); }`,
  });
  const pts = new THREE.Points(g, m);
  pts.name = 'spray'; pts.frustumCulled = false;
  pts.onBeforeRender = (r) => { tick(); m.uniforms.uTall.value = r.domElement.height; };
  return pts;
}

/** A large cruise ship, about 290 m long, lit for the evening. Our own design and name; bow along local +x. */
export function cruiseShip(): THREE.Group {
  const L = 290, g = new THREE.Group(); g.name = 'cruise ship';
  const std = (color: number, o: THREE.MeshStandardMaterialParameters = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.7, ...o });
  const tex = (w: number, h: number, draw: (c: CanvasRenderingContext2D) => void, rx = 1, ry = 1) => {
    const cv = document.createElement('canvas'); cv.width = w; cv.height = h; const c = cv.getContext('2d'); if (c) draw(c);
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

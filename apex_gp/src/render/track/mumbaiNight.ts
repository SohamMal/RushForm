import * as THREE from 'three';
import type { CityKit } from './cityKit';

/**
 * Mumbai after dark (visual only). Every lamp, shop and floodlight is painted into one map of the city seen from above;
 * every lit surface reads it, so hundreds of lamps light the road, walls, trees and cars for the price of a lookup.
 * The sea and the polished road also mirror the lamps as long streaks.
 */
export const MUMBAI_NIGHT: boolean = false; // the city is raced at sunset

/** Only the road, pavement and sea mirror the lamps: the loop is slow to compile, so no other surface carries it. */
export const cityGloss = (m: THREE.Material): void => { if (MUMBAI_NIGHT) m.defines = { ...m.defines, CITY_GLOSS: '' }; };

/** Light: place, reach (m), colour, strength; `flood` washes walls from below; `glint` is mirrored in the sea and road. */
export interface CityLight { x: number; z: number; r: number; c: number; a: number; flood?: boolean; glint?: boolean }
const N = 2048, F = 512;

export function lightCity(k: CityKit, list: CityLight[]): void {
  let x0 = 1e9, z0 = 1e9, x1 = -1e9, z1 = -1e9; for (let s = 0; s < k.track.length; s += 10) { const p = k.track.poseAt(s, 0); x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); z0 = Math.min(z0, -p.y); z1 = Math.max(z1, -p.y); }
  x0 -= 110; z0 -= 110; x1 += 110; z1 += 110; const W = x1 - x0, H = z1 - z0;
  // Added up in memory: thousands of canvas gradients would hold the graphics process up for most of a minute.
  const pools = new Uint8ClampedArray(N * N * 4), other = new Uint8ClampedArray(N * (N + F) * 4); for (const m of [pools, other]) for (let i = 3; i < m.length; i += 4) m[i] = 255;
  const blob = (m: Uint8ClampedArray, X: number, Y: number, rx: number, ry: number, col: number, a: number, core: number, y0 = 0, y1 = N) => {
    const R = col >> 16 & 255, G = col >> 8 & 255, B = col & 255;
    for (let y = Math.max(y0, Math.floor(Y - ry)); y < Math.min(y1, Y + ry); y++) for (let x = Math.max(0, Math.floor(X - rx)); x < Math.min(N, X + rx); x++) {
      const d = Math.hypot((x + 0.5 - X) / rx, (y + 0.5 - Y) / ry); if (d >= 1) continue;
      const f = a * (d < core ? 1 - 0.4 * d / core : d < 0.65 ? 0.6 - 0.44 * (d - core) / (0.65 - core) : 0.16 * (1 - d) / 0.35), i = (y * N + x) * 4; m[i] += R * f; m[i + 1] += G * f; m[i + 2] += B * f; }
  };
  for (const l of list) { const u = (l.x - x0) / W, v = (l.z - z0) / H; if (u < 0 || v < 0 || u > 1 || v > 1) continue;
    if (l.flood) blob(other, u * N, N + v * F, l.r / W * N, l.r / H * F, l.c, l.a, 0.4, N, N + F); else blob(pools, u * N, v * N, l.r / W * N, l.r / H * N, l.c, l.a, 0.3);
    if (l.glint) blob(other, u * N, v * N, 4.2 / W * N, 4.2 / H * N, l.c, 1, 0.45); }
  const tex = (m: Uint8ClampedArray, h: number) => { const t = new THREE.DataTexture(m, N, h); t.colorSpace = THREE.SRGBColorSpace; t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true; return t; }, a = tex(pools, N), b = tex(other, N + F); b.generateMipmaps = true; b.minFilter = THREE.LinearMipmapLinearFilter;
  for (const id of ['physical', 'standard', 'lambert', 'phong'] as const) Object.assign(THREE.ShaderLib[id].uniforms, { uLamps: { value: a }, uGlints: { value: b }, uCity: { value: new THREE.Vector4(x0, z0, W, H) } });
  const C = THREE.ShaderChunk as unknown as Record<string, string>;
  if (C.lights_pars_begin.includes('uLamps')) return;
  C.lights_pars_begin += `
    uniform sampler2D uLamps, uGlints; uniform vec4 uCity;`;
  C.lights_fragment_end += `
    { mat3 toView = mat3(viewMatrix); vec3 cityP = cameraPosition - vViewPosition * toView, cityN = normal * toView; vec2 cityUv = (cityP.xz + cityN.xz * 2.0 - uCity.xy) / uCity.zw;
      if (cityUv.x > 0.0 && cityUv.y > 0.0 && cityUv.x < 1.0 && cityUv.y < 0.999) {
        float high = max(cityP.y - 2.5, 0.0), face = 0.62 + 0.9 * max(cityN.y, 0.0) + 0.38 * min(cityN.y, 0.0); if (cityP.y > 9.0) face = 0.62 - 0.38 * cityN.y;
        vec3 lampC = textureLod(uLamps, cityUv, 0.0).rgb * exp(-high * 0.13) * face * 8.6;
        vec3 floodC = textureLod(uGlints, vec2(cityUv.x, 0.8 + cityUv.y * 0.2), 0.0).rgb * exp(-max(cityP.y, 0.0) / 34.0) * (1.0 - 0.75 * abs(cityN.y)) * 8.0;
        reflectedLight.directDiffuse += (lampC + floodC) * material.diffuseColor;
        #ifdef CITY_GLOSS
          if (cityN.y > 0.55 && cityP.y < 3.0) { // lamps mirrored: where the line of sight, folded at the surface, meets each height
            vec2 away = cityP.xz - cameraPosition.xz; float hc = max(cameraPosition.y - cityP.y, 0.3), dist = length(away), gloss = smoothstep(0.98, 0.25, roughnessFactor), graze = pow(1.0 - hc / sqrt(hc * hc + dist * dist), 2.0); vec3 mirror = vec3(0.0);
            vec2 shake = cityN.xz * min(dist, 40.0) * 0.16;
            float rough_ = clamp(log2(1.0 + dist * 1.15 / hc), 0.0, 1.5); for (int i = 0; i < 9; i++) { float hl = 2.2 + 1.15 * float(i); vec2 q = (cameraPosition.xz + away * (hc + hl) / hc + shake - uCity.xy) / uCity.zw; if (q.x > 0.0 && q.x < 1.0 && q.y > 0.0 && q.y < 1.0) mirror += textureLod(uGlints, vec2(q.x, q.y * 0.8), rough_).rgb; }
            reflectedLight.directSpecular += mirror * gloss * graze * 0.8; }
        #endif
      } }`;
}

/** Strings of coloured festival bulbs over the road and along the shopfronts: one draw. */
export function bulbs(k: CityKit, runs: [number, number, number][], lights: CityLight[]): THREE.Points {
  const p: number[] = [], col: number[] = [], c = new THREE.Color(), tone = [0xffb03a, 0xff4a2a, 0x46d06a, 0x4a8cff, 0xff5aa8, 0xffe08a], r = k.rng;
  const at = (s: number, l: number, h: number) => { const q = k.track.poseAt(s, l); return new THREE.Vector3(q.x, h, -q.y); };
  for (const [s0, s1, gap] of runs) for (let s = s0, n = 0; s < s1; s += gap, n++) { const a = at(s, -(k.B + 4), 10.5), b = at(s, k.B + 4, 10.5); for (let i = 0; i <= 46; i++) { const t = i / 46, q = a.clone().lerp(b, t); q.y -= 9 * t * (1 - t); p.push(q.x, q.y, q.z); c.set(n % 2 ? tone[(i + n) % 6] : 0xffc060).multiplyScalar(1.7); col.push(c.r, c.g, c.b); }
    lights.push({ x: (a.x + b.x) / 2, z: (a.z + b.z) / 2, r: 13, c: n % 2 ? 0xff9a6a : 0xffb866, a: 0.16, glint: false }); for (const side of [1, -1] as const) for (let d = 0; d < gap; d += 0.8) { const q = at(s + d, side * (k.B + 5.2), 5.1 - 0.5 * Math.sin(d / gap * 12.56) ** 2); p.push(q.x, q.y, q.z); c.set(tone[Math.floor(r.next() * 6)]).multiplyScalar(1.4); col.push(c.r, c.g, c.b); } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  const o = new THREE.Points(g, new THREE.PointsMaterial({ size: 0.42, vertexColors: true, map: dot(), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false })); o.name = 'festival bulbs'; return o;
}
function dot(): THREE.CanvasTexture { const c = document.createElement('canvas'); c.width = c.height = 32; const x = c.getContext('2d')!, g = x.createRadialGradient(16, 16, 0, 16, 16, 16); g.addColorStop(0, '#fff'); g.addColorStop(0.35, '#ccc'); g.addColorStop(1, '#000'); x.fillStyle = g; x.fillRect(0, 0, 32, 32); return new THREE.CanvasTexture(c); }

/** Upright neon and backlit shop signs standing out from the walls. */
export function neon(k: CityKit, runs: [number, number, 1 | -1][], lights: CityLight[]): void {
  const words: [string, string, number][] = [['हॉटेल', '#ff4a3a', 0xff4a3a], ['CHAI', '#ffb03a', 0xffb03a], ['औषध', '#4ae07a', 0x4ae07a], ['LODGE', '#5aa8ff', 0x5aa8ff], ['मिठाई', '#ff6ab0', 0xff6ab0], ['CAFE', '#ffe07a', 0xffe07a], ['साडी', '#c87aff', 0xc87aff], ['24 HRS', '#5af0e0', 0x5af0e0]];
  const mats = words.map(([t, c]) => { const cv = document.createElement('canvas'); cv.width = 128; cv.height = 512; const x = cv.getContext('2d')!; x.fillStyle = '#0c0a10'; x.fillRect(0, 0, 128, 512); x.strokeStyle = c; x.lineWidth = 7; x.shadowColor = c; x.shadowBlur = 16; x.strokeRect(12, 12, 104, 488); x.save(); x.translate(64, 256); x.rotate(-Math.PI / 2); x.font = 'bold 84px "Nirmala UI", sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillStyle = c; x.fillText(t, 0, 4, 440); x.fillStyle = 'rgba(255,255,255,0.55)'; x.shadowBlur = 0; x.fillText(t, 0, 4, 440); x.restore(); const m = new THREE.CanvasTexture(cv); m.colorSpace = THREE.SRGBColorSpace; m.anisotropy = 4; return new THREE.MeshBasicMaterial({ map: m, color: new THREE.Color(0.9, 0.9, 0.9), side: THREE.DoubleSide }); });
  for (const [a, b, side] of runs) for (let s = a + 6; s < b; s += 60 + k.rng.next() * 60) { const i = Math.floor(k.rng.next() * mats.length), lat = k.front(s, side, 4) + 5.3, f = k.frame(s, side, lat), q = new THREE.Vector3().applyMatrix4(f); if (!k.free(q.x, q.z, 0.3)) continue; const y = 7.6 + k.rng.next() * 3; for (const e of [0, Math.PI]) k.put(mats[i], new THREE.PlaneGeometry(1.1, 4.4), f, e ? -0.06 : 0.06, y, 0, e ? -Math.PI / 2 : Math.PI / 2, false); lights.push({ x: q.x, z: q.z, r: 8, c: words[i][2], a: 0.14, glint: true }); }
}

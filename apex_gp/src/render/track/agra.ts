import * as THREE from 'three';
import type { CityKit } from './cityKit';
import { airU, block, masonry, ribbon } from './realKit';
import { wallUv } from './grandTour';
import { chainShaderPatch } from './shaderPatch';
import { archPath, battlements, box, chhatri, cyl, onion, pierced } from './indiaKit';

/** Agra on the Seven Wonders lap (visual only): an old bazaar street, the red gate that frames the Taj, the garden of mirror pools, inlaid marble. */

const canvas = (w: number, h: number, draw: (c: CanvasRenderingContext2D) => void, srgb = true): THREE.CanvasTexture => {
  const e = document.createElement('canvas'); e.width = w; e.height = h; const c = e.getContext('2d', { willReadFrequently: true }); if (c) draw(c);
  const t = new THREE.CanvasTexture(e); t.wrapS = t.wrapT = THREE.RepeatWrapping; if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
};

/** Lime-washed plaster, 8 m a tile: hand-trowelled, rain-streaked, fallen away in places down to thin old bricks. Coloured per house. */
function plaster(): (c: number) => THREE.Material {
  let q = 77; const r = () => ((q = (q * 16807) % 2147483647) / 2147483647), N = 1024;
  const draw = (c: CanvasRenderingContext2D, height: boolean) => { q = 77;
    c.fillStyle = height ? '#b0b0b0' : '#e9e4da'; c.fillRect(0, 0, N, N);
    for (let i = 0; i < 260; i++) { const x = r() * N, y = r() * N, R = 20 + r() * 120, d = r() < 0.55, a = 0.04 + r() * 0.09; for (const ox of [-N, 0, N]) { const g = c.createRadialGradient(x + ox, y, 0, x + ox, y, R); g.addColorStop(0, d ? `rgba(90,74,58,${a})` : `rgba(255,255,250,${a})`); g.addColorStop(1, 'rgba(0,0,0,0)'); c.fillStyle = g; c.fillRect(x + ox - R, y - R, 2 * R, 2 * R); } }
    for (let i = 0; i < 13; i++) { // bare brick
      const x = 90 + r() * (N - 180), y = r() * N, w = 40 + r() * 90, h = 24 + r() * 60; c.save(); c.beginPath(); for (let k = 0; k <= 18; k++) { const a = (k / 18) * 6.2832, e = 0.7 + r() * 0.4; c.lineTo(x + Math.cos(a) * w * e, y + Math.sin(a) * h * e); } c.closePath(); c.fillStyle = height ? '#404040' : '#6b5040'; c.fill(); c.clip();
      for (let by = y - h * 1.2; by < y + h * 1.2; by += 9) for (let bx = x - w * 1.2 + (Math.round(by / 9) % 2) * 13; bx < x + w * 1.2; bx += 27) { const v = 0.75 + r() * 0.4; c.fillStyle = height ? '#707070' : `rgb(${172 * v | 0},${98 * v | 0},${70 * v | 0})`; c.fillRect(bx, by, 25, 7.4); } c.restore(); }
    for (let i = 0; i < 150; i++) { const x = r() * N, y = r() * N, L = 40 + r() * 260, g = c.createLinearGradient(0, y, 0, y + L); g.addColorStop(0, `rgba(58,46,38,${0.06 + r() * 0.17})`); g.addColorStop(1, 'rgba(58,46,38,0)'); c.fillStyle = g; c.fillRect(x, y, 1 + r() * 7, L); }
    c.strokeStyle = 'rgba(60,48,40,.35)'; for (let i = 0; i < 16; i++) { let x = r() * N, y = r() * N; c.lineWidth = 0.8 + r(); c.beginPath(); c.moveTo(x, y); for (let k = 0; k < 14; k++) { x += (r() - 0.5) * 26; y += 6 + r() * 16; c.lineTo(x, y); } c.stroke(); } };
  const mat = new THREE.MeshStandardMaterial({ map: canvas(N, N, (c) => draw(c, false)), bumpMap: canvas(512, 512, (c) => { c.scale(0.5, 0.5); draw(c, true); }, false), bumpScale: 2.2, roughness: 0.93, vertexColors: true, side: THREE.DoubleSide });
  // Age: splashed dirt at the foot, soot and rain under every ledge, patches of old paint, dust on whatever faces up.
  chainShaderPatch(mat, 'old-plaster', (sh) => { sh.uniforms.uNoise = airU.uNoise;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\n varying vec3 vWp, vWn;').replace('#include <begin_vertex>', '#include <begin_vertex>\n vWp = position; vWn = normal;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\n varying vec3 vWp, vWn; uniform sampler2D uNoise;').replace('#include <color_fragment>', `#include <color_fragment>
      { float across = abs(vWn.x) > abs(vWn.z) ? vWp.z : vWp.x; vec2 p = vec2(across, vWp.y); vec4 a = texture2D(uNoise, p / 23.0), b = texture2D(uNoise, p / vec2(3.1, 27.0)), d = texture2D(uNoise, p / 5.3);
        float foot = smoothstep(2.6, 0.0, vWp.y + 2.4 * (a.r - 0.5)), run = smoothstep(0.50, 0.72, b.g) * smoothstep(0.35, 0.65, a.g + 0.15), old = smoothstep(0.50, 0.60, a.b * 0.65 + d.r * 0.35);
        vec3 c = diffuseColor.rgb; float l = dot(c, vec3(0.35, 0.5, 0.15)); c = mix(c, vec3(l) * vec3(1.12, 1.03, 0.90) + 0.04, old * 0.55); c *= 0.80 + 0.36 * d.g; c = mix(c, vec3(0.15, 0.115, 0.085), run * 0.52); c = mix(c, vec3(0.24, 0.165, 0.105), foot * 0.72); c = mix(c, vec3(0.42, 0.33, 0.23), smoothstep(0.5, 0.95, vWn.y) * 0.55); diffuseColor.rgb = c; }`); });
  const made = new Map<number, THREE.Material>();
  return (c) => { let m = made.get(c); if (!m) { m = new THREE.MeshBasicMaterial(); m.userData.tint = { mat, color: new THREE.Color(c) }; made.set(c, m); } return m; };
}

/** White Makrana marble: big fitted slabs with hair joints, soft grey veins, warm where the light goes through, darker in the recesses. */
export function makrana(shade = 1): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ color: new THREE.Color(1, 0.955, 0.91).multiplyScalar(shade), roughness: 0.42, side: THREE.DoubleSide });
  chainShaderPatch(m, 'makrana', (sh) => { sh.uniforms.uNoise = airU.uNoise;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\n varying vec3 vWp, vWn;').replace('#include <begin_vertex>', '#include <begin_vertex>\n vWp = position; vWn = normal;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\n varying vec3 vWp, vWn; uniform sampler2D uNoise;').replace('#include <color_fragment>', `#include <color_fragment>
      { vec3 an = abs(vWn); float across = an.x > an.z ? vWp.z : vWp.x; vec2 p = an.y > 0.75 ? vWp.xz : vec2(across, vWp.y); vec2 q = p / vec2(2.8, 1.3); float row = floor(q.y); q.x += 0.5 * mod(row, 2.0); vec2 id = vec2(floor(q.x), row), f = fract(q);
        float tone = fract(sin(dot(id, vec2(12.9898, 78.233))) * 43758.5453), w = fwidth(q.x) + fwidth(q.y), joint = 1.0 - smoothstep(0.012, 0.03 + w, min(min(f.x, 1.0 - f.x) * 2.0, min(f.y, 1.0 - f.y))) ; joint *= smoothstep(0.25, 0.03, w);
        vec4 n = texture2D(uNoise, p / 9.0 + tone * 3.7), b = texture2D(uNoise, p / 31.0); float vein = smoothstep(0.045, 0.0, abs(n.r - 0.5 + 0.12 * (n.g - 0.5))) * 0.55 + smoothstep(0.03, 0.0, abs(n.b - 0.46)) * 0.3;
        diffuseColor.rgb *= 0.965 + 0.05 * tone; diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.50, 0.50, 0.53), vein * 0.20); diffuseColor.rgb *= 1.0 - joint * 0.14; diffuseColor.rgb *= mix(vec3(1.0), vec3(0.93, 0.86, 0.77), 0.55 * smoothstep(0.42, 0.72, b.g)); }`).replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n totalEmissiveRadiance += diffuseColor.rgb * vec3(0.045, 0.034, 0.026);'); });
  return m;
}

/** A panel of pietra dura: a flowering plant of coloured stones set in white marble, in a border. */
function inlay(): THREE.MeshStandardMaterial {
  const t = canvas(512, 768, (c) => { let q = 5; const r = () => ((q = (q * 16807) % 2147483647) / 2147483647);
    c.fillStyle = '#f6eee4'; c.fillRect(0, 0, 512, 768); for (let i = 0; i < 40; i++) { c.strokeStyle = `rgba(150,146,150,${0.05 + r() * 0.12})`; c.lineWidth = 1 + r() * 3; let x = r() * 512, y = r() * 768; c.beginPath(); c.moveTo(x, y); for (let k = 0; k < 8; k++) { x += (r() - 0.3) * 60; y += (r() - 0.5) * 70; c.lineTo(x, y); } c.stroke(); }
    c.strokeStyle = '#2a2624'; c.lineWidth = 7; c.strokeRect(20, 20, 472, 728); c.lineWidth = 3; c.strokeRect(62, 62, 388, 644);
    const bud = (x: number, y: number, s: number, k: string) => { for (let i = 0; i < 6; i++) { const a = i / 6 * 6.283; c.fillStyle = k; c.beginPath(); c.ellipse(x + Math.cos(a) * s * 0.6, y + Math.sin(a) * s * 0.6, s * 0.52, s * 0.3, a, 0, 7); c.fill(); c.strokeStyle = 'rgba(50,10,10,.5)'; c.lineWidth = 1; c.stroke(); } c.fillStyle = '#e9b544'; c.beginPath(); c.arc(x, y, s * 0.3, 0, 7); c.fill(); };
    const leaf = (x: number, y: number, a: number, s: number) => { c.save(); c.translate(x, y); c.rotate(a); c.fillStyle = r() < 0.5 ? '#2f6a48' : '#4d8a5c'; c.beginPath(); c.moveTo(0, 0); c.quadraticCurveTo(s * 0.5, -s * 0.3, s, 0); c.quadraticCurveTo(s * 0.5, s * 0.3, 0, 0); c.fill(); c.restore(); };
    for (let y = 41; y < 748; y += 46) for (const x of [41, 471]) { bud(x, y, 13, y % 92 < 46 ? '#b4303a' : '#2c5f9a'); leaf(x, y + 14, 1.2, 18); } for (let x = 88; x < 440; x += 46) for (const y of [41, 727]) { bud(x, y, 13, x % 92 < 46 ? '#b4303a' : '#d9822c'); leaf(x + 14, y, 0.3, 18); }
    c.fillStyle = '#8a6a4a'; c.beginPath(); c.ellipse(256, 676, 80, 15, 0, 0, 7); c.fill();
    for (const [dx, h, k] of [[0, 500, '#c0303c'], [-60, 400, '#d9822c'], [62, 420, '#b4303a'], [-108, 270, '#2c5f9a'], [112, 285, '#a8407a'], [-34, 230, '#d9822c'], [38, 210, '#2c5f9a']] as const) { c.strokeStyle = '#2f6a48'; c.lineWidth = 6; c.beginPath(); c.moveTo(256, 670); c.quadraticCurveTo(256 + dx * 0.2, 670 - h * 0.6, 256 + dx, 670 - h); c.stroke(); for (let t0 = 0.15; t0 < 0.9; t0 += 0.13) { const u = 1 - t0, x = u * u * 256 + 2 * u * t0 * (256 + dx * 0.2) + t0 * t0 * (256 + dx), y = 670 - (2 * u * t0 * h * 0.6 + t0 * t0 * h); leaf(x, y, -0.6 + r() * 0.4, 34); leaf(x, y, Math.PI + 0.6 - r() * 0.4, 34); } bud(256 + dx, 670 - h, 33, k); } });
  return new THREE.MeshStandardMaterial({ map: t, roughness: 0.35, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
}

/** Cloth of the awnings: broad stripes, faded and dusty. */
const stripes = (a: string, b: string): THREE.MeshStandardMaterial => new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: 0.95, map: canvas(256, 128, (c) => { for (let i = 0; i < 8; i++) { c.fillStyle = i % 2 ? b : a; c.fillRect(i * 32, 0, 32, 128); } for (let i = 0; i < 500; i++) { c.fillStyle = `rgba(${i % 3 ? '70,50,40' : '255,245,225'},${0.03 + (i % 7) * 0.012})`; c.fillRect((i * 97) % 256, (i * 53) % 128, 3 + (i % 9), 2 + (i % 14)); } }) });

/** Woven Andean cloth: bands of bright zigzags. */
export const woven = (): THREE.MeshStandardMaterial => new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: 1, map: canvas(128, 256, (c) => { const K = ['#b3202e', '#e08a1e', '#1f5f8c', '#7a2468', '#2c7a4c', '#efe2c4']; for (let i = 0; i < 16; i++) { c.fillStyle = K[(i * 5) % 6]; c.fillRect(0, i * 16, 128, 16); if (i % 2) { c.strokeStyle = K[(i * 5 + 3) % 6]; c.lineWidth = 3; c.beginPath(); for (let x = 0; x <= 128; x += 8) c.lineTo(x, i * 16 + (x % 16 ? 3 : 13)); c.stroke(); } } }) });
/** Old mountain thatch, 4 m a tile: thick bundles of grass, weathered grey-brown, darker towards each edge. */
export const thatch = (): THREE.MeshStandardMaterial => { const draw = (c: CanvasRenderingContext2D, b: boolean) => { let q = 9; const r = () => ((q = (q * 16807) % 2147483647) / 2147483647); c.fillStyle = b ? '#555' : '#6e5836'; c.fillRect(0, 0, 512, 512); for (let row = 0; row < 5; row++) { const y0 = row * 102.4; for (let i = 0; i < 1500; i++) { const x = r() * 512, v = 0.55 + r() * 0.6, y = y0 + r() * 34; c.strokeStyle = b ? `rgba(${230 * v | 0},${230 * v | 0},${230 * v | 0},.7)` : `rgba(${[168, 148, 122, 186][i % 4] * v | 0},${[134, 118, 104, 150][i % 4] * v | 0},${[78, 70, 72, 92][i % 4] * v | 0},.75)`; c.lineWidth = 0.8 + r() * 1.5; c.beginPath(); c.moveTo(x, y); c.lineTo(x + (r() - 0.5) * 12, y + 40 + r() * 40); c.stroke(); } const g = c.createLinearGradient(0, y0 + 74, 0, y0 + 104); g.addColorStop(0, 'rgba(30,20,10,0)'); g.addColorStop(1, 'rgba(30,20,10,.6)'); c.fillStyle = g; c.fillRect(0, y0 + 74, 512, 29); } };
  const m = new THREE.MeshStandardMaterial({ color: 0xffeed0, map: canvas(512, 512, (c) => draw(c, false)), bumpMap: canvas(512, 512, (c) => draw(c, true), false), bumpScale: 4, roughness: 1 }); return m; };

/** What a shop shows to the street, lit from inside: hanging cloth, brass, sacks of spice, sweets, bangles. */
function wares(): THREE.MeshStandardMaterial[] {
  return [0, 1, 2, 3].map((kind) => { let q = 31 + kind * 17; const r = () => ((q = (q * 16807) % 2147483647) / 2147483647);
    const t = canvas(512, 512, (c) => { const g = c.createLinearGradient(0, 0, 0, 512); g.addColorStop(0, '#7a4418'); g.addColorStop(0.5, '#5a3016'); g.addColorStop(1, '#2c1810'); c.fillStyle = g; c.fillRect(0, 0, 512, 512);
      for (let y = 110; y < 430; y += 78) { c.fillStyle = '#3a2114'; c.fillRect(0, y, 512, 9);
        for (let x = 6; x < 500;) { const w = 14 + r() * 26, h = 30 + r() * 32; if (kind === 0) { c.fillStyle = `hsl(${r() * 360},${60 + r() * 25}%,${35 + r() * 25}%)`; c.fillRect(x, y - h * 0.6, w * 1.3, h * 0.6); c.fillStyle = 'rgba(255,255,255,.18)'; c.fillRect(x, y - h * 0.6, w * 1.3, 3); } else if (kind === 1) { const v = c.createRadialGradient(x + w * 0.4, y - h * 0.5, 1, x + w / 2, y - h * 0.4, w * 0.8); v.addColorStop(0, '#fff0b0'); v.addColorStop(0.4, '#d99a34'); v.addColorStop(1, '#6a3c10'); c.fillStyle = v; c.beginPath(); c.ellipse(x + w / 2, y - h * 0.34, w * 0.5, h * 0.34, 0, 0, 7); c.fill(); c.fillRect(x + w * 0.34, y - h * 0.86, w * 0.32, h * 0.3); } else if (kind === 2) { c.fillStyle = `hsl(${[18, 38, 8, 50, 100, 28][r() * 6 | 0]},75%,${38 + r() * 18}%)`; c.beginPath(); c.moveTo(x, y); c.lineTo(x + w * 0.75, y - h * 0.8); c.lineTo(x + w * 1.5, y); c.fill(); c.fillStyle = '#b89c70'; c.fillRect(x, y - 10, w * 1.5, 10); } else { c.fillStyle = `hsl(${r() * 60 + (r() < 0.4 ? 300 : 10)},80%,${50 + r() * 15}%)`; for (let k = 0; k < 6; k++) { c.beginPath(); c.arc(x + 5 + (k % 3) * 10, y - 6 - Math.floor(k / 3) * 10, 5.4, 0, 7); c.fill(); } } x += w * 1.5 + 5; } }
      if (kind === 0) for (let i = 0; i < 9; i++) { const x = 20 + i * 54, k = r() * 360; for (let y = 0; y < 230; y += 8) { c.fillStyle = `hsl(${k},70%,${40 + 10 * Math.sin(y / 9)}%)`; c.fillRect(x + Math.sin(y / 30 + i) * 4, y, 36, 9); } c.fillStyle = '#e9bc50'; c.fillRect(x, 218, 38, 12); }
      for (const [x, y] of [[140, 60], [370, 60]]) { const v = c.createRadialGradient(x, y, 0, x, y, 210); v.addColorStop(0, 'rgba(255,214,140,.95)'); v.addColorStop(0.12, 'rgba(255,190,100,.5)'); v.addColorStop(1, 'rgba(255,170,80,0)'); c.fillStyle = v; c.fillRect(0, 0, 512, 512); } });
    return new THREE.MeshStandardMaterial({ map: t, emissive: 0xffffff, emissiveMap: t, emissiveIntensity: 0.62, roughness: 0.9 }); });
}

const square = (x: number, w: number, h: number, y: number): THREE.Path => { const p = new THREE.Path(); p.moveTo(x - w / 2, y); p.lineTo(x + w / 2, y); p.lineTo(x + w / 2, y + h); p.lineTo(x - w / 2, y + h); p.closePath(); return p; };
const archless = (w: number, h: number): THREE.Path => square(0, w, h, 0.02);

/** White marble inlaid with scrolling vines and flowers, 8 m a tile. */
export function arabesque(): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({ roughness: 0.5, side: THREE.DoubleSide, map: canvas(1024, 1024, (c) => { c.fillStyle = '#e4d9c8'; c.fillRect(0, 0, 1024, 1024); let q = 3; const r = () => ((q = (q * 16807) % 2147483647) / 2147483647); for (let i = 0; i < 300; i++) { c.fillStyle = `rgba(${i % 2 ? '120,100,80' : '255,250,240'},${r() * 0.07})`; const s = 30 + r() * 120; c.fillRect(r() * 1024, r() * 1024, s, s * 0.6); }
    const curl = (x: number, y: number, R: number, dir: number, a0: number) => { c.strokeStyle = '#4c5a48'; c.lineWidth = 7; c.beginPath(); for (let t = 0; t <= 1; t += 0.03) { const a = a0 + dir * t * 8.2, k = R * (1 - t * 0.86); c.lineTo(x + Math.cos(a) * k, y + Math.sin(a) * k); } c.stroke(); for (let t = 0.04; t < 0.8; t += 0.09) { const a = a0 + dir * t * 8.2, k = R * (1 - t * 0.86), X = x + Math.cos(a) * k, Y = y + Math.sin(a) * k; c.save(); c.translate(X, Y); c.rotate(a + dir * 0.6); c.fillStyle = '#5f7058'; c.beginPath(); c.ellipse(15, 0, 16, 6.5, 0.3, 0, 7); c.fill(); c.restore(); } for (let i = 0; i < 7; i++) { const a = i / 7 * 6.283; c.fillStyle = '#a2483c'; c.beginPath(); c.ellipse(x + Math.cos(a) * 15, y + Math.sin(a) * 15, 13, 7, a, 0, 7); c.fill(); } c.fillStyle = '#c79a45'; c.beginPath(); c.arc(x, y, 8, 0, 7); c.fill(); };
    for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) { const s = (i + j) % 2 ? 1 : -1; curl(128 + i * 256, 128 + j * 256, 118, s, s > 0 ? 0 : Math.PI); } }) });
}
/** A band of flowing black strokes on marble, after the inscriptions round the arches (a pattern, not a text). 10.4 m a tile. */
export function calligraphy(): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({ roughness: 0.45, side: THREE.DoubleSide, map: canvas(2048, 256, (c) => { c.fillStyle = '#e9e0d1'; c.fillRect(0, 0, 2048, 256); c.strokeStyle = '#2a2521'; c.lineWidth = 5; c.strokeRect(-10, 12, 2068, 232); let q = 21; const r = () => ((q = (q * 16807) % 2147483647) / 2147483647); c.lineCap = 'round'; c.strokeStyle = '#1c1917'; c.fillStyle = '#1c1917';
    for (let x = 14; x < 2030;) { const w = 60 + r() * 90; for (let i = 0; i < 3; i++) { c.lineWidth = 9 + r() * 5; const X = x + i * w / 3 + r() * 10; c.beginPath(); c.moveTo(X, 40 + r() * 26); c.quadraticCurveTo(X + 6, 120, X - 3 + r() * 6, 180 + r() * 20); c.stroke(); } c.lineWidth = 14; c.beginPath(); c.moveTo(x + w, 130 + r() * 30); c.bezierCurveTo(x + w * 0.9, 232, x + w * 0.1, 232, x, 150 + r() * 24); c.stroke(); c.lineWidth = 8; c.beginPath(); c.moveTo(x + w * 0.2, 108); c.bezierCurveTo(x + w * 0.45, 62, x + w * 0.7, 140, x + w, 86); c.stroke(); for (let i = 0; i < 4; i++) { c.save(); c.translate(x + r() * w, r() < 0.5 ? 34 + r() * 26 : 206 + r() * 16); c.rotate(0.78); c.fillRect(-5, -5, 10, 10); c.restore(); } x += w + 8; } }) });
}
/** Hand-painted signboards on one sheet of 16; `uv` picks one for a plane. */
function signs(): { mat: THREE.MeshStandardMaterial; uv: (g: THREE.BufferGeometry, pick: number) => void } {
  const T = ['SHARMA SWEETS', 'GUPTA TEXTILES', 'ROYAL TAILORS', 'AGRA MARBLE WORKS', 'GARDEN TEA HOUSE', 'SPICE CORNER', 'BANGLE BAZAAR', 'MODERN BOOK DEPOT', 'VERMA JEWELLERS', 'OLD CITY HOTEL', 'BRASS & COPPER', 'YADAV LASSI', 'SILK EMPORIUM', 'A-ONE SHOES', 'KHAN CARPETS', 'NEW LIGHT ELECTRIC'], K = [['#7d2a24', '#e6d3a2'], ['#d8c9a0', '#7a261f'], ['#1f4a52', '#e4d8b4'], ['#2c3f66', '#eadfbc'], ['#c08a2e', '#3a1d14'], ['#3d5a3a', '#eadcae'], ['#e0d6bf', '#24425e'], ['#8a4a24', '#f0e2bd']];
  const mat = new THREE.MeshStandardMaterial({ roughness: 0.8, side: THREE.DoubleSide, map: canvas(1024, 2048, (c) => { let q = 13; const r = () => ((q = (q * 16807) % 2147483647) / 2147483647); T.forEach((t, i) => { const y = i * 128, [b, f] = K[(i * 3) % 8]; c.fillStyle = b; c.fillRect(0, y, 1024, 128); c.strokeStyle = f; c.lineWidth = 5; c.strokeRect(12, y + 11, 1000, 106); c.fillStyle = f; c.textAlign = 'center'; c.textBaseline = 'middle'; c.font = `bold ${i % 3 === 1 ? 'italic ' : ''}74px ${i % 2 ? 'Georgia, serif' : 'Arial Narrow, Arial, sans-serif'}`; c.fillText(t, 512, y + 68, 940); for (let j = 0; j < 90; j++) { c.fillStyle = r() < 0.6 ? `rgba(60,42,28,${r() * 0.3})` : `rgba(220,205,180,${r() * 0.2})`; c.fillRect(r() * 1024, y + r() * 128, 2 + r() * 50, 1 + r() * 9); } for (let j = 0; j < 16; j++) { const x = r() * 1024, g = c.createLinearGradient(0, y, 0, y + 128); g.addColorStop(0, 'rgba(70,40,22,.45)'); g.addColorStop(1, 'rgba(70,40,22,0)'); c.fillStyle = g; c.fillRect(x, y, 2 + r() * 8, 60 + r() * 68); } }); }) });
  return { mat, uv: (g, pick) => { const i = Math.floor(pick * 15.99), u = g.getAttribute('uv'); for (let q = 0; q < u.count; q++) u.setY(q, 1 - (i + 1 - u.getY(q)) / 16); } };
}
/** A plainer, later house front: square barred windows, concrete balconies with iron rails and washing, coolers, pipes. */
function later(k: CityKit, f: THREE.Matrix4, W: number, bays: number, n: number, G: number, F: number, wall: THREE.Material, sh: THREE.Material): void {
  const r = k.rng, iron = k.paint(0x2a2420, 0.8), dark = k.paint(0x120d0a, 1), glass = k.paint(0x3a4448, 0.25), grey = k.paint(0x8d877c, 0.95), cooler = k.paint(0xb9b4a6, 0.8), pipe = k.paint(0x57504a, 0.8), wash = [0x9a4048, 0xb58a45, 0x4c7268, 0xcfc8b8, 0x4a5a78, 0xa8643c].map((c) => k.paint(c, 1)), bw = W / bays;
  for (let i = 0; i < n; i++) { const y = G + i * F, deck = r.next() < 0.6, a = -W / 2 + 0.4, b = W / 2 - 0.4;
    for (let q = 0; q < bays; q++) { const x = -W / 2 + (q + 0.5) * bw; k.put(r.next() < 0.5 ? dark : glass, new THREE.PlaneGeometry(1.4, 1.8), f, x, y + 2.0, -0.5, 0, false); k.put(sh, box(1.42, 0.08, 0.12), f, x, y + 1.14, -0.05, 0, false); k.put(sh, box(0.07, 1.7, 0.1), f, x, y + 2, -0.2, 0, false); k.put(wall, block(1.9, 0.12, 0.65), f, x, y + 3.02, 0.2, 0, false);
      if (r.next() < 0.5) for (let e = -0.55; e < 0.6; e += 0.18) k.put(iron, box(0.025, 1.7, 0.025), f, x + e, y + 2, 0.02, 0, false); if (r.next() < 0.22) { k.put(cooler, block(0.95, 0.7, 0.6), f, x, y + 1.45, 0.35); k.put(iron, box(0.7, 0.5, 0.02), f, x, y + 1.45, 0.66, 0, false); } }
    k.put(grey, block(W, 0.22, 0.14), f, 0, y + 0.02, 0.05, 0, false);
    if (deck) { k.put(grey, block(b - a, 0.16, 1.25), f, 0, y + 0.1, 0.62); for (let x = a; x <= b; x += 0.21) k.put(iron, box(0.025, 0.95, 0.025), f, x, y + 0.65, 1.2, 0, false); k.put(iron, box(b - a, 0.05, 0.05), f, 0, y + 1.13, 1.2, 0, false); if (r.next() < 0.7) for (let x = a + 0.6; x < b - 0.6; x += 0.7 + r.next() * 0.8) k.put(wash[Math.floor(r.next() * 6)], new THREE.PlaneGeometry(0.5 + r.next() * 0.5, 0.9 + r.next() * 0.5), f, x, y + 0.75, 1.26, 0, false); } }
  for (const e of [-1, 1]) if (r.next() < 0.6) k.put(pipe, cyl(0.055, 0.055, G + n * F, 6), f, e * (W / 2 - 0.25), (G + n * F) / 2, 0.12, 0, false);
}
/** What fills an old street: leaning poles with nests of wire, auto-rickshaws, handcarts of fruit, cows. */
export function clutter(k: CityKit, s0: number, s1: number): void {
  const r = k.rng, B = k.B, wire = k.paint(0x0e0d0c, 0.9), post = k.paint(0x6f6a62, 0.9), green = k.paint(0x2f5a3a, 0.55), yellow = k.paint(0xc79a2a, 0.55), black = k.paint(0x15130f, 0.9), wood = k.paint(0x5b412c, 1), chrome = k.paint(0xa8a49c, 0.4, 0.8), hide = [0xb9a68c, 0x8a6a4c, 0xd6cdbd, 0x3a3029].map((c) => k.paint(c, 1)), fruit = [0xb8642a, 0x9c3a2a, 0x7f8f3a, 0xc4a13a].map((c) => k.paint(c, 0.8)), glow = k.paint(0xf0c890, 0.6);
  let last: THREE.Vector3[][] | null = null;
  for (let s = s0; s < s1; s += 27) { const tops: THREE.Vector3[][] = []; for (const side of [1, -1] as const) { const f = k.frame(s + side * 5, side, B + 1.1), h = 8.6; k.put(post, cyl(0.1, 0.16, h, 8).rotateZ((r.next() - 0.5) * 0.05), f, 0, h / 2, 0); k.put(post, box(2.2, 0.1, 0.1), f, 0, h - 0.7, 0); k.put(post, box(1.5, 0.1, 0.1), f, 0, h - 1.5, 0); k.put(black, block(0.7, 0.9, 0.45), f, 0.35, h - 2.6, 0.2); k.put(glow, block(0.3, 0.12, 0.7), f, 0, h - 0.2, 0.9);
      for (let i = 0; i < 4; i++) k.put(wire, new THREE.TorusGeometry(0.3 + r.next() * 0.22, 0.025, 4, 12).rotateX(r.next()).rotateY(r.next() * 3), f, (r.next() - 0.5) * 0.5, h - 1.6 - r.next() * 0.9, 0.15, 0, false);
      const at = [-1.0, -0.55, 0.5, 0.95, -0.7, 0.65].map((x, i) => new THREE.Vector3(x, h - (i < 4 ? 0.62 : 1.42), 0).applyMatrix4(f)); tops.push(at);
      for (let i = 0; i < 4; i++) { const a = at[i], b = new THREE.Vector3((r.next() - 0.5) * 14, 5 + r.next() * 5, -2.4).applyMatrix4(f); run(k, wire, a, b, 0.7 + r.next() * 0.8); } }
    if (last) for (const q of [0, 1]) for (let i = 0; i < 6; i++) run(k, wire, last[q][i], tops[q][i], 0.7 + r.next() * 1.1);
    if (Math.floor(s / 27) % 2) for (let i = 0; i < 3; i++) run(k, wire, tops[0][i], tops[1][5 - i], 0.8 + r.next() * 0.8); last = tops; }
  for (const side of [1, -1] as const) for (let s = s0 + 8; s < s1; s += 9 + r.next() * 13) { const q = r.next(), f = k.frame(s, side, B + 1.75);
    if (q < 0.52) { // auto-rickshaw
      k.put(green, block(2.5, 0.75, 1.3, 0.08), f, 0, 0.75, 0); k.put(green, block(0.75, 0.9, 1.1, 0.2), f, 1.3, 0.85, 0); k.put(yellow, block(2.35, 0.42, 1.38, 0.16), f, -0.12, 1.82, 0); k.put(yellow, block(0.1, 0.75, 1.3), f, -1.24, 1.35, 0); for (const z of [-0.62, 0.62]) { k.put(black, box(0.06, 0.72, 0.06), f, 0.95, 1.38, z); k.put(black, box(0.06, 0.6, 0.06), f, -0.2, 1.36, z); } k.put(black, block(0.7, 0.55, 1.1), f, -0.8, 1.2, 0); k.put(k.paint(0x5a6668, 0.15), new THREE.PlaneGeometry(1.1, 0.65).rotateY(Math.PI / 2), f, 1.02, 1.4, 0, 0, false); for (const [x, z] of [[1.35, 0], [-0.75, 0.6], [-0.75, -0.6]]) k.put(black, new THREE.CylinderGeometry(0.27, 0.27, 0.15, 14).rotateX(Math.PI / 2), f, x, 0.27, z); k.put(chrome, new THREE.SphereGeometry(0.11, 8, 6), f, 1.7, 0.95, 0);
    } else if (q < 0.82) { // fruit cart
      k.put(wood, block(2.0, 0.12, 1.15), f, 0, 0.95, 0); for (const x of [-0.6, 0.6]) for (const z of [-0.55, 0.55]) k.put(black, new THREE.TorusGeometry(0.36, 0.035, 5, 16), f, x, 0.4, z); const m = fruit[Math.floor(r.next() * 4)], m2 = fruit[Math.floor(r.next() * 4)]; for (let i = 0; i < 44; i++) { const x = (r.next() - 0.5) * 1.7, z = (r.next() - 0.5) * 0.9; k.put(x < 0 ? m : m2, new THREE.IcosahedronGeometry(0.1, 1), f, x, 1.06 + 0.26 * (1 - Math.abs(z) * 1.7) * r.next(), z, 0, false); } for (const x of [-0.95, 0.95]) k.put(wood, box(0.05, 1.3, 0.05), f, x, 1.6, -0.5); k.put(k.paint(0x8a7a5a, 1), new THREE.PlaneGeometry(2.4, 1.7).rotateX(-1.4), f, 0, 2.25, 0);
    } else { // a cow, in no hurry
      const m = hide[Math.floor(r.next() * 4)], g = (w: number, h: number, d: number) => new THREE.SphereGeometry(0.5, 14, 10).scale(w, h, d); k.put(m, g(1.75, 0.85, 0.72), f, 0, 1.12, 0); k.put(m, g(0.6, 0.5, 0.45), f, 0.45, 1.52, 0); k.put(m, g(0.85, 0.55, 0.4).rotateZ(0.5), f, 0.95, 1.35, 0); k.put(m, g(0.62, 0.32, 0.3).rotateZ(-0.6), f, 1.42, 1.45, 0); for (const [x, z] of [[0.55, 0.2], [0.62, -0.2], [-0.6, 0.2], [-0.52, -0.2]]) k.put(m, cyl(0.1, 0.065, 0.9, 7), f, x, 0.45, z); for (const e of [-1, 1]) { k.put(m, g(0.1, 0.12, 0.34), f, 1.25, 1.62, e * 0.22); k.put(k.paint(0x4a4038, 0.7), new THREE.TorusGeometry(0.16, 0.028, 5, 8, 1.9).rotateY(Math.PI / 2), f, 1.24, 1.72, e * 0.08); } k.rod(m, f, new THREE.Vector3(-0.85, 1.3, 0), new THREE.Vector3(-0.95, 0.5, 0), 0.03);
    } }
}
/** A sagging wire between two world points. */
function run(k: CityKit, m: THREE.Material, a: THREE.Vector3, b: THREE.Vector3, sag: number): void { const c = a.clone().add(b).multiplyScalar(0.5); c.y -= sag * 2; k.put(m, new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(a, c, b), 9, 0.022, 3), new THREE.Matrix4(), 0, 0, 0, 0, false); }

/** The bazaar from s0 to s1, both sides: every house its own colour and height, arched windows, bays, awnings and lit shops. `inner` says how much the street front stretches or squeezes at s. */
export function bazaar(k: CityKit, s0: number, s1: number, inner: (s: number, side: 1 | -1) => number): void {
  const r = k.rng, B = k.B, tone = plaster(), shop = wares(), cloth = [stripes('#8c3a38', '#cdbfa2'), stripes('#a8762f', '#cbbd9e'), stripes('#3f6462', '#c6bb9f'), stripes('#7c6a4a', '#b9a988'), stripes('#5a6a78', '#c2b8a2')];
  const COLS = [0xc99a5e, 0xb57a62, 0xd6c7a6, 0xc4a472, 0x8fa39c, 0xd9cfba, 0xa9684a, 0xbf8f7c, 0xcdb88e, 0x9aa07e, 0xb98a50, 0xd2c2ae], cream = tone(0xd2c3a6), dark = k.paint(0x120d0a, 1), lit = k.paint(0x3a2314, 0.9), brass = k.paint(0xc99236, 0.4, 0.8), wood = k.paint(0x4a3122, 0.9), tank = k.paint(0x17191b, 0.7), boards = signs(), shutters = [0x41584e, 0x4a5c66, 0x57382a, 0x6a5338, 0x4b4a3a].map((c) => k.paint(c, 0.85));
  let last = -1;
  for (const side of [1, -1] as const) for (let s = s0; s < s1;) {
    const W = 8.5 + r.next() * 6, stretch = inner(s, side), f = k.frame(s + (W * stretch) / 2, side, B + 3.5 + r.next() * 1.9), n = r.next() < 0.3 ? 2 : r.next() < 0.7 ? 3 : 4, plain = r.next() < 0.42, G = 4.4, F = 3.25 + r.next() * 0.8, H = n * F, D = 11; let ci = Math.floor(r.next() * COLS.length); if (ci === last) ci = (ci + 3) % COLS.length; last = ci;
    const wall = tone(COLS[ci]), bays = Math.max(2, Math.round(W / 2.9)), bw = W / bays, bay = r.next() < 0.62 ? Math.floor(r.next() * (bays - 1)) + (bays % 2 ? 0 : 0.5) : -9, sh = shutters[Math.floor(r.next() * 5)];
    const put = (m: THREE.Material, g: THREE.BufferGeometry, x: number, y: number, z: number, ry = 0, cast = false) => k.put(m, g, f, x, y, z, ry, cast);
    put(wall, block(W, H + G, D - 0.8), 0, (H + G) / 2, -D / 2 - 0.4, 0, true); // the body, behind the open windows
    const holes: THREE.Path[] = []; for (let i = 0; i < n; i++) for (let b = 0; b < bays; b++) holes.push(plain ? square(-W / 2 + (b + 0.5) * bw, 1.3, 1.7, i * F + 1.15) : archPath(-W / 2 + (b + 0.5) * bw, 1.25, 2.35, i * F + 0.75));
    put(wall, wallUv(pierced(W, H, 0.7, holes)), 0, G, -0.35, 0, true);
    if (plain) later(k, f, W, bays, n, G, F, wall, sh);
    else for (let i = 0; i < n; i++) {
      const y = G + i * F; put(cream, block(W + 0.2, 0.22, 0.95), 0, y + 0.02, 0.1); put(cream, block(W, 0.12, 0.2), 0, y + 0.5, 0.06);
      for (let b = 0; b < bays; b++) { const x = -W / 2 + (b + 0.5) * bw, on = r.next() < 0.45;
        put(cream, wallUv(pierced(1.75, 2.95, 0.14, [archPath(0, 1.25, 2.35, 0.2)])), x, y + 0.55, 0.05); put(on ? lit : dark, new THREE.PlaneGeometry(1.4, 2.5), x, y + 2.0, -0.62);
        if (on) for (const e of [-0.31, 0, 0.31]) put(wood, box(0.05, 2.3, 0.05), x + e, y + 1.9, -0.5); else put(sh, block(0.56, 1.75, 0.06), x - 0.32, y + 1.62, -0.36, 0.0);
        const a = r.next() * 1.3 + 0.4; for (const e of [-1, 1]) put(sh, block(0.62, 1.8, 0.05).translate(e * 0.31, 0, 0), x + e * 0.63, y + 1.65, 0.16, -e * (a - 1.3)); }
      put(cream, block(W + 0.3, 0.1, 1.15).rotateX(0.32), 0, y + F - 0.32, 0.5, 0, true); // the sloping stone eave
      for (let x = -W / 2 + 0.5; x < W / 2; x += 1.45) put(cream, box(0.14, 0.4, 0.5), x, y + F - 0.55, 0.22);
    }
    if (bay > -5 && !plain) for (let i = 0; i < Math.min(2, n - 1); i++) { // a carved bay leaning out over the street
      const x = -W / 2 + (bay + 0.5) * bw, y = G + i * F + 0.35, z = 0.95; for (const e of [-1, 1]) { put(cream, box(0.16, 2.5, 0.16), x + e * 1.1, y + 1.25, z + 0.85); put(cream, box(0.16, 2.5, 0.16), x + e * 0.38, y + 1.25, z + 0.85); }
      put(cream, block(2.5, 0.2, 2.0), x, y, z - 0.05, 0, true); put(cream, block(2.4, 0.8, 0.12), x, y + 0.5, z + 0.86); for (const e of [-1, 1]) put(cream, block(0.12, 0.8, 1.8), x + e * 1.14, y + 0.5, z); put(cream, wallUv(pierced(2.4, 0.7, 0.14, [])), x, y + 2.35, z + 0.86);
      put(lit, new THREE.PlaneGeometry(2.0, 1.6), x, y + 1.6, z - 0.55); put(cream, block(3.0, 0.14, 2.5, 0.12), x, y + 3.02, z, 0, true); if (i === Math.min(2, n - 1) - 1) { put(cream, onion(0.95, 1.05, 14, 0.4), x, y + 3.1, z); } for (const e of [-1, 0, 1]) put(cream, block(0.22, 0.9, 1.3, 0.05).rotateX(0.5), x + e * 0.95, y - 0.55, z - 0.35); }
    // Roof line, and what stands on it.
    if (plain) { put(wall, block(W, 1.05, 0.2), 0, G + H + 0.5, 0); } else battlements(k, cream, f, -W / 2, W / 2, G + H, -0.35, 0.3, 0.9, 0.75); put(cream, block(W + 0.3, 0.3, 0.9), 0, G + H - 0.1, 0, 0, true);
    { const q = r.next(), y = G + H; if (q < 0.3) chhatri(k, f, (r.next() - 0.5) * (W - 4), y, -3, 1.6, wall, cream, 4, true); else if (q < 0.55) { put(tank, cyl(0.75, 0.8, 1.5, 14), W * 0.2, y + 2.6, -3); put(tank, cyl(0.3, 0.75, 0.3, 14), W * 0.2, y + 3.5, -3); for (const e of [-0.6, 0.6]) for (const z of [-3.6, -2.4]) put(wood, box(0.12, 1.9, 0.12), W * 0.2 + e, y + 0.95, z); put(wall, block(W * 0.5, 2.8, 4), -W * 0.2, y + 1.4, -6, 0, true); } else if (q < 0.7) for (let i = 0; i < 7; i++) { put(k.paint([0x9a4048, 0xb58a45, 0x4c7268, 0xcfc8b8, 0x5f5a78][i % 5], 0.95), new THREE.PlaneGeometry(0.8, 1.2), -W / 2 + 1 + i * (W - 2) / 6, y + 1.3, -1.6 - (i % 2) * 0.1); } }
    { const g = new THREE.PlaneGeometry(Math.min(W - 1, 7.4), 0.95); boards.uv(g, r.next()); put(boards.mat, g, (r.next() - 0.5) * 0.6, G + 0.22, 0.62); if (r.next() < 0.6) { const h = 2.1 + r.next() * 1.6, x = (r.next() - 0.5) * (W - 2), b = new THREE.PlaneGeometry(h, 0.9).rotateZ(Math.PI / 2); boards.uv(b, r.next()); for (const e of [-1, 1]) put(boards.mat, b.clone().rotateY(e * Math.PI / 2), x + e * 0.05, G + 2.4 + r.next(), 1.25, 0); put(wood, box(0.07, 0.07, 1.4), x, G + 3.6, 0.7); } }
    // The shop: piers and a scalloped arch, goods at the back, a counter, an awning on poles.
    const shops = W > 11 ? 2 : 1, w = W / shops; for (let i = 0; i < shops; i++) { const x = -W / 2 + (i + 0.5) * w, c = cloth[Math.floor(r.next() * cloth.length)];
      put(wall, wallUv(pierced(w, G, 0.7, [archPath(0, w - 1.5, G - 0.55, 0.05)])), x, 0, -0.35, 0, true); put(cream, wallUv(pierced(w - 1.0, G - 0.2, 0.12, [archPath(0, w - 1.5, G - 0.55, 0.05)])), x, 0, 0.06); put(shop[Math.floor(r.next() * 4)], new THREE.PlaneGeometry(w - 0.8, G), x, G / 2, -0.75);
      put(wood, block(w - 2, 0.85, 1.1), x, 0.42, 0.75, 0, true); for (let j = 0; j < 7; j++) { const px = x + (j / 6 - 0.5) * (w - 2.8), q = r.next(); if (q < 0.55) put(k.paint([0xd2461e, 0xe0a020, 0x8a2a16, 0xc8b030, 0x5a7a2a][Math.floor(r.next() * 5)], 1), new THREE.ConeGeometry(0.3, 0.42, 9), px, 1.06, 0.8); else { put(brass, new THREE.SphereGeometry(0.21, 9, 7), px, 1.05, 0.75); put(brass, cyl(0.09, 0.13, 0.2, 8), px, 1.29, 0.75); } }
      const a = new THREE.PlaneGeometry(w - 0.3, 3.3, 10, 6), p = a.getAttribute('position'); for (let q = 0; q < p.count; q++) { const v = 0.5 - p.getY(q) / 3.3, u = p.getX(q) / (w - 0.3); p.setXYZ(q, p.getX(q), 3.95 - v * 1.15 - 0.26 * Math.sin(v * Math.PI) - 0.1 * Math.cos(u * 12.566) * v, 0.1 + v * 3.2); } a.computeVertexNormals(); put(c, a, x, 0, 0, 0, true);
      const v = new THREE.PlaneGeometry(w - 0.3, 0.45, 16, 1), vp = v.getAttribute('position'); for (let q = 17; q < vp.count; q++) vp.setY(q, vp.getY(q) + (q % 2 ? 0.14 : 0)); put(c, v, x, 2.6, 3.3); for (const e of [-1, 1]) put(wood, cyl(0.05, 0.05, 2.75, 6), x + e * (w / 2 - 0.35), 1.37, 3.25);
      put(k.paint(0xffd08a, 0.5, 0, 2), new THREE.SphereGeometry(0.17, 8, 6), x, 2.95, 1.3); k.light(f, x, 2.9, 1.5); }
    s += (W + 0.12) * stretch;
  }
}

/** The street behind the street: taller plain houses, water tanks and domes, so there is always more city. */
export function backStreets(k: CityKit, s0: number, s1: number): void {
  const r = k.rng, tone = plaster(), dark = k.paint(0x2a1b15, 1), lit = k.paint(0x3a2314, 0.9), cream = tone(0xd2c3a6);
  for (const side of [1, -1] as const) for (let row = 0; row < 3; row++) for (let s = s0; s < s1; s += 13 + r.next() * 8) { const f = k.frame(s, side, k.B + 24 + row * 17 + r.next() * 5), o = new THREE.Vector3().setFromMatrixPosition(f); if (k.distance(o.x, o.z) < k.B + 20) continue; const w = 10 + r.next() * 6, h = 13 + row * 4 + r.next() * 9, m = tone([0xc09a74, 0xcbb890, 0xae7f68, 0xb0b09c, 0xc09f66][Math.floor(r.next() * 5)]);
    k.put(m, block(w, h, 11), f, 0, h / 2, 0); k.put(cream, block(w + 0.4, 0.4, 11.4), f, 0, h, 0); for (let y = 2.4; y < h - 2; y += 3.5) for (let x = -w / 2 + 1.6; x < w / 2 - 1; x += 2.6) k.put(r.next() < 0.3 ? lit : dark, new THREE.PlaneGeometry(1.1, 1.8), f, x, y + 0.6, 5.55, 0, false);
    const q = r.next(); if (q < 0.25) chhatri(k, f, 0, h, 0, 2.4, m, cream, 8, true); else if (q < 0.34) { k.put(cream, cyl(3.4, 3.5, 3, 20), f, 0, h + 1.5, 0); k.put(cream, onion(3.8, 1.2, 22), f, 0, h + 3, 0); } else if (q < 0.7) k.put(m, block(w * 0.45, 3, 4), f, w * 0.2, h + 1.5, -2); }
}

/** A great red gate across the road: sandstone framed in white marble, inlaid spandrels, corner towers with white kiosks, a row of small domes. */
export function redGate(k: CityKit, s: number, big: boolean): void {
  const p = k.track.poseAt(s, 0), f = k.at(p.x, -p.y, p.heading + Math.PI / 2).multiply(new THREE.Matrix4().makeTranslation(0, -0.4, 0)), red = masonry(661, [164, 98, 74], 18, 0, 0.75), deep = masonry(673, [128, 72, 55], 18, 0, 0.75), white = makrana(0.86), carved = arabesque(), script = calligraphy(), S = big ? 1 : 0.8;
  const A = 2 * k.B + 1.6, W = A + 26 * S, H = 33 * S, D = 15 * S, arch = (w: number, h: number) => archPath(0, w, h, 0.02), top = H - 7 * S;
  k.put(red, wallUv(pierced(W, H, D, [arch(A, top)])), f, 0, 0, 0);
  for (const z of [-1, 1]) {
    k.put(white, wallUv(pierced(A + 5.4, H - 1.3, 0.3, [archless(A + 3.2, H - 2.6)])), f, 0, 0, z * (D / 2 + 0.12), 0, false); k.put(carved, wallUv(pierced(A + 0.6, H - 4.6, 0.2, [arch(A - 0.1, top + 0.05)])), f, 0, 0, z * (D / 2 + 0.2), 0, false); k.put(white, wallUv(pierced(A + 1.3, top + 0.9, 0.36, [arch(A, top)])), f, 0, 0, z * (D / 2 + 0.1), 0, false);
    k.put(deep, wallUv(pierced(A + 3.2, H - 3.1, 0.16, [arch(A + 0.6, top + 0.3)])), f, 0, 0, z * (D / 2 + 0.08), 0, false);
    if (z > 9) for (const e of [-1, 1]) for (let ring = 0; ring < 3; ring++) for (let i = 0; i < 8 - ring * 2; i++) { const a = i / (8 - ring * 2) * 6.283, R = (2.1 - ring * 0.75) * S; k.put(ring === 1 ? k.paint(0x2f6a58, 0.8) : white, new THREE.CircleGeometry(0.42 * S, 8).scale(1.4, 0.7, 1).rotateZ(a), f, e * (A / 2 - 2.6 * S) + Math.cos(a) * R, H - 6.2 * S + Math.sin(a) * R, z * (D / 2 + 0.3), z < 0 ? Math.PI : 0, false); }
    for (const e of [-1, 1]) { const g = new THREE.PlaneGeometry(H - 3.4, 1.3).rotateZ(Math.PI / 2), u = g.getAttribute('uv'); for (let i = 0; i < u.count; i++) u.setX(i, u.getX(i) * (H - 3.4) / 10.4); k.put(script, g, f, e * (A / 2 + 1.0), (H - 3.4) / 2, z * (D / 2 + 0.34), z < 0 ? Math.PI : 0, false); }
    { const g = new THREE.PlaneGeometry(A + 3.2, 1.3), u = g.getAttribute('uv'); for (let i = 0; i < u.count; i++) u.setX(i, u.getX(i) * (A + 3.2) / 10.4); k.put(script, g, f, 0, H - 3.35, z * (D / 2 + 0.34), z < 0 ? Math.PI : 0, false); }
    for (const e of [-1, 1]) for (const y of [1.2, H * 0.42]) { const x = e * (A / 2 + 7.6 * S), h = H * 0.33; k.put(white, wallUv(pierced(6.4 * S, h + 1, 0.3, [archPath(0, 4.6 * S, h, 0.3)])), f, x, y, z * (D / 2 + 0.12), 0, false); k.put(deep, block(4.8 * S, h, 0.1), f, x, y + h / 2, z * (D / 2 + 0.05), 0, false); k.put(deep, wallUv(pierced(4.6 * S, h * 0.6, 0.3, [archPath(0, 2 * S, h * 0.42, 0.2)])), f, x, y, z * (D / 2 + 0.25), 0, false); }
    const n = 11, w = A + 3; for (let i = 0; i < n; i++) chhatri(k, f, -w / 2 + (i + 0.5) * w / n, H + 0.3, z * (D / 2 - 1.6), 1.25 * S, red, white, 4, true); battlements(k, red, f, -W / 2, W / 2, H, z * (D / 2 - 0.3), 0.6, 1.5, 1.1);
  }
  k.put(white, block(W + 0.6, 0.45, D + 0.6), f, 0, H + 0.05, 0);
  for (const e of [-1, 1]) for (const z of [-1, 1]) { const x = e * W / 2, zz = z * D / 2; k.put(red, new THREE.CylinderGeometry(3 * S, 3.5 * S, H + 3, 8).rotateY(Math.PI / 8), f, x, (H + 3) / 2, zz); for (const y of [0.3, 0.55, 0.8]) k.put(white, new THREE.CylinderGeometry(3.5 * S, 3.5 * S, 0.5, 8).rotateY(Math.PI / 8), f, x, H * y, zz, 0, false); k.put(white, new THREE.CylinderGeometry(4.2 * S, 3.2 * S, 1, 8).rotateY(Math.PI / 8), f, x, H + 3.2, zz); chhatri(k, f, x, H + 3.7, zz, 3.4 * S, red, white, 8, true); }
  // Walls running off both sides, with blind arches.
  for (const e of [-1, 1]) { const l = big ? 120 : 26, x = e * (W / 2 + l / 2), h = big ? 9 : 14; k.put(red, block(l, h, 2.4), f, x, h / 2, 0); battlements(k, deep, f, x - l / 2, x + l / 2, h, 0, 2.4, 2.2, 1.3); for (const z of [-1, 1]) for (let q = 4; q < l; q += 6) k.put(white, wallUv(pierced(4.6, h - 2, 0.2, [archPath(0, 3.6, h - 3, 0.2)])), f, e * (W / 2 + q), 0.2, z * 1.25, 0, false); }
  for (const e of [-1, 1]) k.light(f, e * (A / 2 - 1), 6, 0);
}

/** Inlaid flower panels in white frames along the plinth faces: `faces` = [x, z, heading of the face's outward side, length, height]. */
export function flowerWall(k: CityKit, faces: [number, number, number, number, number][]): void {
  const pic = inlay(), white = makrana(), gold = k.paint(0xb98a3a, 0.5, 0.5);
  for (const [x, z, a, len, h] of faces) { const f = k.at(x, z, a), n = Math.round(len / 9.6), w = len / n;
    k.put(white, block(len + 1, 0.8, 1.6), f, 0, 0.4, 0.3); k.put(white, block(len + 1, 0.55, 1.2), f, 0, h - 0.1, 0.2); k.put(gold, box(len, 0.12, 0.1), f, 0, h - 0.62, 0.55, 0, false);
    for (let i = 0; i < n; i++) { const X = -len / 2 + (i + 0.5) * w, ph = h - 2.4, g = new THREE.PlaneGeometry(ph * 0.66, ph); k.put(white, wallUv(pierced(w - 0.5, h - 1, 0.5, [archPath(0, ph * 0.66 + 0.7, h - 1.6, 0.1)])), f, X, 0.7, 0.15); k.put(pic, g, f, X, 0.9 + ph / 2, 0.06, 0, false); } }
}

/** The garden between the gate and the Taj: marble kerbs, star-pattern paths; returns the pools' outlines in world (x, z). */
export function charbagh(k: CityKit, s0: number, s1: number): [number, number][][] {
  const B = k.B, white = makrana(), sand = masonry(691, [160, 106, 82], 16, 0, 0.7), pools: [number, number][][] = [];
  sand.polygonOffset = true; sand.polygonOffsetFactor = -2; sand.polygonOffsetUnits = -4;
  const pav = masonry(661, [164, 98, 74], 18, 0, 0.75);
  for (const side of [1, -1] as const) {
    const P = (s: number, lat: number): [number, number] => { const p = k.track.poseAt(s, side * lat); return [p.x, -p.y]; }; pools.push([P(s0, B + 2.4), P(s1, B + 2.4), P(s1, B + 13), P(s0, B + 13)]);
    k.group.add(ribbon(k, white, s0, s1, side, [[B + 1.3, 0], [B + 1.3, 0.62], [B + 2.5, 0.62], [B + 2.5, 0.05]]), ribbon(k, white, s0, s1, side, [[B + 12.9, 0.05], [B + 12.9, 0.62], [B + 14.1, 0.62], [B + 14.1, 0]]), ribbon(k, sand, s0 - 4, s1 + 4, side, [[B + 14.1, 0.05], [B + 19, 0.05]]));
    for (const s of [s0, s1]) k.put(white, block(1.2, 0.62, 12.6), k.frame(s, side, B + 7.7), 0, 0.31, 0);
    for (let s = s0 + 20; s < s1; s += 46) { const f = k.frame(s, side, B + 34); k.put(sand, block(2.6, 0.12, 30), f, 0, 0.06, 0, 0, false); for (const e of [-1, 1]) for (const l of [B + 19.5, B + 33]) { const g = k.frame(s + e * 3, side, l); k.put(white, block(1, 0.9, 1, 0.1), g, 0, 0.45, 0); k.put(white, new THREE.CylinderGeometry(0.75, 0.4, 0.7, 12), g, 0, 1.2, 0); k.put(k.paint(0x2f6a34, 1), new THREE.IcosahedronGeometry(0.85, 1), g, 0, 1.9, 0); } }
    // Pavilions of red stone and white domes at the garden's far wall.
    for (const s of [s0 + 14, s1 - 20]) { const f = k.frame(s, side, B + 74); chhatri(k, f, 0, 7, 0, 5, pav, white, 8, true); k.put(pav, new THREE.CylinderGeometry(6.4, 7, 7, 8), f, 0, 3.5, 0); }
  }
  return pools;
}

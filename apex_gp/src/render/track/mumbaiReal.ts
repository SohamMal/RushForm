import * as THREE from 'three';
import { Rng } from '../../sim/math/rng';
import type { CityKit, Facade, Frame } from './cityKit';
import { airU } from './realKit';
import { MUMBAI_NIGHT } from './mumbaiNight';
import { chainShaderPatch } from './shaderPatch';

/**
 * Lifelike Mumbai (visual only): walls with recessed windows, shutters, grilles and washing, stained by the monsoon;
 * overhead wires, taxis and buses. Our own designs throughout.
 */
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
type Ctx2 = CanvasRenderingContext2D;
const pick = <T>(r: Rng, a: readonly T[]): T => a[Math.floor(r.next() * a.length)];

/** Soot, damp and rain streaks that follow the building in the world, so no two walls are stained alike. */
export function weathered(m: THREE.Material, amount = 1): void {
  chainShaderPatch(m, `mumbai-weather-${amount}`, (sh) => {
    sh.uniforms.uNoise = airU.uNoise;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\n varying vec3 vWp, vWn;').replace('#include <begin_vertex>', '#include <begin_vertex>\n vWp = position; vWn = normal;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\n varying vec3 vWp, vWn; uniform sampler2D uNoise;')
      .replace('#include <color_fragment>', `#include <color_fragment>
      { vec2 h = vec2(vWp.x + vWp.z * 0.73, vWp.y); float up = abs(vWn.y);
        vec4 a = texture2D(uNoise, mix(h, vWp.xz, step(0.7, up)) / 47.0), b = texture2D(uNoise, vec2(h.x / 9.0, h.y / 90.0)), c = texture2D(uNoise, mix(h, vWp.xz, step(0.7, up)) / 5.1);
        float streak = smoothstep(0.55, 0.80, b.g * 0.75 + a.b * 0.25) * (1.0 - up), foot = smoothstep(7.0, 0.0, vWp.y) * smoothstep(0.35, 0.7, c.r * 0.5 + a.g * 0.5);
        float k = ${amount.toFixed(2)};
        diffuseColor.rgb *= 1.0 + k * ((a.r - 0.5) * 0.55 + (c.g - 0.5) * 0.26);
        diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.34, 0.35, 0.33), k * clamp(streak * 0.75 + foot * 0.5, 0.0, 0.9));
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(dot(diffuseColor.rgb, vec3(0.33))) * vec3(1.04, 1.0, 0.92), k * 0.35 * smoothstep(0.45, 0.7, a.a)); }`);
  });
}

/** One wall picture drawn on four sheets at once: colour, light from inside, shine and depth. */
class Pen {
  constructor(readonly c: Ctx2, readonly l: Ctx2, readonly g: Ctx2, readonly h: Ctx2, readonly r: Rng, readonly W: number, readonly H: number) {}
  /** Solid part of the wall: colour, depth 0-255 (128 = wall face). */
  rect(x: number, y: number, w: number, h: number, col: string, depth = 128, rough = 235): void {
    this.c.fillStyle = col; this.c.fillRect(x, y, w, h); this.l.fillStyle = '#000'; this.l.fillRect(x, y, w, h);
    this.h.fillStyle = `rgb(${depth},${depth},${depth})`; this.h.fillRect(x, y, w, h); this.g.fillStyle = `rgb(0,${rough},0)`; this.g.fillRect(x, y, w, h);
  }
  /** Soft shadow under something that sticks out. */
  shade(x: number, y: number, w: number, h: number, a = 0.5): void { const q = this.c.createLinearGradient(0, y, 0, y + h); q.addColorStop(0, `rgba(18,14,12,${a})`); q.addColorStop(1, 'rgba(18,14,12,0)'); this.c.fillStyle = q; this.c.fillRect(x, y, w, h); }
  /** Dirty water run down from a ledge or an air conditioner. */
  drip(x: number, y: number, w: number, h: number, n = 5): void { for (let i = 0; i < n; i++) { const X = x + this.r.next() * w, L = h * (0.4 + this.r.next()), q = this.c.createLinearGradient(0, y, 0, y + L); q.addColorStop(0, `rgba(34,30,25,${0.16 + this.r.next() * 0.3})`); q.addColorStop(1, 'rgba(34,30,25,0)'); this.c.fillStyle = q; this.c.fillRect(X, y, 2 + this.r.next() * 7, L); } }
  /** What is seen through an opening: dark room, curtain, reflected evening sky, or a lit room. `path` clips to the opening. */
  glass(x: number, y: number, w: number, h: number, lit: number, path?: (c: Ctx2) => void): void {
    const { c, l, g, h: d, r } = this, on = r.next() < (MUMBAI_NIGHT ? Math.min(0.5, lit * 1.4 + 0.1) : lit), tube = r.next() < (MUMBAI_NIGHT ? 0.26 : 0.45), warm = tube ? '205,222,214' : pick(r, ['255,190,110', '255,205,140', '240,168,92']), curtain = r.next();
    for (const q of [c, l, g, d]) { q.save(); q.beginPath(); if (path) path(q); else q.rect(x, y, w, h); q.clip(); }
    d.fillStyle = '#2c2c2c'; d.fillRect(x, y, w, h); g.fillStyle = 'rgb(0,34,0)'; g.fillRect(x, y, w, h); l.fillStyle = '#000'; l.fillRect(x, y, w, h);
    const room = c.createLinearGradient(0, y, 0, y + h); room.addColorStop(0, '#0d1013'); room.addColorStop(1, '#23262a'); c.fillStyle = room; c.fillRect(x, y, w, h);
    // Reflected sky: brighter towards the top, broken by the buildings opposite.
    const sky = r.next(); if (sky < 0.6 && !MUMBAI_NIGHT) { const q = c.createLinearGradient(x, y, x + w * 0.5, y + h); q.addColorStop(0, `rgba(176,190,204,${0.25 + sky * 0.6})`); q.addColorStop(0.5 + r.next() * 0.2, `rgba(150,150,150,${sky * 0.4})`); q.addColorStop(0.75, 'rgba(60,60,64,0.05)'); c.fillStyle = q; c.fillRect(x, y, w, h); }
    if (on) { const q = l.createRadialGradient(x + w * (0.3 + r.next() * 0.4), y + h * 0.12, 1, x + w / 2, y + h * 0.4, Math.max(w, h) * 0.85), a = 0.55 + r.next() * 0.45; q.addColorStop(0, `rgba(${warm},${a})`); q.addColorStop(0.5, `rgba(${warm},${a * 0.55})`); q.addColorStop(1, `rgba(${warm},${a * 0.16})`); l.fillStyle = q; l.fillRect(x, y, w, h);
      if (r.next() < 0.6) { l.fillStyle = 'rgba(0,0,0,0.6)'; l.fillRect(x + w * r.next() * 0.7, y + h * (0.45 + r.next() * 0.2), w * (0.2 + r.next() * 0.3), h); } }
    if (curtain < 0.5) { const cw = w * (curtain < 0.2 ? 1 : 0.24 + r.next() * 0.3), col = pick(r, [[150, 130, 104], [122, 58, 48], [82, 104, 112], [168, 160, 146], [150, 112, 56]]), sides = curtain < 0.2 ? [x] : [x, x + w - cw]; for (const X of sides) for (let i = 0; i < cw; i += 4) { const f = 0.45 + 0.4 * Math.abs(Math.sin(i * 0.31 + X)); c.fillStyle = `rgba(${col[0] * f | 0},${col[1] * f | 0},${col[2] * f | 0},0.92)`; c.fillRect(X + i, y, 4, h); l.fillStyle = `rgba(${col[0] * 0.3 | 0},${col[1] * 0.2 | 0},${col[2] * 0.12 | 0},0.5)`; l.fillRect(X + i, y, 4, h); g.fillStyle = 'rgb(0,120,0)'; g.fillRect(X + i, y, 4, h); } }
    this.shade(x, y, w, h * 0.35, 0.75);
    for (const q of [c, l, g, d]) q.restore();
  }
  /** Bars or glazing in front of an opening. */
  bar(x: number, y: number, w: number, h: number, col: string): void { this.rect(x, y, w, h, col, 96, 200); }
  /** Plastered window: frame, panes, sun shade with its shadow, sill, stains; sometimes a grille or a cooler. */
  window(x: number, y: number, w: number, h: number, lit: number, o: { frame?: string; panes?: number; shade?: string; grille?: number } = {}): void {
    const r = this.r, frame = o.frame ?? pick(r, ['#6b5a48', '#8f8a80', '#5b6a66', '#a9a296']), n = o.panes ?? 2;
    this.drip(x, y + h, w, h * 0.9, 4);
    this.rect(x - 7, y - 7, w + 14, h + 14, frame, 84); this.glass(x, y, w, h, lit);
    for (let i = 1; i < n; i++) this.bar(x + w * i / n - 3, y, 6, h, frame); this.bar(x, y + h * 0.27, w, 4, frame);
    if (r.next() < (o.grille ?? 0.4)) { for (let i = 1; i < 9; i++) { this.c.fillStyle = 'rgba(28,26,24,0.9)'; this.c.fillRect(x + w * i / 9, y, 2.4, h); this.l.fillStyle = '#000'; this.l.fillRect(x + w * i / 9, y, 2.4, h); } for (const t of [0.3, 0.62]) { this.c.fillRect(x, y + h * t, w, 2.4); } }
    if (o.shade) { this.rect(x - 24, y - 26, w + 48, 13, o.shade, 235); this.shade(x - 20, y - 13, w + 40, 46, 0.62); this.drip(x - 24, y - 24, w + 48, 20, 6); }
    this.rect(x - 14, y + h + 6, w + 28, 8, '#a39a8a', 190); this.shade(x - 14, y + h + 14, w + 28, 14, 0.4);
    if (r.next() < 0.22) { const X = x + w * 0.1, Y = y + h + 16; this.rect(X, Y, 62, 40, '#b7b4aa', 230); this.c.fillStyle = '#4a4a48'; for (let i = 0; i < 7; i++) this.c.fillRect(X + 5, Y + 5 + i * 4.6, 36, 2); this.c.beginPath(); this.c.arc(X + 49, Y + 20, 9, 0, 7); this.c.fill(); this.shade(X, Y + 40, 62, 18, 0.5); this.drip(X, Y + 40, 62, 120, 4); }
  }
}

function wall(aniso: number, seed: number, w: number, h: number, floors: number, tints: number[], glow: number, draw: (p: Pen) => void, deep = 5): Facade {
  const W = 1024, H = Math.max(128, Math.round(W * h / w / 64) * 64), sheet = () => { const cv = document.createElement('canvas'); cv.width = W; cv.height = H; return cv; };
  const [a, b, g, d] = [sheet(), sheet(), sheet(), sheet()], [ca, cb, cg, cd] = [a, b, g, d].map((q) => q.getContext('2d', { willReadFrequently: true })!);
  const p = new Pen(ca, cb, cg, cd, new Rng(seed), W, H); p.rect(0, 0, W, H, '#cfc7b8'); draw(p);
  // Plaster is never one colour: blotches, then grain.
  const r = new Rng(seed + 9); for (let i = 0; i < 90; i++) { const x = r.next() * W, y = r.next() * H, R = 20 + r.next() * 110, q = ca.createRadialGradient(x, y, 0, x, y, R); q.addColorStop(0, r.next() < 0.6 ? 'rgba(52,44,34,0.13)' : 'rgba(255,244,222,0.10)'); q.addColorStop(1, 'rgba(0,0,0,0)'); ca.fillStyle = q; ca.fillRect(x - R, y - R, 2 * R, 2 * R); }
  const px = ca.getImageData(0, 0, W, H); for (let i = 0; i < px.data.length; i += 4) { const n = (r.next() - 0.5) * 15; px.data[i] += n; px.data[i + 1] += n; px.data[i + 2] += n; } ca.putImageData(px, 0, 0);
  const src = cd.getImageData(0, 0, W, H).data, out = new Uint8Array(W * H * 4);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const at = (i: number, j: number) => src[(((y + j + H) % H) * W + ((x + i + W) % W)) * 4] / 255, dx = (at(1, 0) - at(-1, 0)) * deep, dy = (at(0, 1) - at(0, -1)) * deep, n = 1 / Math.hypot(dx, dy, 1), o = ((H - 1 - y) * W + x) * 4; out[o] = 127.5 - dx * n * 127; out[o + 1] = 127.5 + dy * n * 127; out[o + 2] = 127.5 + n * 127; out[o + 3] = 255; }
  const normal = new THREE.DataTexture(out, W, H); normal.wrapS = normal.wrapT = THREE.RepeatWrapping; normal.magFilter = THREE.LinearFilter; normal.minFilter = THREE.LinearMipmapLinearFilter; normal.generateMipmaps = true; normal.anisotropy = 4; normal.needsUpdate = true;
  const half = (q: HTMLCanvasElement) => { const s = document.createElement('canvas'); s.width = W / 2; s.height = H / 2; s.getContext('2d')!.drawImage(q, 0, 0, W / 2, H / 2); return s; };
  const tex = (q: HTMLCanvasElement, colour: boolean) => { const t = new THREE.CanvasTexture(q); if (colour) t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = colour ? aniso : 2; return t; };
  const m = new THREE.MeshStandardMaterial({ map: tex(a, true), emissive: 0xffffff, emissiveMap: tex(half(b), true), emissiveIntensity: glow * (MUMBAI_NIGHT ? 2.3 : 1), roughness: 1, roughnessMap: tex(half(g), false), normalMap: normal, normalScale: new THREE.Vector2(1, 1), envMapIntensity: 0.9 });
  const shared = m.clone(); shared.vertexColors = true; weathered(shared, 0.9);
  const mats = tints.map((t) => { const q = m.clone(); q.color.set(t); q.userData.tint = { mat: shared, color: new THREE.Color(t) }; return q; });
  weathered(m, 0.7);
  return { w, h, floors, mat: m, mats };
}

const archPath = (x: number, y: number, w: number, h: number, pointed = false) => (c: Ctx2) => { c.moveTo(x, y + h); c.lineTo(x, y + w * 0.55); if (pointed) { c.quadraticCurveTo(x, y + w * 0.16, x + w / 2, y); c.quadraticCurveTo(x + w, y + w * 0.16, x + w, y + w * 0.55); } else c.arc(x + w / 2, y + w * 0.5, w / 2, Math.PI, 0); c.lineTo(x + w, y + h); c.closePath(); };
/** An arched opening in dressed stone: moulding, keystone, timber window with louvred shutters below the fanlight. */
function archWindow(p: Pen, x: number, y: number, w: number, h: number, lit: number, trim: string, o: { pointed?: boolean; shutter?: string } = {}): void {
  const { c, h: d, g, r } = p, fill = (grow: number, col: string, depth: number) => { for (const [q, f] of [[c, col], [d, `rgb(${depth},${depth},${depth})`], [g, 'rgb(0,235,0)']] as const) { q.fillStyle = f; q.beginPath(); archPath(x - grow, y - grow, w + 2 * grow, h + grow, o.pointed)(q); q.fill(); } };
  p.drip(x - 10, y + h + 10, w + 20, h * 0.35, 6);
  fill(22, trim, 205); fill(14, 'rgba(60,44,30,0.35)', 160); fill(9, trim, 180); p.glass(x, y, w, h, lit, archPath(x, y, w, h, o.pointed));
  const wood = o.shutter ?? '#4a3a2c'; p.bar(x + w / 2 - 4, y + 4, 8, h - 4, wood); p.bar(x, y + w * 0.55, w, 8, wood);
  for (const e of [0.25, 0.75]) p.bar(x + w * e - 2, y + w * 0.6, 4, h - w * 0.6, wood);
  if (o.shutter) for (const sd of [0, 1]) if (r.next() < 0.6) { const X = x + sd * w / 2, Y = y + w * 0.62, hh = h - w * 0.62; p.rect(X, Y, w / 2, hh, o.shutter, 110); for (let i = 8; i < hh; i += 9) { c.fillStyle = 'rgba(0,0,0,0.42)'; c.fillRect(X + 6, Y + i, w / 2 - 12, 3); c.fillStyle = 'rgba(255,240,210,0.16)'; c.fillRect(X + 6, Y + i + 4, w / 2 - 12, 2); } }
  p.rect(x - 26, y + h, w + 52, 13, trim, 230); p.shade(x - 26, y + h + 13, w + 52, 22, 0.5);
}
function blocks(p: Pen, row: number, col: [number, number, number], joint = 'rgba(48,34,22,0.5)'): void {
  const { c, h: d, r } = p; for (let y = 0, j = 0; y < p.H; y += row, j++) for (let x = -(j % 2) * row; x < p.W; x += row * 2) { const v = 0.78 + r.next() * 0.34, t = r.next() * 0.08; c.fillStyle = `rgb(${col[0] * (v + t) | 0},${col[1] * v | 0},${col[2] * (v - t) | 0})`; c.fillRect(x, y, row * 2, row); c.fillStyle = joint; c.fillRect(x, y, row * 2, 2); c.fillRect(x, y, 2, row); d.fillStyle = '#646464'; d.fillRect(x, y, row * 2, 2); d.fillRect(x, y, 2, row); }
}

export interface RealWalls { deco: Facade; stone: Facade; chawl: Facade; glass: Facade; shops: Facade; gothic: Facade; hotel: Facade }
export function realWalls(aniso: number): RealWalls {
  return {
    // Sea-front flats of the 1930s: smooth plaster, banded balconies, wide steel windows.
    deco: wall(aniso, 11, 15, 10.5, 3, [0xe6d8bd, 0xd9c19c, 0xd6d0b4, 0xb9c4bb, 0xd3b49f, 0xd8d8d2], 0.75, (p) => {
      const { W, H, r } = p, fh = H / 3; p.rect(0, 0, W, H, '#e2dccf');
      for (let f = 0; f < 3; f++) { const y = f * fh;
        p.window(W * 0.05, y + fh * 0.24, W * 0.15, fh * 0.42, 0.16, { shade: '#d5cdbd', panes: 3 }); p.window(W * 0.80, y + fh * 0.24, W * 0.15, fh * 0.42, 0.16, { shade: '#d5cdbd', panes: 3 });
        // Deep verandah in the middle, some glazed in over the years.
        p.rect(W * 0.27, y + fh * 0.10, W * 0.46, fh * 0.6, '#5d5548', 40); p.glass(W * 0.28, y + fh * 0.12, W * 0.44, fh * 0.56, 0.2); for (let i = 1; i < 6; i++) p.bar(W * (0.28 + 0.44 * i / 6) - 3, y + fh * 0.12, 6, fh * 0.56, i % 2 ? '#8f887b' : '#b0a898');
        p.shade(W * 0.27, y + fh * 0.10, W * 0.46, fh * 0.3, 0.8);
        p.rect(W * 0.25, y + fh * 0.66, W * 0.5, fh * 0.27, '#dcd4c4', 240); for (const e of [0.71, 0.78, 0.85]) p.rect(W * 0.25, y + fh * e, W * 0.5, 5, '#8c5a44', 205); p.shade(W * 0.25, y + fh * 0.93, W * 0.5, 40, 0.65); p.drip(W * 0.25, y + fh * 0.68, W * 0.5, fh * 0.3, 16);
        for (let i = 0; i < 5; i++) if (r.next() < 0.5) { p.c.fillStyle = pick(r, ['#a34a42', '#d8d2c4', '#3f6d8c', '#c79a3a', '#5c7a4c']); p.c.fillRect(W * (0.27 + r.next() * 0.42), y + fh * 0.64, 26 + r.next() * 30, fh * 0.13); }
        p.rect(0, y + fh - 8, W * 0.25, 8, '#c4bba9', 190); p.rect(W * 0.75, y + fh - 8, W * 0.25, 8, '#c4bba9', 190); }
    }),
    // Old commercial quarter: buff stone, arches with louvred shutters.
    stone: wall(aniso, 12, 13, 13, 3, [0xe2c79c, 0xcfae84, 0xbfb09a, 0xc79a80], 0.75, (p) => {
      const { W, H } = p, fh = H / 3; blocks(p, 30, [206, 190, 160]);
      for (let f = 0; f < 3; f++) { for (let i = 0; i < 3; i++) archWindow(p, W * (0.085 + i * 0.315), fh * (f + 0.17), W * 0.2, fh * 0.6, 0.16, '#d9cbb0', { shutter: pick(p.r, ['#3f5a50', '#5a4632', '#6f7a72']) }); p.rect(0, fh * (f + 1) - 26, W, 12, '#d6c8ac', 240); p.rect(0, fh * (f + 1) - 14, W, 8, '#b9ab90', 180); p.shade(0, fh * (f + 1) - 6, W, 30, 0.45); }
    }),
    // Chawls: shared timber galleries, doors in a row, the day's washing.
    chawl: wall(aniso, 13, 14, 9.6, 3, [0xd2bf99, 0x9fb0a8, 0xc3a08e, 0xa9b08e, 0xc4aa72, 0xaaa6ae], 0.8, (p) => {
      const { W, H, r, c } = p, fh = H / 3;
      for (let f = 0; f < 3; f++) { const y = f * fh; p.rect(0, y, W, fh, '#a99c84', 60);
        for (let i = 0; i < 4; i++) { const x = W * (0.03 + i * 0.25), door = pick(r, ['#38665f', '#5c3d28', '#3a5470', '#6e3530', '#7d6a3c']); p.rect(x, y + fh * 0.2, W * 0.085, fh * 0.6, door, 40); c.fillStyle = 'rgba(0,0,0,0.35)'; c.fillRect(x + W * 0.041, y + fh * 0.2, 3, fh * 0.6); if (r.next() < 0.35) p.glass(x + 6, y + fh * 0.22, W * 0.085 - 12, fh * 0.56, 0.7); p.window(x + W * 0.125, y + fh * 0.3, W * 0.075, fh * 0.28, 0.35, { grille: 0.8 }); }
        p.shade(0, y + fh * 0.06, W, fh * 0.6, 0.86); // the gallery roof keeps it dark
        // Washing: saris and shirts with folds.
        for (let x = 6; x < W; x += 20 + r.next() * 30) if (r.next() < 0.62) { const w = 22 + r.next() * 44, h = fh * (0.16 + r.next() * 0.26), [R, G, B] = pick(r, [[168, 48, 54], [206, 158, 52], [52, 104, 150], [222, 214, 198], [176, 92, 116], [60, 116, 82], [196, 104, 52], [120, 120, 126]]); for (let i = 0; i < w; i += 3) { const v = 0.6 + 0.35 * Math.abs(Math.sin(i * 0.24 + x)); c.fillStyle = `rgb(${R * v | 0},${G * v | 0},${B * v | 0})`; c.fillRect(x + i, y + fh * 0.42, 3, h * (0.94 + 0.06 * Math.sin(i * 0.2))); } p.l.fillStyle = '#000'; p.l.fillRect(x, y + fh * 0.42, w, h); p.h.fillStyle = '#909090'; p.h.fillRect(x, y + fh * 0.42, w, h); p.g.fillStyle = 'rgb(0,240,0)'; p.g.fillRect(x, y + fh * 0.42, w, h); }
        for (let i = 0; i <= 4; i++) p.rect(W * i / 4 - 9, y + fh * 0.06, 18, fh * 0.86, '#6b5138', 215); // posts
        p.rect(0, y + fh * 0.66, W, 9, '#6b5138', 225); for (let x = 0; x < W; x += 17) p.rect(x, y + fh * 0.68, 6, fh * 0.2, '#5a4430', 190);
        p.rect(0, y + fh * 0.88, W, fh * 0.12, '#b3a68c', 240); p.rect(0, y, W, fh * 0.06, '#8d8069', 240); p.drip(0, y + fh * 0.88, W, fh * 0.16, 30); }
    }),
    // Flats of the last thirty years: concrete frame, balconies, coolers, mixed windows.
    glass: wall(aniso, 14, 16, 13, 4, [0xcfc8ba, 0xbdbcb6, 0xcbb49c, 0xaeb8bc], 0.8, (p) => {
      const { W, H, r } = p, fh = H / 4; p.rect(0, 0, W, H, '#cdc6b9');
      for (let f = 0; f < 4; f++) { const y = f * fh; for (const x of [0.04, 0.54]) { p.rect(W * x, y + fh * 0.1, W * 0.2, fh * 0.62, '#6a6459', 40); p.glass(W * x + 6, y + fh * 0.12, W * 0.2 - 12, fh * 0.58, 0.22); p.shade(W * x, y + fh * 0.1, W * 0.2, fh * 0.3, 0.7); p.rect(W * x - 8, y + fh * 0.66, W * 0.2 + 16, fh * 0.26, pick(r, ['#c2baab', '#a8a398', '#b7ab97']), 235); p.shade(W * x - 8, y + fh * 0.92, W * 0.2 + 16, 26, 0.6); p.window(W * (x + 0.27), y + fh * 0.2, W * 0.15, fh * 0.42, 0.22, { shade: '#b9b1a3', panes: 3, grille: 0.25 }); } p.rect(0, y + fh - 7, W, 7, '#aaa293', 180); }
      for (const x of [0, 0.5]) p.rect(W * x, 0, 20, H, '#b7af9f', 215);
    }),
    // Ground-floor shops: painted boards, rolling shutters, goods hanging out. General trades only.
    shops: wall(aniso, 15, 22, 4.3, 1, [0xe2dacb], 0.9, (p) => {
      const { W, H, r, c, l } = p, trade = [['वडा पाव', '#a82a22', '#ffe6ae'], ['चहा · CHAI', '#1f5c46', '#fff2cc'], ['BOOKS · पुस्तके', '#1e3767', '#f4e3b4'], ['मिठाई', '#c07a18', '#4a120c'], ['TAILOR · शिंपी', '#5b2450', '#f7dff0'], ['JUICE CENTRE', '#0f6c7c', '#fff4c8'], ['किराणा', '#d8cfba', '#8a1e18']], n = trade.length, w = W / n;
      p.rect(0, 0, W, H, '#8a7c68');
      trade.forEach(([name, bg, fg], i) => { const x = i * w, open = r.next() < 0.72; p.rect(x + 5, H * 0.33, w - 10, H * 0.67, '#1a1613', 20);
        if (open) { const q = l.createLinearGradient(0, H * 0.33, 0, H); q.addColorStop(0, '#ffd9a0'); q.addColorStop(0.4, '#b9803f'); q.addColorStop(1, '#2a1a0c'); l.fillStyle = q; l.fillRect(x + 8, H * 0.36, w - 16, H * 0.6); c.fillStyle = '#5a4a38'; c.fillRect(x + 8, H * 0.36, w - 16, H * 0.62);
          for (const sh of [0.46, 0.58, 0.7]) { for (let q = x + 10; q < x + w - 16;) { const bw = 4 + r.next() * 9, bh = H * (0.05 + r.next() * 0.055), v = pick(r, ['#c9a23c', '#a8442e', '#4a7a50', '#d8d0bd', '#3a648c', '#7a3a5a', '#c87a34']); for (const k of [c, l]) { k.globalAlpha = k === l ? 0.45 : 1; k.fillStyle = v; k.fillRect(q, H * sh - bh, bw, bh); k.globalAlpha = 1; } q += bw + 1; } c.fillStyle = '#2c2118'; c.fillRect(x + 8, H * sh, w - 16, 3); l.fillStyle = '#000'; l.fillRect(x + 8, H * sh, w - 16, 3); }
          p.rect(x + 12, H * 0.76, w - 24, H * 0.24, pick(r, ['#6a4a30', '#8d8778', '#4b5a5e']), 150); }
        else { p.rect(x + 8, H * 0.34, w - 16, H * 0.66, '#7f868a', 100, 130); for (let y = H * 0.36; y < H; y += 7) { c.fillStyle = 'rgba(24,26,28,0.5)'; c.fillRect(x + 8, y, w - 16, 2.4); c.fillStyle = 'rgba(255,255,255,0.16)'; c.fillRect(x + 8, y + 3, w - 16, 1.6); } p.drip(x + 8, H * 0.36, w - 16, H * 0.5, 8); }
        p.rect(x + 3, H * 0.05, w - 6, H * 0.23, bg, 235, 190); for (const k of [c, l]) { k.globalAlpha = k === l ? 0.4 : 1; if (k === l) { k.fillStyle = bg; k.fillRect(x + 3, H * 0.05, w - 6, H * 0.23); } k.fillStyle = fg; k.font = `bold ${Math.round(H * 0.13)}px "Nirmala UI", "Noto Sans Devanagari", sans-serif`; k.textAlign = 'center'; k.textBaseline = 'middle'; k.fillText(name, x + w / 2, H * 0.17, w - 18); k.globalAlpha = 1; } p.shade(x + 3, H * 0.28, w - 6, H * 0.16, 0.7); p.drip(x + 3, H * 0.05, w - 6, H * 0.2, 5); });
    }),
    // The great station: banded sandstone and pointed arcades.
    gothic: wall(aniso, 16, 9, 9, 1, [0xdcb07c, 0xbb8158], 0.8, (p) => {
      const { W, H } = p; blocks(p, 38, [214, 184, 142]); for (let y = 0; y < H; y += 228) p.rect(0, y, W, 26, '#94573c', 170);
      for (let i = 0; i < 2; i++) { archWindow(p, W * (0.1 + i * 0.5), H * 0.17, W * 0.3, H * 0.66, 0.6, '#e2cfa6', { pointed: true }); p.rect(W * (0.25 + i * 0.5) - 6, H * 0.42, 12, H * 0.41, '#d8c49a', 200); }
      p.rect(0, H * 0.92, W, 26, '#e0cda4', 245); p.rect(0, H * 0.95, W, 22, '#a8693f', 190); p.shade(0, H * 0.975, W, 26, 0.5);
    }),
    // The palace hotel: grey-white stone, white arches and bays.
    hotel: wall(aniso, 17, 11, 8, 2, [0xe9dcc6, 0xcbb8a4], 0.85, (p) => {
      const { W, H } = p, fh = H / 2; blocks(p, 34, [188, 178, 164]);
      for (let f = 0; f < 2; f++) { for (const [x, w] of [[0.07, 0.15], [0.34, 0.13], [0.53, 0.13], [0.78, 0.15]]) archWindow(p, W * x, fh * (f + 0.16), W * w, fh * 0.6, 0.5, '#efe7d8'); p.rect(0, fh * (f + 1) - 24, W, 13, '#f0e9db', 245); p.shade(0, fh * (f + 1) - 11, W, 26, 0.5); }
    }),
  };
}

/** Telephone and cable-TV wires looping between the houses and over the road: one draw call. */
export function wires(k: CityKit, runs: [number, number][]): THREE.LineSegments {
  const p: number[] = [], at = (s: number, l: number, h: number) => { const q = k.track.poseAt(s, l); return V(q.x, h, -q.y); };
  const loop = (a: THREE.Vector3, b: THREE.Vector3, sag: number) => { let o = a; for (let i = 1; i <= 10; i++) { const t = i / 10, q = a.clone().lerp(b, t); q.y -= 4 * sag * t * (1 - t); p.push(o.x, o.y, o.z, q.x, q.y, q.z); o = q; } };
  for (const [s0, s1] of runs) {
    for (const side of [-1, 1]) for (let s = s0; s < s1 - 34; s += 34) for (let i = 0; i < (MUMBAI_NIGHT ? 2 : 4); i++) loop(at(s, side * (k.B + 4.4), 9 + i * 0.35), at(s + 34, side * (k.B + 4.4), 9 + i * 0.35 + k.rng.next() * 0.2), 0.6 + k.rng.next() * 0.9);
    for (let s = s0 + 12; s < s1; s += (MUMBAI_NIGHT ? 90 : 26) + k.rng.next() * 30) for (let i = 0; i < (MUMBAI_NIGHT ? 1 : 3); i++) { const h = 11 + k.rng.next() * 5; loop(at(s + k.rng.next() * 3, -(k.B + 7), h), at(s + 6 + k.rng.next() * 14, k.B + 7, h + k.rng.next() * 3), 1 + k.rng.next() * 1.6); }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); const o = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: 0x17161a })); o.name = 'wires'; return o;
}

/** Body shape from a side outline [x, y], rounded at the edges. */
const body = (pts: [number, number][], w: number, bevel = 0.1) => new THREE.ExtrudeGeometry(new THREE.Shape(pts.map(([x, y]) => new THREE.Vector2(x, y))), { depth: w - 2 * bevel, bevelEnabled: true, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 2 }).translate(0, 0, -(w - 2 * bevel) / 2);
let bus: THREE.MeshStandardMaterial | null = null;
function busSide(): THREE.MeshStandardMaterial {
  if (bus) return bus; const c = document.createElement('canvas'), e = document.createElement('canvas'); c.width = e.width = 1024; c.height = e.height = 440; const x = c.getContext('2d')!, l = e.getContext('2d')!, r = new Rng(5);
  x.fillStyle = '#a81f22'; x.fillRect(0, 0, 1024, 440); l.fillStyle = '#000'; l.fillRect(0, 0, 1024, 440); x.fillStyle = '#e8dcc0'; x.fillRect(0, 196, 1024, 14); x.fillStyle = '#7d1518'; x.fillRect(0, 398, 1024, 42);
  for (const y of [62, 232]) for (let i = 0; i < 9; i++) { const X = 22 + i * 110; x.fillStyle = '#14181b'; x.fillRect(X, y, 96, 92); const q = x.createLinearGradient(X, y, X + 60, y + 92); q.addColorStop(0, 'rgba(170,184,196,0.55)'); q.addColorStop(0.7, 'rgba(60,64,70,0.1)'); x.fillStyle = q; x.fillRect(X, y, 96, 92); x.fillStyle = '#8f8a80'; x.fillRect(X, y + 40, 96, 4); l.fillStyle = `rgba(255,214,150,${0.35 + r.next() * 0.25})`; l.fillRect(X, y, 96, 92); if (r.next() < 0.7) { for (const k of [x, l]) { k.fillStyle = k === l ? '#1a120a' : '#3a2a20'; k.beginPath(); k.arc(X + 48, y + 56, 13, 0, 7); k.fill(); k.fillRect(X + 28, y + 68, 40, 24); } } }
  x.fillStyle = '#f2e3b0'; x.font = 'bold 40px "Nirmala UI", sans-serif'; x.fillText('मुंबई शहर वाहतूक', 330, 380);
  for (let i = 0; i < 90; i++) { x.fillStyle = `rgba(30,20,14,${r.next() * 0.14})`; x.fillRect(r.next() * 1024, 200 + r.next() * 240, 4 + r.next() * 50, 3 + r.next() * 24); }
  const t = (q: HTMLCanvasElement) => { const m = new THREE.CanvasTexture(q); m.colorSpace = THREE.SRGBColorSpace; m.anisotropy = 4; return m; };
  return (bus = new THREE.MeshStandardMaterial({ map: t(c), emissiveMap: t(e), emissive: 0xffffff, emissiveIntensity: 0.5, roughness: 0.75 }));
}

/** Kaali-peeli taxis, auto-rickshaws, scooters and red double-deckers, standing behind the barriers. */
export function realTraffic(k: CityKit, s0: number, s1: number, side: 1 | -1, gap: number, density = 0.6): void {
  k.detail = true; const box = (w: number, h: number, d: number) => new THREE.BoxGeometry(w, h, d), wheel = (R: number, w: number) => new THREE.CylinderGeometry(R, R, w, 14).rotateX(Math.PI / 2);
  const glass = k.paint(0x1a2228, 0.12, 0.6), tyre = k.paint(0x141416, 0.95), black = k.paint(0x101114, 0.35, 0.35), yellow = k.paint(0xd9980f, 0.5), chrome = k.paint(0xa9aaa8, 0.3, 0.9), green = k.paint(0x27643c, 0.6), lamp = k.paint(0xffe6b8, 0.4, 0, 1.4), tail = k.paint(0xd22a1a, 0.4, 0, 0.9), grey = k.paint(0x6c7076, 0.35, 0.5);
  const put = (f: Frame, m: THREE.Material, g: THREE.BufferGeometry, x = 0, y = 0, z = 0) => k.put(m, g, f, x, y, z, 0, false);
  for (let s = s0; s < s1; s += 5.6) {
    if (k.rng.next() > density) continue; const f = k.frame(s, side, k.front(s, side, 6) + gap), o = V(0, 0, 0).applyMatrix4(f); if (!k.free(o.x, o.z, 1.6)) continue; const r = k.rng.next();
    if (r < 0.52) {
      put(f, black, body([[-1.98, 0.34], [1.96, 0.34], [2.0, 0.72], [1.9, 0.88], [0.86, 0.95], [-1.0, 0.95], [-1.86, 0.9], [-2.02, 0.7]], 1.56)); put(f, glass, body([[-1.02, 0.94], [0.84, 0.94], [0.34, 1.4], [-0.78, 1.4]], 1.36, 0.07)); put(f, yellow, body([[-0.86, 1.38], [0.42, 1.38], [0.3, 1.47], [-0.74, 1.47]], 1.38, 0.06));
      for (const x of [-0.22, 0.3]) put(f, black, box(0.06, 0.46, 1.4), x - 0.1, 1.18); for (const x of [-1.25, 1.2]) { put(f, tyre, wheel(0.3, 1.62), x, 0.3); put(f, chrome, wheel(0.15, 1.66), x, 0.3); }
      put(f, chrome, box(0.08, 0.12, 1.5), 2.04, 0.44); put(f, chrome, box(0.08, 0.12, 1.5), -2.06, 0.44); for (const z of [-0.56, 0.56]) { put(f, lamp, wheel(0.1, 0.05).rotateY(Math.PI / 2), 2.03, 0.7, z); put(f, tail, box(0.05, 0.12, 0.2), -2.05, 0.7, z); } put(f, yellow, box(0.3, 0.16, 0.5), 0, 1.56);
    } else if (r < 0.7) {
      put(f, yellow, body([[-1.2, 0.3], [0.95, 0.3], [1.3, 0.55], [1.15, 1.0], [0.8, 1.02], [0.7, 0.6], [-0.1, 0.55], [-0.2, 0.9], [-1.2, 0.95]], 1.2, 0.08)); put(f, black, body([[-1.24, 0.9], [-1.12, 1.62], [-0.8, 1.74], [0.66, 1.72], [0.98, 1.56], [0.84, 1.5], [-0.5, 1.5], [-0.62, 0.92]], 1.24, 0.07)); put(f, glass, box(0.05, 0.6, 1.05), 1.0, 1.26); put(f, green, box(2.2, 0.1, 1.26), -0.05, 0.42); put(f, lamp, wheel(0.1, 0.06).rotateY(Math.PI / 2), 1.33, 0.7);
      for (const z of [-0.5, 0.5]) put(f, tyre, wheel(0.22, 0.12), -0.75, 0.22, z); put(f, tyre, wheel(0.22, 0.12), 0.98, 0.22);
    } else if (r < 0.86) { for (let i = 0; i < 3; i++) { const x = i * 1.1 - 1.2, m = [grey, k.paint(0x8a2a22, 0.4), k.paint(0x26466a, 0.4)][i]; put(f, m, box(0.34, 0.5, 1.0), x, 0.62); put(f, black, box(0.3, 0.12, 0.7), x, 0.92, 0.1); put(f, m, box(0.34, 0.8, 0.14), x, 0.72, -0.62); put(f, black, box(0.6, 0.05, 0.05), x, 1.12, -0.62); for (const z of [-0.65, 0.6]) put(f, tyre, new THREE.CylinderGeometry(0.24, 0.24, 0.12, 12).rotateZ(Math.PI / 2), x, 0.24, z); } }
    else { const b = body([[-4.7, 0.5], [4.6, 0.5], [4.78, 0.9], [4.72, 4.2], [4.5, 4.4], [-4.5, 4.4], [-4.72, 4.2]], 2.4, 0.08); put(f, k.paint(0xa81f22, 0.5), b); for (const e of [0, Math.PI]) k.put(busSide(), new THREE.PlaneGeometry(9.3, 3.8).rotateY(e), f, 0, 2.45, e ? -1.215 : 1.215, 0, false); for (const y of [1.9, 3.5]) { put(f, glass, box(0.06, 1.0, 2.1), 4.8, y); put(f, glass, box(0.06, 0.8, 1.7), -4.76, y); } for (const x of [-2.9, 3]) put(f, tyre, wheel(0.5, 2.46), x, 0.5); for (const z of [-0.9, 0.9]) put(f, lamp, box(0.06, 0.2, 0.3), 4.8, 0.95, z); s += 6; }
  }
  k.detail = false;
}

/** Handcarts under faded umbrellas, tarpaulins slung from the walls, crates and sacks along the pavement. */
export function pavementLife(k: CityKit, s0: number, s1: number, side: 1 | -1): void {
  k.detail = true; const box = (w: number, h: number, d: number) => new THREE.BoxGeometry(w, h, d), r = () => k.rng.next(), pole = k.paint(0x4a4640, 0.9), wood = k.paint(0x6b4a2e, 0.95);
  for (let s = s0; s < s1; s += (MUMBAI_NIGHT ? 17 : 6) + r() * 7) { const f = k.frame(s, side, k.front(s, side, 3) + 4.4), o = V(0, 0, 0).applyMatrix4(f); if (!k.free(o.x, o.z, 1)) continue; const q = r();
    if (q < 0.34) { const c = k.paint([0x9c3a30, 0x2f5d84, 0xc08a2c, 0x4c7048, 0xb9b2a2][Math.floor(r() * 5)], 0.95); k.put(pole, new THREE.CylinderGeometry(0.03, 0.03, 2.6, 5), f, 0, 1.3, 0); k.put(c, new THREE.ConeGeometry(1.5, 0.5, 8, 1, true), f, 0, 2.6, 0); k.put(wood, box(1.9, 0.1, 1), f, 0, 0.9, 0); for (const x of [-0.7, 0.7]) k.put(pole, new THREE.TorusGeometry(0.34, 0.03, 5, 14), f, x, 0.36, 0.5); for (let i = 0; i < 26; i++) k.put(k.paint([0xc8741e, 0xb03a24, 0x7f9a34, 0xd8b23c][i % 4], 0.9), new THREE.IcosahedronGeometry(0.1, 0), f, (r() - 0.5) * 1.6, 1.0 + r() * 0.14, (r() - 0.5) * 0.8); }
    else if (q < 0.7) { const t = new THREE.PlaneGeometry(4.6, 2.8, 8, 5).rotateX(-Math.PI / 2 + 0.3), p = t.getAttribute('position'); for (let i = 0; i < p.count; i++) p.setY(i, p.getY(i) - 0.34 * (1 - (p.getX(i) / 2.3) ** 2) + (r() - 0.5) * 0.08); t.computeVertexNormals(); k.put(k.paint([0x28567f, 0x2f6aa0, 0x8f8a7e, 0x3c5f49][Math.floor(r() * 4)], 0.95), t, f, 0, 3.1, -0.6); for (const x of [-2.2, 2.2]) k.put(pole, new THREE.CylinderGeometry(0.03, 0.03, 2.7, 5), f, x, 1.35, 0.7); }
    else for (let i = 0; i < 5; i++) k.put(k.paint([0x9a7c52, 0xa8966e, 0x3f5e78, 0x7c4a34][i % 4], 0.95), box(0.5 + r() * 0.3, 0.32, 0.4), f, (i % 3) * 0.62 - 0.6, 0.17 + Math.floor(i / 3) * 0.33, r() * 0.2, r() * 0.4);
  }
  k.detail = false;
}

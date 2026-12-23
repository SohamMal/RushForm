import * as THREE from 'three';
import type { Rng } from '../../sim/math/rng';
import { facade, type Facade } from './cityKit';

type Pt = [number, number];
type Ctx = CanvasRenderingContext2D;

/** A window: pale frame, dark glass with a sky sheen, sometimes a lit room. */
function win(c: Ctx, l: Ctx, r: Rng, x: number, y: number, w: number, h: number, frame = '#eeeae2', lit = 0.25): void {
  c.fillStyle = frame; c.fillRect(x - 2.5, y - 2.5, w + 5, h + 5);
  const g = c.createLinearGradient(x, y, x + w * 0.6, y + h);
  g.addColorStop(0, '#6f8796'); g.addColorStop(0.45, '#34424c'); g.addColorStop(1, '#222a30');
  c.fillStyle = g; c.fillRect(x, y, w, h);
  c.fillStyle = frame; c.fillRect(x + w / 2 - 1, y, 2, h); c.fillRect(x, y + h * 0.35, w, 1.6);
  if (r.next() < 0.35) { c.fillStyle = r.next() < 0.5 ? 'rgba(214,196,160,0.85)' : 'rgba(150,170,190,0.8)'; c.fillRect(x + 1, y + 1, w * (0.3 + r.next() * 0.3), h - 2); }
  if (r.next() < lit) { l.fillStyle = '#d9a860'; l.fillRect(x, y, w, h); }
}

/** Brick laid in courses with pale mortar. */
function brick(c: Ctx, r: Rng, x0: number, y0: number, w: number, h: number): void {
  c.fillStyle = '#b8603f'; c.fillRect(x0, y0, w, h);
  for (let y = y0; y < y0 + h; y += 3.2) for (let x = x0 - ((y / 3.2) % 2) * 4; x < x0 + w; x += 8) {
    const t = r.next(); c.fillStyle = `rgb(${176 + t * 34},${86 + t * 22},${58 + t * 16})`; c.fillRect(Math.max(x0, x), y, Math.min(7.2, x0 + w - x), 2.6);
  }
}

const AC = (c: Ctx, x: number, y: number) => { c.fillStyle = '#d8d6d0'; c.fillRect(x, y, 12, 8); c.fillStyle = '#9a9a96'; c.fillRect(x + 2, y + 2, 8, 4); };
const clothes = (c: Ctx, r: Rng, x: number, y: number, w: number) => { for (let k = x; k < x + w - 6; k += 6 + r.next() * 6) if (r.next() < 0.6) { c.fillStyle = ['#d43f4a', '#2f86c6', '#f5f1e6', '#f2b92e', '#3d9a62', '#6a4ab0'][Math.floor(r.next() * 6)]; c.fillRect(k, y, 4 + r.next() * 4, 6 + r.next() * 7); } };

export interface CampusFacades { bharti: Facade; brick: Facade; slit: Facade; plaster: Facade; academic: Facade; house: Facade; slab: Facade; cream: Facade; ribbon: Facade; admin: Facade }

/** The campus's walls: brick hostels with white frames, plastered hostels, sandstone academic blocks, faculty houses. */
export function campusFacades(aniso: number): CampusFacades {
  return {
    // Dronagiri and Saptagiri: red brick panels in a white concrete frame, deep balconies, bikes below.
    brick: facade(aniso, 11, 7.2, 6.8, [0xffffff, 0xf3e3dc, 0xffeee6], 0.4, (c, l, r, W, H) => {
      for (let f = 0; f < 2; f++) {
        const y = f * H / 2, fh = H / 2;
        for (let b = 0; b < 2; b++) {
          const x = b * W / 2, bw = W / 2;
          brick(c, r, x, y, bw, fh);
          if (r.next() < 0.3) { // a deep balcony: dark void, brick parapet, washing
            c.fillStyle = '#2c2622'; c.fillRect(x + bw * 0.18, y + fh * 0.16, bw * 0.64, fh * 0.6);
            clothes(c, r, x + bw * 0.2, y + fh * 0.3, bw * 0.6);
            brick(c, r, x + bw * 0.16, y + fh * 0.6, bw * 0.68, fh * 0.26);
          } else {
            win(c, l, r, x + bw * 0.16, y + fh * 0.26, bw * 0.68, fh * 0.52, '#efece6');
            if (r.next() < 0.4) AC(c, x + bw * 0.8, y + fh * 0.62);
          }
        }
        c.fillStyle = '#eeebe4'; c.fillRect(0, y, W, fh * 0.15); // slab band
        c.fillRect(0, y, 5, fh); c.fillRect(W - 5, y, 5, fh); // white columns
        c.fillStyle = 'rgba(40,30,24,0.3)'; c.fillRect(0, y + fh * 0.15, W, 2.5);
      }
    }),
    // Bharti School: pale pink sandstone, every floor a deep shadowed recess of small windows between fins, a ledge above.
    bharti: facade(aniso, 17, 9.6, 7.2, [0xfff1ea], 0.3, (c, l, r, W, H) => {
      c.fillStyle = '#e4c8b6'; c.fillRect(0, 0, W, H);
      for (let y = 0; y < H; y += 14) for (let x = (y / 14 % 2) * 18; x < W; x += 36) { c.fillStyle = 'rgba(120,90,70,0.12)'; c.fillRect(x, y, 1.2, 14); c.fillRect(0, y, W, 1); }
      for (let f = 0; f < 2; f++) {
        const y = f * H / 2, fh = H / 2;
        c.fillStyle = '#efdccb'; c.fillRect(0, y + fh * 0.08, W, fh * 0.1); c.fillStyle = 'rgba(60,40,30,0.45)'; c.fillRect(0, y + fh * 0.18, W, 4);
        c.fillStyle = '#5e4638'; c.fillRect(0, y + fh * 0.2, W, fh * 0.56);
        const n = 7;
        for (let i = 0; i < n; i++) {
          const x = i * W / n;
          if (r.next() < 0.16) { c.fillStyle = '#c9ad98'; c.fillRect(x + 3, y + fh * 0.24, W / n - 6, fh * 0.5); continue; }
          const g = c.createLinearGradient(0, y + fh * 0.26, 0, y + fh * 0.72); g.addColorStop(0, '#2a2f34'); g.addColorStop(1, '#4c5a64');
          c.fillStyle = g; c.fillRect(x + 6, y + fh * 0.3, W / n - 12, fh * 0.4);
          c.fillStyle = '#d9c2ae'; c.fillRect(x + W / n / 2 - 1, y + fh * 0.3, 2, fh * 0.4);
          if (r.next() < 0.3) { l.fillStyle = '#e8d8b0'; l.fillRect(x + 6, y + fh * 0.3, W / n - 12, fh * 0.4); }
        }
        c.fillStyle = '#e0c2ae'; for (let i = 0; i <= 7; i++) c.fillRect(i * W / 7 - 3, y + fh * 0.2, 6, fh * 0.56);
        c.fillStyle = '#e4c8b6'; c.fillRect(0, y + fh * 0.76, W, fh * 0.24);
      }
    }),
    // Older brick hostels: solid red brick, narrow slit windows, deep recessed balconies with concrete lips.
    slit: facade(aniso, 16, 7.2, 6.4, [0xffffff, 0xf0ddd4], 0.35, (c, l, r, W, H) => {
      brick(c, r, 0, 0, W, H);
      for (let f = 0; f < 2; f++) {
        const y = f * H / 2, fh = H / 2;
        // A recessed balcony on the left bay, slit windows on the right.
        c.fillStyle = '#2a2420'; c.fillRect(W * 0.06, y + fh * 0.12, W * 0.38, fh * 0.6);
        c.fillStyle = '#cfc8bc'; c.fillRect(W * 0.04, y + fh * 0.66, W * 0.42, fh * 0.1); c.fillRect(W * 0.04, y + fh * 0.08, W * 0.42, fh * 0.06);
        brick(c, r, W * 0.06, y + fh * 0.48, W * 0.38, fh * 0.18);
        for (const x of [0.58, 0.72, 0.86]) { c.fillStyle = '#1f2226'; c.fillRect(W * x, y + fh * 0.3, W * 0.04, fh * 0.34); if (r.next() < 0.25) { l.fillStyle = '#d9a860'; l.fillRect(W * x, y + fh * 0.3, W * 0.04, fh * 0.34); } }
        c.fillStyle = 'rgba(40,30,24,0.25)'; c.fillRect(0, y + fh - 2, W, 2);
      }
    }),
    // Plastered hostels (tinted cream, pink, peach): window and balcony per room, railings, washing.
    plaster: facade(aniso, 12, 7.2, 6.4, [0xf2e8d8, 0xe9b9b4, 0xf0d2b0, 0xe6dccb], 0.4, (c, l, r, W, H) => {
      c.fillStyle = '#f6f1e8'; c.fillRect(0, 0, W, H);
      for (let f = 0; f < 2; f++) {
        const y = f * H / 2, fh = H / 2;
        for (let b = 0; b < 2; b++) {
          const x = b * W / 2, bw = W / 2;
          if (b === 1 || r.next() < 0.3) {
            c.fillStyle = '#3a332e'; c.fillRect(x + bw * 0.14, y + fh * 0.14, bw * 0.72, fh * 0.66);
            clothes(c, r, x + bw * 0.16, y + fh * 0.26, bw * 0.68);
            c.fillStyle = '#e8e1d4'; c.fillRect(x + bw * 0.1, y + fh * 0.62, bw * 0.8, fh * 0.2);
            c.fillStyle = '#5c5a58'; for (let k = x + bw * 0.12; k < x + bw * 0.88; k += 5) c.fillRect(k, y + fh * 0.5, 1.4, fh * 0.12);
          } else win(c, l, r, x + bw * 0.24, y + fh * 0.26, bw * 0.52, fh * 0.46, '#ffffff');
        }
        c.fillStyle = 'rgba(90,70,55,0.28)'; c.fillRect(0, y + fh - 3, W, 3);
      }
    }),
    // Academic blocks: buff sandstone, a long strip of windows per floor behind thin mullions, concrete sills.
    academic: facade(aniso, 13, 8, 8, [0xffffff, 0xf1e2cf, 0xe8dccb, 0xf6e7da], 0.35, (c, l, r, W, H) => {
      c.fillStyle = '#d6b892'; c.fillRect(0, 0, W, H);
      for (let y = 0; y < H; y += 10) { c.fillStyle = 'rgba(110,80,50,0.16)'; c.fillRect(0, y, W, 1.2); for (let x = (y / 10 % 2) * 16; x < W; x += 32) c.fillRect(x, y, 1.2, 10); }
      for (let f = 0; f < 2; f++) {
        const y = f * H / 2, fh = H / 2, wy = y + fh * 0.3, wh = fh * 0.42;
        const g = c.createLinearGradient(0, wy, 0, wy + wh); g.addColorStop(0, '#5f7684'); g.addColorStop(1, '#27313a');
        c.fillStyle = g; c.fillRect(0, wy, W, wh);
        c.fillStyle = '#e9e1d2'; for (let x = 0; x < W; x += 16) c.fillRect(x, wy, 2, wh);
        c.fillStyle = '#c9c2b4'; c.fillRect(0, wy + wh, W, 5); c.fillStyle = 'rgba(40,30,24,0.35)'; c.fillRect(0, wy + wh + 5, W, 2);
        for (let x = 0; x < W; x += 32) if (r.next() < 0.3) { l.fillStyle = '#e8d8b0'; l.fillRect(x, wy, 32, wh); }
        c.fillStyle = '#cdae86'; c.fillRect(W / 2 - 4, y, 8, fh); c.fillRect(0, y, 4, fh); c.fillRect(W - 4, y, 4, fh);
      }
    }),
    // Faculty houses: plaster, a window under its sunshade, a small balcony.
    house: facade(aniso, 14, 6, 6.4, [0xeee3cc, 0xe4d2b8, 0xf2e6d6], 0.4, (c, l, r, W, H) => {
      c.fillStyle = '#efe6d4'; c.fillRect(0, 0, W, H);
      for (let f = 0; f < 2; f++) {
        const y = f * H / 2, fh = H / 2;
        win(c, l, r, W * 0.14, y + fh * 0.3, W * 0.3, fh * 0.42, '#ffffff');
        c.fillStyle = '#cfc4ae'; c.fillRect(W * 0.1, y + fh * 0.24, W * 0.38, 5);
        c.fillStyle = '#3a332e'; c.fillRect(W * 0.58, y + fh * 0.2, W * 0.3, fh * 0.62);
        c.fillStyle = '#e8dfcc'; c.fillRect(W * 0.55, y + fh * 0.6, W * 0.36, fh * 0.22);
        c.fillStyle = 'rgba(90,70,55,0.25)'; c.fillRect(0, y + fh - 3, W, 3);
      }
    }),
    // Academic Complex East: smooth cream panels, a row of small square windows per floor.
    cream: facade(aniso, 18, 9, 7.6, [0xfff0e6], 0.2, (c, l, r, W, H) => {
      c.fillStyle = '#e6d2c5'; c.fillRect(0, 0, W, H);
      c.fillStyle = 'rgba(120,90,75,0.22)'; for (let x = 0; x < W; x += W / 6) c.fillRect(x, 0, 1.4, H); for (let y = 0; y < H; y += H / 8) c.fillRect(0, y, W, 1.4);
      for (let f = 0; f < 2; f++) for (let b = 0; b < 2; b++) win(c, l, r, W * (b + 0.38) / 2, H * (f + 0.34) / 2, W * 0.12, H * 0.16, '#f3e8df', 0.1);
    }),
    // Its blue ribbon glass: panes between slim pale mullions.
    ribbon: facade(aniso, 19, 6, 4.2, [0xffffff], 0.15, (c, _l, r, W, H) => {
      for (let i = 0; i < 4; i++) for (let j = 0; j < 3; j++) { const t = r.next() * 26, g = c.createLinearGradient(0, j * H / 3, W / 6, (j + 1) * H / 3); g.addColorStop(0, `rgb(${96 + t},${172 + t},${196 + t})`); g.addColorStop(1, `rgb(${44 + t},${112 + t},${142 + t})`); c.fillStyle = g; c.fillRect(i * W / 4, j * H / 3, W / 4, H / 3); }
      c.fillStyle = '#dfe6e6'; for (let i = 0; i <= 4; i++) c.fillRect(i * W / 4 - 1, 0, 2, H); for (let j = 0; j <= 3; j++) c.fillRect(0, j * H / 3 - 1, W, 2);
    }),
    // The Admin ("logo") building: big sandstone slabs, two strips of windows, a shadowed ground floor between piers. One tile is the full height.
    admin: facade(aniso, 20, 12, 14, [0xffffff], 0.2, (c, l, r, W, H) => {
      const Y = (m: number) => H - m / 14 * H;
      for (let i = 0; i < 14; i++) for (let j = 0; j < 8; j++) { const t = r.next() * 16; c.fillStyle = `rgb(${212 + t},${190 + t},${168 + t})`; c.fillRect(j * W / 8, i * H / 14, W / 8, H / 14); c.fillStyle = 'rgba(110,84,66,0.28)'; c.fillRect(j * W / 8, i * H / 14, 1, H / 14); c.fillRect(j * W / 8, i * H / 14, W / 8, 1); }
      for (const [y0, y1] of [[9.6, 11.2], [5.2, 6.7]] as const) {
        c.fillStyle = '#2b2f33'; c.fillRect(0, Y(y1), W, Y(y0) - Y(y1));
        for (let i = 0; i < 8; i++) { const g = c.createLinearGradient(0, Y(y1), 0, Y(y0)); g.addColorStop(0, '#8fa6b0'); g.addColorStop(1, '#3c4a54'); c.fillStyle = r.next() < 0.25 ? '#c9c4b4' : g; c.fillRect(i * W / 8 + 2, Y(y1) + 3, W / 8 - 4, Y(y0) - Y(y1) - 5); if (r.next() < 0.2) AC(c, i * W / 8 + 6, Y(y0) - 9); if (r.next() < 0.2) { l.fillStyle = '#e8d8b0'; l.fillRect(i * W / 8 + 2, Y(y1) + 3, W / 8 - 4, Y(y0) - Y(y1) - 5); } }
        c.fillStyle = 'rgba(50,36,28,0.45)'; c.fillRect(0, Y(y0), W, 2.5);
      }
      c.fillStyle = '#3a3530'; c.fillRect(0, Y(2.9), W, H - Y(2.9)); c.fillStyle = '#6f8894'; for (let i = 0; i < 6; i++) c.fillRect(i * W / 6 + 4, Y(2.5), W / 6 - 8, Y(0.5) - Y(2.5));
      c.fillStyle = '#e3d9c8'; c.fillRect(0, Y(2.9), 9, H); c.fillRect(W / 2 - 5, Y(2.9), 9, H);
    }),
    // The main building's slab: windows in a grid between pale stone fins and floor bands.
    slab: facade(aniso, 15, 8.4, 8.2, [0xffffff], 0.35, (c, l, r, W, H) => {
      c.fillStyle = '#e4dccb'; c.fillRect(0, 0, W, H);
      for (let f = 0; f < 2; f++) for (let b = 0; b < 4; b++) {
        const x = b * W / 4 + 5, y = f * H / 2 + 9, w = W / 4 - 10, h = H / 2 - 18;
        win(c, l, r, x, y, w, h, '#d9d2c2', 0.2);
      }
      c.fillStyle = '#f0ebe0'; for (let b = 0; b <= 4; b++) c.fillRect(b * W / 4 - 2.5, 0, 5, H);
      for (let f = 0; f < 2; f++) { c.fillStyle = '#f2ede3'; c.fillRect(0, f * H / 2, W, 6); c.fillStyle = 'rgba(40,30,24,0.3)'; c.fillRect(0, f * H / 2 + 6, W, 2); }
    }),
  };
}

/**
 * Walls round an outline, from 0 to `h`, textured in whole façade bays along each wall,
 * floor 0 at the bottom. Map points are (east, north); the result is in world space.
 */
export function prism(poly: Pt[], h: number, f: Facade, y0 = 0): THREE.BufferGeometry {
  let area = 0; poly.forEach((a, i) => { const b = poly[(i + 1) % poly.length]; area += a[0] * b[1] - b[0] * a[1]; });
  const p = area < 0 ? [...poly].reverse() : poly, pos: number[] = [], uv: number[] = [], v1 = h / f.h;
  // Bays run on round the whole outline, so walls split into short pieces keep full-size windows.
  let run = 0;
  for (let i = 0; i < p.length; i++) {
    const a = p[i], b = p[(i + 1) % p.length], len = Math.hypot(b[0] - a[0], b[1] - a[1]); if (len < 0.05) continue;
    const u0 = run / f.w, u1 = (run + len) / f.w; run += len;
    const A0 = [a[0], y0, -a[1]], B0 = [b[0], y0, -b[1]], B1 = [b[0], y0 + h, -b[1]], A1 = [a[0], y0 + h, -a[1]];
    pos.push(...A0, ...B0, ...B1, ...A0, ...B1, ...A1);
    uv.push(u0, 0, u1, 0, u1, v1, u0, 0, u1, v1, u0, v1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.computeVertexNormals();
  return g;
}

/** A flat roof over an outline at height `y`. */
export function roof(poly: Pt[], y: number): THREE.BufferGeometry {
  return new THREE.ShapeGeometry(new THREE.Shape(poly.map((q) => new THREE.Vector2(q[0], q[1])))).rotateX(-Math.PI / 2).translate(0, y, 0);
}

/** A wall of student graffiti: bright shapes, bold letters, drips. */
export function mural(seed: number): THREE.CanvasTexture {
  const cv = document.createElement('canvas'); cv.width = 512; cv.height = 192; const c = cv.getContext('2d', { willReadFrequently: true });
  let n = seed * 9301 + 49297; const r = () => ((n = (n * 9301 + 49297) % 233280) / 233280);
  if (c) {
    c.fillStyle = ['#2f6fb0', '#e8e2d4', '#3a8a6a', '#e0b84a'][Math.floor(r() * 4)]; c.fillRect(0, 0, 512, 192);
    for (let i = 0; i < 14; i++) { c.fillStyle = ['#d8202a', '#f2b92e', '#2f86c6', '#7b3fb0', '#3d9a62', '#f08a1c', '#ffffff', '#111111'][Math.floor(r() * 8)]; c.beginPath(); c.ellipse(r() * 512, r() * 192, 20 + r() * 70, 14 + r() * 40, r() * 3, 0, Math.PI * 2); c.fill(); }
    c.font = 'bold 76px Impact, "Segoe UI", sans-serif'; c.lineWidth = 8; c.strokeStyle = '#111';
    const words = ['RDV', 'IITD', 'PEACE', 'ART', 'TRYST', 'VIBE', 'HOSTEL'];
    const w = words[Math.floor(r() * words.length)]; c.fillStyle = ['#f2b92e', '#ffffff', '#e0457b', '#6fe0f0'][Math.floor(r() * 4)];
    c.save(); c.translate(256, 110); c.rotate(-0.08); c.strokeText(w, -c.measureText(w).width / 2, 0); c.fillText(w, -c.measureText(w).width / 2, 0); c.restore();
  }
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; return t;
}

import * as THREE from 'three';
import { Rng } from '../sim/math/rng';
import { normalFromHeight, tileableFbm, upsampleWrap } from './proceduralNoise';

/**
 * Procedurally generated interim textures (canvas). Labelled interim: M2 replaces them with
 * authored PBR texture sets. Generated deterministically from a seed.
 */
function canvas(size: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('2D canvas unavailable');
  return [c, ctx];
}

function toTexture(c: HTMLCanvasElement, srgb: boolean, anisotropy: number): THREE.CanvasTexture {
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.anisotropy = anisotropy;
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  return t;
}

/**
 * Asphalt, one tile = 14 m along the road (u) by the full width (v across, the white edge lines
 * at the track limits). Built from one height field so colour, roughness and the normal map agree:
 *  - aggregate: a dense grain of small stones, a few lighter and darker ones standing out;
 *  - blotches a few metres across (wrapping), so the surface is not one flat grey;
 *  - a faint polished band along the middle (the rubbered racing line is drawn by trackWear.ts);
 *  - worn, slightly dirty edge lines.
 * Tone: neutral to slightly warm mid grey (aged asphalt), not blue.
 */
export function asphaltTextures(anisotropy: number): { map: THREE.Texture; rough: THREE.Texture; normal: THREE.Texture } {
  const size = 1024, rng = new Rng(11);
  // Low-frequency fields at 1/4 resolution, upsampled (they have no detail finer than that).
  const blotch = upsampleWrap(tileableFbm(256, 4, 4, 71), 256, size), wear = upsampleWrap(tileableFbm(256, 16, 3, 73), 256, size);
  const fine = upsampleWrap(tileableFbm(512, 64, 2, 72), 512, size);
  const height = new Float32Array(size * size);
  const [c, ctx] = canvas(size);
  const [rc, rctx] = canvas(size);
  const img = ctx.createImageData(size, size), rimg = rctx.createImageData(size, size);
  const lineAt = (across: number) => (across > 0.0078 && across < 0.027) || (across > 0.973 && across < 0.9922);
  for (let y = 0; y < size; y++) {
    const across = y / size;
    const polish = Math.exp(-(((across - 0.5) / 0.2) ** 2));
    for (let x = 0; x < size; x++) {
      const i = y * size + x, n = rng.next();
      // Stones: most of the grain, plus sparse light quartz and dark chips.
      const stone = n > 0.975 ? 0.55 : n > 0.955 ? 0.3 : n < 0.03 ? -0.45 : (rng.next() - 0.5) * 0.35;
      height[i] = fine[i] * 0.6 + stone * 0.5 + (n > 0.955 ? 0.3 : 0);
      let v = 66 * (0.84 + blotch[i] * 0.32) * (1 + stone * 0.42) * (0.97 + fine[i] * 0.06);
      v *= 1 - polish * 0.07;
      let r = v * 1.0, g = v * 0.985, b = v * 0.955;
      let rough = 0.9 - polish * 0.12 + (rng.next() - 0.5) * 0.08 - Math.max(0, stone) * 0.15;
      if (lineAt(across)) {
        // Paint: off-white, worn through where the wear noise is high, a little grime.
        const worn = Math.min(1, Math.max(0, (wear[i] - 0.58) * 6)) * 0.85;
        const paint = 214 * (0.93 + fine[i] * 0.1);
        r = paint * (1 - worn) + r * worn; g = paint * 0.995 * (1 - worn) + g * worn; b = paint * 0.97 * (1 - worn) + b * worn;
        rough = 0.62 * (1 - worn) + rough * worn;
        height[i] = height[i] * worn + 0.25 * (1 - worn);
      }
      const k = i * 4;
      img.data[k] = r; img.data[k + 1] = g; img.data[k + 2] = b; img.data[k + 3] = 255;
      rimg.data[k] = rimg.data[k + 1] = rimg.data[k + 2] = Math.max(0, Math.min(1, rough)) * 255; rimg.data[k + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  rctx.putImageData(rimg, 0, 0);
  const [nc, nctx] = canvas(size);
  nctx.putImageData(normalFromHeight(height, size, 1.6), 0, 0);
  return { map: toTexture(c, true, anisotropy), rough: toTexture(rc, false, anisotropy), normal: toTexture(nc, false, anisotropy) };
}

export function grassTexture(anisotropy: number): THREE.Texture {
  const size = 256, rng = new Rng(23);
  const [c, ctx] = canvas(size);
  const img = ctx.createImageData(size, size);
  for (let i = 0; i < size * size; i++) {
    const n = rng.next();
    const stripe = Math.floor(i / size / 64) % 2 ? 1.06 : 0.94;
    img.data[i * 4] = (52 + n * 26) * stripe;
    img.data[i * 4 + 1] = (92 + n * 40) * stripe;
    img.data[i * 4 + 2] = (40 + n * 18) * stripe;
    img.data[i * 4 + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  return toTexture(c, true, anisotropy);
}

export function gravelTexture(anisotropy: number): THREE.Texture {
  const size = 256, rng = new Rng(37);
  const [c, ctx] = canvas(size);
  ctx.fillStyle = '#9c8e76'; ctx.fillRect(0, 0, size, size);
  for (let i = 0; i < 9000; i++) {
    const g = 110 + rng.next() * 110;
    ctx.fillStyle = `rgb(${g},${g * 0.93},${g * 0.8})`;
    ctx.fillRect(rng.next() * size, rng.next() * size, 1 + rng.next() * 2.5, 1 + rng.next() * 2.5);
  }
  return toTexture(c, true, anisotropy);
}

/**
 * Kerb, one tile = four stripes along (trackView sweeps it at 6 m per tile: 1.5 m stripes) by the kerb width (v 0 = track edge, 1 = outside).
 * Painted red/white with the paint worn and dirty, dark rubber smeared on the track side where cars
 * ride it, and a rough painted-concrete grain (normal map).
 */
export function kerbTexture(anisotropy: number): { map: THREE.Texture; normal: THREE.Texture } {
  const W = 512, rng = new Rng(29);
  const grain = tileableFbm(W, 48, 2, 81), blot = upsampleWrap(tileableFbm(128, 6, 4, 82), 128, W), streak = upsampleWrap(tileableFbm(128, 3, 3, 83), 128, W);
  const [c, ctx] = canvas(W);
  const img = ctx.createImageData(W, W);
  const height = new Float32Array(W * W);
  for (let y = 0; y < W; y++) {
    const v = 1 - y / W; // canvas row 0 is v = 1 (outside edge)
    for (let x = 0; x < W; x++) {
      const i = y * W + x, red = Math.floor((x / W) * 4) % 2 === 0;
      const edge = Math.min(x % (W / 4), W / 4 - (x % (W / 4))); // px to the nearest stripe joint
      let r = red ? 168 : 222, g = red ? 32 : 220, b = red ? 38 : 210;
      const shade = 0.9 + grain[i] * 0.14 + (rng.next() - 0.5) * 0.05;
      r *= shade; g *= shade; b *= shade;
      // Paint worn to concrete in patches, more at the joints.
      const worn = Math.min(1, Math.max(0, (blot[i] - 0.62 + (edge < 3 ? 0.2 : 0)) * 5)) * 0.7;
      r = r * (1 - worn) + 128 * worn; g = g * (1 - worn) + 124 * worn; b = b * (1 - worn) + 116 * worn;
      // Rubber: dark, streaky along u, strongest at the track-side edge.
      const rub = Math.max(0, 1 - v / 0.55) ** 1.5 * (0.35 + streak[(i + x * 7) % (W * W)] * 0.65) * 0.75;
      r *= 1 - rub; g *= 1 - rub; b *= 1 - rub * 0.95;
      // Dust toward the outside edge.
      const dust = Math.max(0, (v - 0.75) / 0.25) * 0.25;
      r = r * (1 - dust) + 150 * dust; g = g * (1 - dust) + 140 * dust; b = b * (1 - dust) + 120 * dust;
      const k = i * 4;
      img.data[k] = r; img.data[k + 1] = g; img.data[k + 2] = b; img.data[k + 3] = 255;
      height[i] = grain[i] + (rng.next() - 0.5) * 0.3 - worn * 0.4;
    }
  }
  ctx.putImageData(img, 0, 0);
  const [nc, nctx] = canvas(W);
  nctx.putImageData(normalFromHeight(height, W, 1.2), 0, 0);
  return { map: toTexture(c, true, anisotropy), normal: toTexture(nc, false, anisotropy) };
}

/** Simple livery: base colour with a stripe and number panel. Original design, no logos. */
export function liveryTexture(): THREE.Texture {
  const [c, ctx] = canvas(512);
  ctx.fillStyle = '#0d1b2a'; ctx.fillRect(0, 0, 512, 512);
  const grad = ctx.createLinearGradient(0, 0, 512, 0);
  grad.addColorStop(0, '#d7ff3f'); grad.addColorStop(1, '#8fd61a');
  ctx.fillStyle = grad; ctx.fillRect(0, 210, 512, 46);
  ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 256, 512, 8);
  ctx.fillStyle = '#f2f2ee';
  ctx.font = 'bold 120px Arial'; ctx.textAlign = 'center';
  ctx.fillText('26', 256, 160);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

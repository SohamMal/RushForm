import * as THREE from 'three';
import { Rng } from '../../sim/math/rng';
import { tileableFbm, upsampleWrap } from '../proceduralNoise';

/**
 * Canvas textures for circuit dressing. All original: invented brands only ("RUSHFORM",
 * "PARCO REALE", "KESTREL ENGINEERING", "VOLTANO"), no real sponsors or circuit marks.
 */
function canvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('2D canvas unavailable');
  return [c, ctx];
}

function tex(c: HTMLCanvasElement, aniso: number, srgb = true, repeat = true): THREE.CanvasTexture {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.anisotropy = aniso;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

const FONT = 'Arial Black, Arial, sans-serif';

/** The circuit's own name on the boards and banners; set before the track is built. */
export let venueName = 'Brianza Park';
export function setVenueName(circuit: string): void {
  venueName = circuit.replace(/ (Grand Prix |Test )?(Circuit|International)$/, '');
}

/** Concrete barrier face with advertising panels. One repeat = 3 panels (u), full wall height (v). */
export function wallTexture(aniso: number): THREE.Texture {
  const [c, ctx] = canvas(2048, 128);
  const rng = new Rng(77);
  ctx.fillStyle = '#b9bcbd'; ctx.fillRect(0, 0, 2048, 128);
  for (let i = 0; i < 5000; i++) { const g = 150 + rng.next() * 60; ctx.fillStyle = `rgb(${g},${g},${g})`; ctx.fillRect(rng.next() * 2048, rng.next() * 128, 2, 2); }
  const panels: [string, string, string][] = [['RUSHFORM', '#0b2238', '#c8f53a'], [venueName.toUpperCase(), '#f2f2ee', '#8c1d24'], [venueName === 'Mumbai Street' ? 'MALVADKAR ENGINEERING' : 'KESTREL ENGINEERING', '#14161a', '#e8e8e8']];
  panels.forEach(([text, bg, fg], i) => {
    const x0 = i * 682 + 8;
    ctx.fillStyle = bg; ctx.fillRect(x0, 18, 666, 92);
    ctx.fillStyle = fg; ctx.font = `900 ${text.length > 19 ? 40 : text.length > 12 ? 44 : 60}px ${FONT}`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(text, x0 + 333, 66);
  });
  return tex(c, aniso);
}

/** Chain-link catch fencing (transparent between wires). */
export function fenceTexture(aniso: number): THREE.Texture {
  const [c, ctx] = canvas(128, 128);
  ctx.clearRect(0, 0, 128, 128);
  ctx.strokeStyle = 'rgba(200,205,210,0.95)'; ctx.lineWidth = 3;
  for (let k = -128; k <= 256; k += 32) {
    ctx.beginPath(); ctx.moveTo(k, 0); ctx.lineTo(k + 128, 128); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(k, 128); ctx.lineTo(k + 128, 0); ctx.stroke();
  }
  const t = tex(c, aniso);
  t.premultiplyAlpha = false;
  return t;
}

/** Stacked tyre wall seen side-on: rows of tyres with a belt strap. One repeat ≈ 2.4 m. */
export function tyreWallTexture(aniso: number): THREE.Texture {
  const [c, ctx] = canvas(256, 128);
  ctx.fillStyle = '#0c0c0d'; ctx.fillRect(0, 0, 256, 128);
  for (let row = 0; row < 3; row++) {
    for (let k = 0; k < 4; k++) {
      const x = k * 64 + (row % 2) * 32, y = 22 + row * 42;
      const g = ctx.createRadialGradient(x + 32, y, 4, x + 32, y, 30);
      g.addColorStop(0, '#2a2a2c'); g.addColorStop(0.55, '#141415'); g.addColorStop(1, '#050505');
      ctx.fillStyle = g; ctx.beginPath(); ctx.ellipse(x + 32, y, 31, 20, 0, 0, Math.PI * 2); ctx.fill();
    }
  }
  ctx.fillStyle = '#c8f53a'; ctx.fillRect(0, 54, 256, 10); // conveyor belt facing
  ctx.fillStyle = '#0b2238'; ctx.fillRect(0, 57, 256, 4);
  return tex(c, aniso);
}

/**
 * One seating row of spectators (u: 12 m along the row, v: riser + tread of one row).
 * About 0.5 m per seat, so figures are drawn at a believable size instead of as noise.
 */
export function crowdTexture(aniso: number): THREE.Texture {
  const [c, ctx] = canvas(1024, 128);
  const rng = new Rng(91);
  // Canvas top half maps to the tread (v .5–1), bottom half to the riser (v 0–.5).
  ctx.fillStyle = '#3b434c'; ctx.fillRect(0, 0, 1024, 64);
  ctx.fillStyle = '#5d6670'; ctx.fillRect(0, 64, 1024, 64);
  const shirts = ['#b8392f', '#e9e6df', '#2f55a8', '#d9b541', '#26282b', '#8fae3a', '#c46b2a', '#5b3f86', '#3f8a55', '#7a2328', '#e9e6df', '#26282b'];
  const skin = ['#e0b896', '#c99470', '#8d5a3b', '#f1cfb0', '#5c3b28'];
  const seat = 1024 / 24;
  for (let i = 0; i < 24; i++) {
    if (rng.next() < 0.1) continue; // empty seat
    const x = i * seat + seat / 2 + (rng.next() - 0.5) * 6, y = 74 + (rng.next() - 0.5) * 8;
    ctx.fillStyle = shirts[Math.floor(rng.next() * shirts.length)];
    ctx.beginPath(); ctx.roundRect(x - 15, y - 34, 30, 50, 8); ctx.fill();
    ctx.fillStyle = skin[Math.floor(rng.next() * skin.length)];
    ctx.beginPath(); ctx.arc(x, y - 44, 10, 0, Math.PI * 2); ctx.fill();
    if (rng.next() < 0.35) { ctx.fillStyle = shirts[Math.floor(rng.next() * shirts.length)]; ctx.fillRect(x - 11, y - 56, 22, 7); } // cap
  }
  return tex(c, aniso);
}

/** Pit building façade: 10 garages per repeat, lit interiors, team boards. */
export function garageTexture(aniso: number): THREE.Texture {
  const [c, ctx] = canvas(2048, 256);
  ctx.fillStyle = '#d8dcdf'; ctx.fillRect(0, 0, 2048, 256);
  const teams = ['RUSHFORM', 'VOLTANO', 'KESTREL', 'NORDHAVN', 'ORBIS', 'RUSHFORM', 'VOLTANO', 'KESTREL', 'NORDHAVN', 'ORBIS'];
  const colours = ['#0b2238', '#8c1d24', '#1f5f8b', '#2c6b3a', '#5a3a8b'];
  for (let i = 0; i < 10; i++) {
    const x = i * 204.8;
    ctx.fillStyle = colours[i % 5]; ctx.fillRect(x + 6, 28, 192, 40);
    ctx.fillStyle = '#ffffff'; ctx.font = `900 26px ${FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(teams[i], x + 102, 49);
    const g = ctx.createLinearGradient(0, 84, 0, 256);
    g.addColorStop(0, '#f7f3e6'); g.addColorStop(1, '#9aa0a6');
    ctx.fillStyle = g; ctx.fillRect(x + 14, 84, 176, 172);
    ctx.fillStyle = 'rgba(40,46,54,0.6)'; for (let k = 0; k < 6; k++) ctx.fillRect(x + 14, 84 + k * 29, 176, 3);
    ctx.fillStyle = '#4d5359'; ctx.fillRect(x, 0, 6, 256);
  }
  ctx.fillStyle = '#2f3a46'; ctx.fillRect(0, 0, 2048, 18);
  return tex(c, aniso);
}

/** Braking-distance board face ("150" / "100" / "50"). */
export function boardTexture(aniso: number, label: string): THREE.Texture {
  const [c, ctx] = canvas(256, 160);
  ctx.fillStyle = '#f4f4f0'; ctx.fillRect(0, 0, 256, 160);
  ctx.fillStyle = '#0b2238'; ctx.fillRect(0, 0, 256, 10); ctx.fillRect(0, 150, 256, 10);
  ctx.fillStyle = '#111'; ctx.font = `900 110px ${FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(label, 128, 84);
  return tex(c, aniso, true, false);
}

/**
 * Mown grass, one tile = 12.5 m (the ground repeats it 720 times over 9 km). Olive, not neon: real
 * turf in sun is a dull yellow-green. Fine blade streaks, soft clumps, and four mowing stripes per
 * tile with a gentle (±3 %) brightness change, as the cut catches the light. Large-scale variation
 * (drier and lusher areas) is in the ground's vertex colours, so the tile does not repeat visibly.
 */
export function lawnTexture(aniso: number): THREE.Texture {
  const size = 512, rng = new Rng(23);
  const clump = upsampleWrap(tileableFbm(128, 8, 4, 61), 128, size), blade = tileableFbm(size, 96, 2, 62);
  const [c, ctx] = canvas(size, size);
  const img = ctx.createImageData(size, size);
  for (let y = 0; y < size; y++) {
    const stripe = 1 + 0.03 * Math.cos((y / size) * Math.PI * 8);
    for (let x = 0; x < size; x++) {
      const i = y * size + x, n = rng.next();
      // Blades: streaks along x (the mowing direction), a few bright tips and dark gaps.
      const b = blade[y * size + ((x * 3) % size)];
      const tone = stripe * (0.86 + clump[i] * 0.22) * (0.88 + b * 0.24) * (n > 0.97 ? 1.18 : n < 0.04 ? 0.78 : 1);
      const dry = Math.max(0, clump[i] - 0.6) * 0.5; // slightly yellower in the clump highs
      const k = i * 4;
      img.data[k] = (70 + dry * 60) * tone;
      img.data[k + 1] = 94 * tone;
      img.data[k + 2] = (44 - dry * 10) * tone;
      img.data[k + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return tex(c, aniso);
}

/** Ghat-road parapet: rough stone blocks painted black and white in turn, chipped and rain-streaked (22.5 m a tile). */
export function parapetTexture(aniso: number): THREE.Texture {
  const c = document.createElement('canvas'); c.width = 2048; c.height = 64; const x = c.getContext('2d'), n = 12, w = 2048 / n;
  let seed = 97; const r = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  if (x) for (let i = 0; i < n; i++) {
    x.fillStyle = i % 2 ? '#1a1a1b' : '#cfccc2'; x.fillRect(i * w, 0, w + 1, 64);
    for (let k = 0; k < 46; k++) { const a = r(); x.fillStyle = a < 0.4 ? `rgba(98,90,80,${0.25 + r() * 0.5})` : a < 0.6 ? `rgba(66,92,40,${0.15 + r() * 0.35})` : i % 2 ? `rgba(120,118,112,${r() * 0.3})` : `rgba(70,66,58,${r() * 0.3})`; x.fillRect(i * w + r() * w, a < 0.6 ? 40 + r() * 24 : r() * 40, 2 + r() * 13, 1 + r() * (a < 0.6 ? 5 : 24)); }
    x.fillStyle = 'rgba(0,0,0,0.6)'; x.fillRect(i * w, 0, 3, 64);
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = THREE.RepeatWrapping; t.anisotropy = aniso; return t;
}

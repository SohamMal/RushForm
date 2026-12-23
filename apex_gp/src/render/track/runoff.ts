import * as THREE from 'three';
import { createProjection, type TrackModel } from '../../sim/track/trackModel';
import { Rng } from '../../sim/math/rng';
import { tileableFbm } from '../proceduralNoise';

/**
 * Paved, painted run-off behind the kerbs (F1 25 reference shots 2, 3, 5: a flat painted band right
 * behind the kerb, then plain asphalt run-off). Drawn from the physics `runoffMask` and `runoffEdge` (tapered ends),
 * so the strip you see is exactly where the tyres get the `runoff` surface (SurfaceId.Runoff).
 * Original pattern: a muted green paint band with worn edges, then grey dusty asphalt with tyre marks.
 * One mesh, one draw call.
 */

/** Texture tile length along the track (m). */
const TILE = 8;
/** Fraction of the run-off width painted green (from the kerb outwards). */
const PAINT = 0.36;

function runoffTexture(aniso: number): THREE.CanvasTexture {
  const W = 256, H = 256, rng = new Rng(53);
  const grain = tileableFbm(W, 40, 2, 91), blot = tileableFbm(W, 5, 4, 92), streak = tileableFbm(W, 3, 3, 93);
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  const img = ctx.createImageData(W, H);
  for (let y = 0; y < H; y++) {
    const v = 1 - y / H; // canvas row 0 is v = 1 (outer edge); v = 0 at the kerb
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      const shade = 0.9 + grain[i] * 0.16 + (rng.next() - 0.5) * 0.06;
      // Wavy, worn boundary between the paint and the asphalt.
      const edge = PAINT + (blot[(i * 3) % (W * W)] - 0.5) * 0.04;
      let r: number, g: number, b: number;
      if (v < edge) {
        r = 62; g = 122; b = 92; // muted green paint
        const worn = Math.min(1, Math.max(0, (blot[i] - 0.66) * 4)) * 0.6;
        r = r * (1 - worn) + 96 * worn; g = g * (1 - worn) + 98 * worn; b = b * (1 - worn) + 94 * worn;
      } else {
        const d = 86 + blot[i] * 22; // grey asphalt, lighter with dust further out
        r = d + v * 14; g = d + v * 12; b = d + v * 8;
      }
      r *= shade; g *= shade; b *= shade;
      // Tyre marks: dark streaks along the track, strongest near the kerb where cars run wide.
      const rub = Math.max(0, 1 - v / 0.7) * Math.max(0, streak[(y % W) * W + ((x * 5) % W)] - 0.45) * 1.6;
      const k = 1 - Math.min(0.55, rub);
      img.data[i * 4] = r * k; img.data[i * 4 + 1] = g * k; img.data[i * 4 + 2] = b * k; img.data[i * 4 + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = THREE.RepeatWrapping; t.wrapT = THREE.ClampToEdgeWrapping;
  t.anisotropy = aniso;
  t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter;
  return t;
}

export function buildRunoff(track: TrackModel, aniso: number): THREE.Mesh | null {
  const half = track.def.width / 2, kerbIn = half + track.def.kerb.width - 0.05;
  // v across: 0 at the kerb's outer edge, 1 at full width, so the paint band has the same width everywhere.
  const full = Math.max(track.runoffOuter, track.gravelInner) - kerbIn;
  if (full < 0.5) return null;
  const n = track.runoffMask.length, Y = 0.008, pr = createProjection();
  const pos: number[] = [], uv: number[] = [], idx: number[] = [];
  for (const [k, bit, side] of [[0, 1, 1], [1, 2, -1]] as const) {
    const edge = track.runoffEdge[k], mask = track.runoffMask;
    let start = -1;
    for (let i = 0; i < n; i++) if (!(mask[i] & bit)) { start = i; break; }
    if (start < 0) continue; // run-off all the way round: not on any circuit we ship
    // Each run plus one sample either side, where the edge is back at the kerb: the strip closes to a point.
    let runStart = -1;
    for (let j = 1; j <= n; j++) {
      const on = (mask[(start + j) % n] & bit) !== 0;
      if (on && runStart < 0) runStart = j;
      if (on || runStart < 0) continue;
      let prev = -1, prevOk = false;
      for (let q = runStart - 1; q <= j; q++) {
        const i = (start + q) % n, s = track.sampleS(i);
        // Inner edge: behind the kerb where there is one, else at the road's painted edge band.
        const inner = track.kerbMask[i] & bit ? kerbIn : half + 0.4;
        const out = mask[i] & bit ? Math.max(edge[i], inner + 0.01) : inner + 0.01;
        const a = track.poseAt(s, side * inner), b = track.poseAt(s, side * out);
        track.project(b.x, b.y, pr);
        const ok = Math.abs(pr.lateral) > out - 0.75; // folded inside a tight corner?
        const base = pos.length / 3;
        pos.push(a.x, Y, -a.y, b.x, Y, -b.y);
        const u = (runStart + q) * track.segmentLength / TILE;
        uv.push(u, (inner - kerbIn) / full, u, (out - kerbIn) / full);
        if (prev >= 0 && ok && prevOk) {
          // Wind each quad so it faces up.
          const ax = pos[prev * 3], az = pos[prev * 3 + 2], bx = pos[base * 3], bz = pos[base * 3 + 2];
          const cx = pos[prev * 3 + 3], cz = pos[prev * 3 + 5];
          const up = (bz - az) * (cx - ax) - (bx - ax) * (cz - az) > 0;
          if (up) idx.push(prev, base, prev + 1, prev + 1, base, base + 1);
          else idx.push(prev, prev + 1, base, prev + 1, base + 1, base);
        }
        prev = base; prevOk = ok;
      }
      runStart = -1;
    }
  }
  if (!idx.length) return null;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ map: runoffTexture(aniso), roughness: 0.85 }));
  mesh.receiveShadow = true;
  mesh.name = 'pavedRunoff';
  return mesh;
}

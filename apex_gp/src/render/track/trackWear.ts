import * as THREE from 'three';
import { Rng } from '../../sim/math/rng';
import { racingLineOffsets } from '../../sim/track/racingLine';
import type { TrackModel } from '../../sim/track/trackModel';

/**
 * Track wear, laid over the asphalt as thin transparent ribbons:
 *  - the rubbered racing line (two darker wheel tracks along the minimum-curvature line), darkest
 *    where cars brake and accelerate hard;
 *  - black lock-up / braking streaks into the heavy braking zones;
 *  - patched repairs (fresher, darker asphalt with sealed seams) and older, lighter sections.
 * Everything is generated from the track geometry with a fixed seed: no textures from outside.
 */
interface Rib { pos: number[]; uv: number[]; col: number[]; idx: number[] }
const rib = (): Rib => ({ pos: [], uv: [], col: [], idx: [] });

function canvasTex(w: number, h: number, draw: (ctx: CanvasRenderingContext2D) => void, aniso: number): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('2D canvas unavailable');
  draw(ctx);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = aniso;
  t.wrapS = THREE.RepeatWrapping;
  return t;
}

/** Rubber band across v (0..1 = one side to the other): two soft dark wheel tracks with streaks along u. */
function rubberTexture(aniso: number): THREE.CanvasTexture {
  return canvasTex(512, 128, (ctx) => {
    const rng = new Rng(5), img = ctx.createImageData(512, 128);
    const streak = new Float32Array(128);
    for (let y = 0; y < 128; y++) streak[y] = 0.75 + rng.next() * 0.5;
    for (let y = 0; y < 128; y++) {
      const v = y / 127;
      // Wheel tracks at 0.21 and 0.79 of a 3.8 m band (1.6 m track width plus spread).
      const band = Math.exp(-(((v - 0.21) / 0.13) ** 2)) + Math.exp(-(((v - 0.79) / 0.13) ** 2)) + 0.35 * Math.exp(-(((v - 0.5) / 0.3) ** 2));
      for (let x = 0; x < 512; x++) {
        const i = (y * 512 + x) * 4;
        const a = Math.min(1, band * streak[y] * (0.8 + rng.next() * 0.4));
        img.data[i] = 14; img.data[i + 1] = 14; img.data[i + 2] = 15; img.data[i + 3] = Math.round(255 * a);
      }
    }
    ctx.putImageData(img, 0, 0);
  }, aniso);
}

/** One tyre streak (u along, v across): dark core with ragged edges and gaps. */
function streakTexture(aniso: number): THREE.CanvasTexture {
  return canvasTex(512, 32, (ctx) => {
    const rng = new Rng(9), img = ctx.createImageData(512, 32);
    let gap = 1;
    for (let x = 0; x < 512; x++) {
      if (rng.next() < 0.01) gap = rng.next() < 0.5 ? 0.35 : 1; // patchy contact
      for (let y = 0; y < 32; y++) {
        const v = (y - 15.5) / 16, i = (y * 512 + x) * 4;
        const a = Math.max(0, 1 - v * v * 1.4) * (0.7 + rng.next() * 0.3) * gap;
        img.data[i] = 10; img.data[i + 1] = 10; img.data[i + 2] = 11; img.data[i + 3] = Math.round(255 * a);
      }
    }
    ctx.putImageData(img, 0, 0);
  }, aniso);
}

/** Asphalt patch: even tone with a darker sealed seam around the edge. */
function patchTexture(aniso: number): THREE.CanvasTexture {
  const t = canvasTex(256, 128, (ctx) => {
    const rng = new Rng(3);
    ctx.fillStyle = 'rgba(255,255,255,0.9)'; ctx.fillRect(0, 0, 256, 128);
    for (let k = 0; k < 900; k++) { ctx.fillStyle = `rgba(255,255,255,${(rng.next() * 0.3).toFixed(2)})`; ctx.fillRect(rng.next() * 256, rng.next() * 128, 2, 2); }
    ctx.strokeStyle = 'rgba(0,0,0,1)'; ctx.lineWidth = 6; ctx.strokeRect(3, 3, 250, 122);
  }, aniso);
  t.wrapS = THREE.ClampToEdgeWrapping;
  return t;
}

/** Add a ribbon from s0 to s1 (s from the start line) with centre offset lat(s), half width hw(s) and RGBA colour col(s). */
function addRibbon(r: Rib, track: TrackModel, s0: number, s1: number, lat: (s: number) => number, hw: (s: number) => number,
  col: (s: number) => [number, number, number, number], uOf: (s: number) => number, y: number, step = 1): void {
  const n = Math.max(1, Math.ceil((s1 - s0) / step));
  const base = r.pos.length / 3;
  for (let k = 0; k <= n; k++) {
    const s = s0 + ((s1 - s0) * k) / n, l = lat(s), w = hw(s), c = col(s), u = uOf(s);
    const a = track.poseAt(s, l + w), b = track.poseAt(s, l - w);
    r.pos.push(a.x, y, -a.y, b.x, y, -b.y);
    r.uv.push(u, 0, u, 1);
    r.col.push(...c, ...c);
    if (k < n) { const q = base + k * 2; r.idx.push(q, q + 1, q + 2, q + 1, q + 3, q + 2); }
  }
}

function mesh(r: Rib, map: THREE.Texture, order: number, roughness: number): THREE.Mesh {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(r.pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(r.uv, 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(r.col, 4));
  g.setIndex(r.idx);
  g.computeVertexNormals();
  // Ribbons are generated in either winding; force +Y normals so lighting matches the road.
  const nrm = g.getAttribute('normal') as THREE.BufferAttribute;
  for (let i = 0; i < nrm.count; i++) nrm.setXYZ(i, 0, 1, 0);
  const m = new THREE.MeshStandardMaterial({
    map, vertexColors: true, transparent: true, depthWrite: false, roughness, metalness: 0,
    polygonOffset: true, polygonOffsetFactor: -1 - order, polygonOffsetUnits: -4 - 2 * order, side: THREE.DoubleSide,
  });
  const o = new THREE.Mesh(g, m);
  o.receiveShadow = true;
  o.renderOrder = 1 + order;
  return o;
}

/** Start (s, m) of each corner tighter than R 100 m that follows at least 150 m with R > 100 m. */
export function brakingZones(L: number, curvAt: (s: number) => number): number[] {
  const zones: number[] = [];
  let straight = 0;
  for (let s = 0; s < 2 * L; s += 2) {
    if (Math.abs(curvAt(s)) <= 0.01) { straight += 2; continue; }
    if (straight >= 150 && s >= L) zones.push(s - L);
    straight = 0;
  }
  return zones;
}

export function buildTrackWear(track: TrackModel, aniso: number): THREE.Group {
  const group = new THREE.Group();
  group.name = 'track-wear';
  const p = track.path, n = p.count, L = track.length, half = track.def.width / 2;
  const off = racingLineOffsets(track);
  const idxOf = (s: number) => Math.floor((track.wrapS(s + track.def.startFinishS) / L) * n) % n;
  const lineAt = (s: number) => off[idxOf(s)];
  const curvAt = (s: number) => p.curvature[idxOf(s)];

  // Heavy braking zones: tight corners (R < 100 m) after at least 150 m of fast track (R > 100 m;
  // gentle turn-in samples at the start of a corner must not end the run).
  const zones = brakingZones(L, curvAt);
  const nearZone = (s: number) => {
    let best = 0;
    for (const z of zones) {
      let d = track.wrapS(z - s); // metres until the corner
      if (d > L / 2) d -= L;
      if (d >= -25 && d <= 160) best = Math.max(best, d < 0 ? 1 + d / 25 : 1 - d / 160);
    }
    return best;
  };

  // --- rubbered racing line
  const rubber = rib();
  addRibbon(rubber, track, 0, L, lineAt, () => 1.9, (s) => {
    const k = Math.min(1, Math.abs(curvAt(s)) / 0.012);
    return [1, 1, 1, Math.min(0.9, 0.38 + 0.25 * k + 0.35 * nearZone(s))];
  }, (s) => s / 40, 0.004, 1);
  group.add(mesh(rubber, rubberTexture(aniso), 0, 0.72));

  // --- braking / lock-up streaks into each heavy braking zone
  const rng = new Rng(4242), streaks = rib();
  for (const z of zones) {
    for (let k = 0; k < 9; k++) {
      const len = 25 + rng.next() * 90, start = z - 20 - len * (0.6 + rng.next() * 0.6);
      const side = k % 2 ? 0.8 : -0.8, dl = (rng.next() - 0.5) * 1.6, wob = rng.next() * 6.28, amp = 0.15 + rng.next() * 0.35;
      const alpha = 0.45 + rng.next() * 0.45;
      addRibbon(streaks, track, start, start + len,
        (s) => Math.max(-half + 0.5, Math.min(half - 0.5, lineAt(s) + side + dl + amp * Math.sin(wob + (s - start) / 9))),
        () => 0.13,
        (s) => { const u = (s - start) / len; return [1, 1, 1, alpha * Math.min(1, u * 8) * Math.min(1, (1 - u) * 3)]; },
        (s) => (s - start) / 30, 0.006, 1);
    }
  }
  group.add(mesh(streaks, streakTexture(aniso), 1, 0.8));

  // --- repairs: fresh dark patches and older light sections
  const prng = new Rng(77), patches = rib();
  for (let k = 0; k < 34; k++) {
    const s0 = prng.next() * L, len = 3 + prng.next() * (prng.next() < 0.3 ? 40 : 12);
    const w = 1.2 + prng.next() * (half - 1.2), c = (prng.next() - 0.5) * 2 * (half - w / 2);
    const dark = prng.next() < 0.6;
    const tone: [number, number, number, number] = dark ? [0.07, 0.07, 0.075, 0.28] : [0.62, 0.62, 0.6, 0.12];
    addRibbon(patches, track, s0, s0 + len, () => c, () => w / 2, () => tone, (s) => (s - s0) / len, 0.002, 1);
  }
  group.add(mesh(patches, patchTexture(aniso), 0, 0.95));
  return group;
}

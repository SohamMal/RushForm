import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { Rng } from '../../sim/math/rng';

/**
 * Procedural tree crowns, built once and instanced: a broadleaf crown is clumps of alpha-tested
 * leaf cards around an opaque core, a conifer a stack of drooping tiers with a needle texture
 * (2026-12-05: replaced the solid blob crowns, which read as cartoon next to reference screenshots). Vertex colours carry the shading the flat material cannot:
 * darker underneath and inside the crown (ambient occlusion), lighter on top, with leaf-clump
 * noise. Per-instance colour (InstancedMesh.setColorAt) multiplies on top, for species tints.
 * Unit size: broadleaf crown about 2 m across, conifer 1 m radius x 1 m tall (scaled per instance).
 */

/** Cheap smooth 3D value noise (deterministic, no tables). */
function hash(x: number, y: number, z: number): number {
  const h = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453;
  return h - Math.floor(h);
}
function noise3(x: number, y: number, z: number): number {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
  const xf = x - xi, yf = y - yi, zf = z - zi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf), w = zf * zf * (3 - 2 * zf);
  let r = 0;
  for (let dz = 0; dz < 2; dz++) for (let dy = 0; dy < 2; dy++) for (let dx = 0; dx < 2; dx++) {
    r += hash(xi + dx, yi + dy, zi + dz) * (dx ? u : 1 - u) * (dy ? v : 1 - v) * (dz ? w : 1 - w);
  }
  return r;
}

/** Shade a crown geometry: occlusion from height and distance to the crown axis, plus clump noise. */
function shade(g: THREE.BufferGeometry, yMin: number, yMax: number, radius: number, seed: number): void {
  const pos = g.getAttribute('position');
  const col = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const h = (y - yMin) / (yMax - yMin);
    const out = Math.min(1, Math.hypot(x, z) / radius);
    const clump = noise3(x * 2.2 + seed, y * 2.2, z * 2.2);
    const b = (0.45 + 0.55 * h) * (0.7 + 0.3 * out) * (0.78 + 0.44 * clump);
    // Slightly yellower where lit from above, bluer in the shade.
    col[i * 3] = b * (0.92 + 0.12 * h); col[i * 3 + 1] = b; col[i * 3 + 2] = b * (1.02 - 0.12 * h);
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
}

/**
 * Leaf atlas, 2 x 2 cells of 256 px: each cell a ragged cluster of a few hundred small leaves with
 * gaps (alpha), drawn nearly neutral so the per-tree instance colour sets the hue. The top-left
 * 16 px corner is solid, for the opaque crown core. Original, generated from a seed.
 */
function leafAtlas(aniso: number): THREE.CanvasTexture {
  const S = 512, C = 256, c = document.createElement('canvas');
  c.width = c.height = S;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('2D canvas unavailable');
  const rng = new Rng(77);
  ctx.fillStyle = 'rgb(150,170,120)';
  ctx.fillRect(0, 0, 16, 16);
  for (let cell = 0; cell < 4; cell++) {
    const ox = (cell % 2) * C, oy = Math.floor(cell / 2) * C;
    // Cluster outline: a few overlapping circles, kept clear of the cell edges and the solid corner.
    const lobes = Array.from({ length: 4 }, () => [C * (0.32 + rng.next() * 0.36), C * (0.32 + rng.next() * 0.36), C * (0.16 + rng.next() * 0.12)]);
    const inside = (x: number, y: number) => lobes.some(([lx, ly, lr]) => Math.hypot(x - lx, y - ly) < lr);
    for (let n = 0, tries = 0; n < 520 && tries < 8000; tries++) {
      const x = rng.next() * C, y = rng.next() * C;
      if (!inside(x, y)) continue;
      n++;
      const l = 150 + rng.next() * 95, len = 7 + rng.next() * 8, w = 3.5 + rng.next() * 3;
      ctx.fillStyle = `rgb(${(l * (0.86 + rng.next() * 0.1)).toFixed(0)},${l.toFixed(0)},${(l * (0.62 + rng.next() * 0.12)).toFixed(0)})`;
      ctx.beginPath(); ctx.ellipse(ox + x, oy + y, len, w, rng.next() * Math.PI, 0, Math.PI * 2); ctx.fill();
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = aniso;
  return t;
}

/** Needle texture for conifer tiers: u around the tier, v from its top (1) to its ragged hem (0). */
function needleTexture(aniso: number): THREE.CanvasTexture {
  const W = 256, H = 128, c = document.createElement('canvas');
  c.width = W; c.height = H;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('2D canvas unavailable');
  const rng = new Rng(55);
  ctx.fillStyle = 'rgb(120,140,110)';
  ctx.fillRect(0, 0, W, H * 0.35); // dense, opaque near the trunk
  for (let i = 0; i < 900; i++) {
    const x = rng.next() * W, len = H * (0.45 + rng.next() * 0.55), l = 110 + rng.next() * 90;
    ctx.strokeStyle = `rgb(${(l * 0.85).toFixed(0)},${l.toFixed(0)},${(l * 0.8).toFixed(0)})`;
    ctx.lineWidth = 1 + rng.next() * 2;
    ctx.beginPath();
    for (const dx of [-W, 0, W]) { ctx.moveTo(x + dx, 0); ctx.lineTo(x + dx + (rng.next() - 0.5) * 10, len); }
    ctx.stroke();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = THREE.RepeatWrapping;
  t.anisotropy = aniso;
  return t;
}

/**
 * Tree materials. Leaves: alpha-tested cards, front side only (every card faces out of the crown),
 * but both sides cast shadows. Needles: double-sided tiers.
 */
export function treeMaterials(aniso: number): { leaf: THREE.MeshStandardMaterial; needle: THREE.MeshStandardMaterial } {
  return {
    leaf: new THREE.MeshStandardMaterial({ map: leafAtlas(aniso), alphaTest: 0.4, vertexColors: true, roughness: 0.85, shadowSide: THREE.DoubleSide }),
    needle: new THREE.MeshStandardMaterial({ map: needleTexture(aniso), alphaTest: 0.4, vertexColors: true, roughness: 0.9, side: THREE.DoubleSide }),
  };
}

/**
 * Broadleaf crown: 5-7 clumps of leaf cards around a small opaque core. Each card faces roughly out
 * of the crown and carries the crown's outward normal, so the sun shades the crown as one rounded
 * mass while the edges stay leafy and broken. Vertex colours add occlusion inside and underneath.
 * About 2 m across, origin at the crown base (as before, scaled per instance). ~400 triangles,
 * about what the old solid crown had.
 */
export function broadleafCrown(seed: number): THREE.BufferGeometry {
  const rng = new Rng(seed);
  const pos: number[] = [], nor: number[] = [], uv: number[] = [], col: number[] = [], idx: number[] = [];
  const centre = new THREE.Vector3(0, 1.15, 0);
  const shadeAt = (p: THREE.Vector3) => {
    const h = Math.min(1, Math.max(0, p.y / 2.3)), out = Math.min(1, Math.hypot(p.x, p.z) / 1.4);
    return (0.42 + 0.58 * h) * (0.72 + 0.28 * out);
  };
  const addVert = (p: THREE.Vector3, n: THREE.Vector3, u: number, v: number, b: number) => {
    pos.push(p.x, p.y, p.z); nor.push(n.x, n.y, n.z); uv.push(u, v);
    col.push(b * 0.97, b, b * 0.96);
  };
  // Core: a dark, lumpy blob that fills the middle (samples the solid atlas corner).
  const core = new THREE.IcosahedronGeometry(0.62, 1).toNonIndexed();
  const cp = core.getAttribute('position');
  const v3 = new THREE.Vector3(), n3 = new THREE.Vector3();
  for (let i = 0; i < cp.count; i++) {
    v3.fromBufferAttribute(cp, i);
    const lump = 0.85 + 0.3 * noise3(v3.x * 2 + seed, v3.y * 2, v3.z * 2);
    v3.multiplyScalar(lump).add(centre);
    n3.copy(v3).sub(centre).normalize();
    idx.push(pos.length / 3);
    addVert(v3, n3, 0.01, 0.99, shadeAt(v3) * 0.7);
  }
  // Clumps of cards.
  const clumps: [THREE.Vector3, number][] = [[centre.clone(), 0.95]];
  const nClumps = 5 + Math.floor(rng.next() * 3);
  for (let k = 1; k < nClumps; k++) {
    const a = rng.next() * Math.PI * 2, d = 0.45 + rng.next() * 0.4;
    clumps.push([new THREE.Vector3(Math.cos(a) * d, 0.85 + rng.next() * 0.85, Math.sin(a) * d), 0.5 + rng.next() * 0.3]);
  }
  const up = new THREE.Vector3(0, 1, 0), dir = new THREE.Vector3(), t1 = new THREE.Vector3(), t2 = new THREE.Vector3(), q = new THREE.Quaternion();
  for (const [cc, cr] of clumps) {
    const cards = Math.round(22 * (cr / 0.95) + 6);
    for (let k = 0; k < cards; k++) {
      // Point on the clump's outer shell, not underneath.
      dir.set(rng.next() * 2 - 1, rng.next() * 1.8 - 0.8, rng.next() * 2 - 1).normalize();
      const p = cc.clone().addScaledVector(dir, cr * (0.55 + rng.next() * 0.45));
      // Card faces out of the crown, tilted at random by up to ~40 degrees, spun about its normal.
      const out = p.clone().sub(centre).normalize().lerp(dir, 0.5).normalize();
      t1.set(rng.next() - 0.5, rng.next() - 0.5, rng.next() - 0.5).multiplyScalar(0.9);
      const face = out.clone().add(t1).normalize();
      t1.copy(Math.abs(face.y) > 0.9 ? new THREE.Vector3(1, 0, 0) : up).cross(face).normalize();
      t2.copy(face).cross(t1).normalize();
      q.setFromAxisAngle(face, rng.next() * Math.PI * 2);
      t1.applyQuaternion(q); t2.applyQuaternion(q);
      const size = (0.75 + rng.next() * 0.4) * (0.7 + cr * 0.4);
      const cell = Math.floor(rng.next() * 4), u0 = (cell % 2) * 0.5, v0 = 0.5 - Math.floor(cell / 2) * 0.5;
      // Lighting normal: the crown's outward direction with a little sky bias (soft, rounded shading).
      const n = p.clone().sub(centre).normalize().addScaledVector(up, 0.25).normalize();
      const b = shadeAt(p) * (0.85 + rng.next() * 0.3);
      const base = pos.length / 3;
      for (const [su, sv] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
        const vtx = p.clone().addScaledVector(t1, su * size / 2).addScaledVector(t2, sv * size / 2);
        addVert(vtx, n, u0 + (su + 1) * 0.25, v0 + (sv + 1) * 0.25, b);
      }
      // Wind the quad to face `face`.
      idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  g.computeBoundingSphere();
  return g;
}

/**
 * Conifer: six drooping tiers narrowing upwards, each an open cone with a ragged needle texture (the
 * hem is broken by alpha, not geometry). Origin at the base, height 1, radius 1 (scaled per instance).
 */
export function coniferCrown(seed: number): THREE.BufferGeometry {
  const rng = new Rng(seed);
  const parts: THREE.BufferGeometry[] = [];
  const tiers = 6;
  for (let t = 0; t < tiers; t++) {
    const f = t / tiers;
    const r = (1 - f * 0.78) * (0.92 + rng.next() * 0.12), h = 0.3 - f * 0.08, y0 = f * 0.82;
    const g = new THREE.ConeGeometry(r, h, 12, 1, true);
    const pos = g.getAttribute('position'), uv = g.getAttribute('uv');
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
      // Branch tips droop: the hem is pulled down a little, unevenly around the tier.
      const droop = y < 0 ? 0.04 + 0.04 * Math.sin(Math.atan2(z, x) * 3 + t * 1.7) : 0;
      pos.setXYZ(i, x, y0 + h / 2 + y - droop, z);
      uv.setX(i, uv.getX(i) * 3); // texture repeats three times around
    }
    parts.push(g.toNonIndexed());
  }
  const merged = mergeGeometries(parts, false)!;
  merged.computeBoundingBox();
  const top = merged.boundingBox!.max.y;
  merged.scale(1, 1 / top, 1); // unit height
  merged.computeVertexNormals();
  shade(merged, 0, 1, 1, seed);
  return merged;
}

/** Canvas strip of treetop silhouettes (alpha), tileable along u. */
function skylineTexture(seed: number, aniso: number): THREE.CanvasTexture {
  const W = 2048, H = 128, c = document.createElement('canvas');
  c.width = W; c.height = H;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('2D canvas unavailable');
  const rng = new Rng(seed);
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, H * 0.72, W, H);
  for (let x0 = 0; x0 < W; x0 += 6 + rng.next() * 14) {
    const h = H * (0.25 + rng.next() * 0.45), spike = rng.next() < 0.3, w = 10 + rng.next() * 14, r = 12 + rng.next() * 22;
    for (const x of [x0 - W, x0, x0 + W]) { // drawn wrapped so the strip tiles without a seam
      if (spike) {
        ctx.beginPath(); ctx.moveTo(x - w, H); ctx.lineTo(x, H - h - 12); ctx.lineTo(x + w, H); ctx.fill();
      } else {
        ctx.beginPath(); ctx.ellipse(x, H - h + r * 0.6, r, r * 0.8, 0, 0, Math.PI * 2); ctx.fill();
        ctx.fillRect(x - r, H - h + r * 0.6, 2 * r, h);
      }
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = THREE.RepeatWrapping;
  t.anisotropy = aniso;
  return t;
}

/**
 * Distant woodland around the park: two rings of treetop silhouettes (open cylinders seen from
 * inside), far enough that the fog turns them into a hazy skyline instead of the ground's edge.
 */
export function forestSkyline(cx: number, cz: number, radius: number, aniso: number, groundHeight?: (x: number, z: number) => number): THREE.Group {
  const g = new THREE.Group();
  g.name = 'forest-skyline';
  const rings = [
    { r: radius + 380, h: 48, color: 0x3a5236, seed: 8, rep: 22 },
  ];
  for (const ring of rings) {
    const tex = skylineTexture(ring.seed, aniso);
    tex.repeat.set(ring.rep, 1);
    const geo = new THREE.CylinderGeometry(ring.r, ring.r, ring.h, groundHeight ? 360 : 160, 1, true).translate(0, ring.h / 2 - 1, 0);
    if (groundHeight) {
      // Ride the terrain: lift each vertex by the ground height beneath it (the ring is centred on cx, cz).
      const p = geo.getAttribute('position');
      for (let i = 0; i < p.count; i++) p.setY(i, p.getY(i) + groundHeight(cx + p.getX(i), cz + p.getZ(i)));
      p.needsUpdate = true;
    }
    const mat = new THREE.MeshBasicMaterial({ color: ring.color, alphaMap: tex, alphaTest: 0.5, side: THREE.BackSide, fog: true });
    const m = new THREE.Mesh(geo, mat);
    m.position.set(cx, 0, cz);
    m.renderOrder = -1;
    g.add(m);
  }
  return g;
}

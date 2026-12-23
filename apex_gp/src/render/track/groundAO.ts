import * as THREE from 'three';
import type { TrackModel } from '../../sim/track/trackModel';
import { SweepBuilder } from './sweep';

/**
 * Baked ambient occlusion on the ground: where a wall, stand or building meets the ground, and
 * under trees, less sky light reaches the ground, so it is darker. Without it everything looks
 * pasted onto the grass (2026-12-05 comparison with reference screenshots).
 *
 * Done as soft black decals instead of a screen-space pass, so the cost is two draw calls and no
 * per-pixel work beyond the decal itself:
 *  - one swept mesh of strips along the foot of every vertical structure (alpha rises towards it);
 *  - one instanced mesh of round blobs under the tree crowns.
 * Unlit (MeshBasicMaterial): not touched by the shadow cascades, does not cast or receive.
 */

/** Darkest the ground gets right at the foot of a wall (alpha of the black decal). */
const WALL_AO = 0.55;
/** Darkest the ground gets under the middle of a tree crown. */
const TREE_AO = 0.6;

function gradientTexture(radial: boolean): THREE.CanvasTexture {
  const n = 64;
  const c = document.createElement('canvas');
  c.width = radial ? n : 4; c.height = n;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('2D canvas unavailable');
  const img = ctx.createImageData(c.width, n);
  for (let y = 0; y < n; y++) for (let x = 0; x < c.width; x++) {
    // Linear strip: v (canvas row 0 = v 1, at the structure) → alpha. Radial: distance from centre.
    const t = radial ? Math.min(1, Math.hypot((x + 0.5) / n * 2 - 1, (y + 0.5) / n * 2 - 1)) : y / (n - 1);
    const a = (1 - t) ** 1.6;
    const i = (y * c.width + x) * 4;
    img.data[i] = img.data[i + 1] = img.data[i + 2] = 0;
    img.data[i + 3] = a * 255;
  }
  ctx.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.NoColorSpace;
  return t;
}

function decalMaterial(map: THREE.Texture, opacity: number): THREE.MeshBasicMaterial {
  return new THREE.MeshBasicMaterial({
    color: 0x000000, map, transparent: true, opacity, depthWrite: false,
    polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1,
  });
}

/** One run of a structure's foot: ground strip from `latFar` (no darkening) to `latAt` (the structure). */
export interface AoRun { s0: number; s1: number; side: 1 | -1; latAt: number; latFar: number; clip?: boolean }

/** Strips along the foot of walls, stands and buildings (one mesh). y sits above grass and gravel. */
export function buildGroundAO(track: TrackModel, runs: AoRun[]): THREE.Mesh {
  const b = new SweepBuilder(track);
  for (const r of runs) {
    // The sweep winds a flat strip upward only when the profile runs outward (lat increasing).
    const far = { lat: r.latFar, y: 0.03, v: 0 }, at = { lat: r.latAt, y: 0.03, v: 1 };
    b.add(r.s0, r.s1, r.side, r.latFar < r.latAt ? [far, at] : [at, far], 1000, 3, r.clip ?? false);
  }
  const mesh = new THREE.Mesh(b.build(), decalMaterial(gradientTexture(false), WALL_AO));
  mesh.renderOrder = 1;
  mesh.name = 'groundAO';
  return mesh;
}

/** Round soft blobs under tree crowns: x, z, radius (m). One instanced draw. */
export function buildTreeAO(trees: [number, number, number][]): THREE.InstancedMesh {
  const geo = new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2);
  const mesh = new THREE.InstancedMesh(geo, decalMaterial(gradientTexture(true), TREE_AO), Math.max(1, trees.length));
  const m4 = new THREE.Matrix4();
  trees.forEach(([x, z, r], i) => mesh.setMatrixAt(i, m4.makeScale(r, 1, r).setPosition(x, 0.035, z)));
  mesh.count = trees.length;
  mesh.renderOrder = 1;
  mesh.name = 'treeAO';
  return mesh;
}

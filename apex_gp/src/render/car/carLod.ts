import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { weldVertices as mergeVertices } from './weld';
import { MeshoptSimplifier } from 'meshoptimizer';

/**
 * Levels of detail for opponent cars (ASSET_POLICY.md rule 4: LOD1/LOD2 for opponents).
 *
 * Built once, at load, from the player's full AGP-26 model by mesh simplification (meshoptimizer,
 * MIT). Every opponent shares these geometries; only its livery materials differ.
 *  LOD1: ~15 % of the triangles, for cars a few tens of metres away.
 *  LOD2: ~3 %, for distant cars; wheel parts merged to one mesh per material, no shadow casting.
 * The simplifier keeps UVs and normals (hard edges stay split), so the livery maps still fit.
 */
export interface LodLevel {
  /** Body in the same frame as the full body group (child of bodyPivot). */
  body: THREE.Group;
  /** Per wheel: geometry that spins (child of the spin group) and that only steers (child of the steer group). */
  wheels: { spin: THREE.Group; fixed: THREE.Group }[];
  triangles: number;
}

/**
 * Layer seen only by the sun's shadow cameras (scene.ts enables it on them; the view camera keeps
 * layer 0 only). An opponent casts its shadow from one merged mesh on this layer instead of from
 * its dozens of visible parts, which would each be drawn again in every shadow cascade.
 */
export const SHADOW_ONLY_LAYER = 1;

/** Shared material of the shadow proxies: never drawn in the view, both faces cast. */
const proxyMaterial = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false });
proxyMaterial.shadowSide = THREE.DoubleSide;

/**
 * One position-only geometry from a set of meshes, in the frame of `frame` (e.g. a car root at
 * rest). Used for the opponents' shadow proxy (built from LOD1).
 */
export function mergeForShadow(meshes: readonly THREE.Mesh[], frame: THREE.Object3D): THREE.BufferGeometry {
  frame.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(frame.matrixWorld).invert();
  const parts = meshes.map((m) => {
    const src = m.geometry;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', src.getAttribute('position').clone());
    if (src.index) g.setIndex(src.index.clone());
    g.applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, m.matrixWorld));
    return g.index ? g : mergeVertices(g, 1e-6);
  });
  const merged = mergeGeometries(parts, false);
  if (!merged) throw new Error('shadow proxy: nothing to merge');
  merged.computeBoundingSphere();
  return merged;
}

/**
 * Merge meshes into one mesh per material, in the frame of `frame` (position, normal and uv kept).
 * Used to fold the far level's wheels into its body: at that distance nobody sees them turn.
 */
export function mergeByMaterialIn(meshes: readonly THREE.Mesh[], frame: THREE.Object3D, castShadow: boolean): THREE.Group {
  frame.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(frame.matrixWorld).invert();
  const buckets = new Map<THREE.Material, THREE.BufferGeometry[]>();
  for (const m of meshes) {
    const src = m.geometry;
    const g = new THREE.BufferGeometry();
    for (const name of ['position', 'normal', 'uv']) {
      const at = src.getAttribute(name);
      if (at) g.setAttribute(name, at.clone());
    }
    if (!g.getAttribute('uv')) g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(g.getAttribute('position').count * 2), 2));
    if (!g.getAttribute('normal')) g.computeVertexNormals();
    g.setIndex(src.index ? src.index.clone() : null);
    g.applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, m.matrixWorld));
    const mat = m.material as THREE.Material;
    const list = buckets.get(mat) ?? [];
    list.push(g.index ? g : mergeVertices(g, 1e-6));
    buckets.set(mat, list);
  }
  const out = new THREE.Group();
  for (const [mat, list] of buckets) {
    const merged = mergeGeometries(list, false);
    if (!merged) continue;
    const mesh = new THREE.Mesh(merged, mat);
    mesh.castShadow = castShadow;
    mesh.receiveShadow = true;
    out.add(mesh);
  }
  return out;
}

const proxyFront = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false });
const proxyDouble = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false, side: THREE.DoubleSide });

/**
 * Replace the shadow casting of `meshes` with shadow-only merged meshes added to `parent`: one for
 * single-sided and one for double-sided materials, so the shadow is the same as before (the
 * shadow pass draws back faces of single-sided parts and both faces of double-sided ones).
 * The originals stop casting and remember it in userData.castShadowOrig (clones restore it).
 */
export function mergeShadowCasters(meshes: readonly THREE.Mesh[], parent: THREE.Object3D): number {
  const front: THREE.Mesh[] = [], double: THREE.Mesh[] = [];
  for (const m of meshes) {
    if (!m.castShadow) continue;
    const mat = m.material as THREE.Material;
    (mat.side === THREE.FrontSide && mat.shadowSide === null ? front : double).push(m);
  }
  let added = 0;
  for (const [list, mat] of [[front, proxyFront], [double, proxyDouble]] as const) {
    if (!list.length) continue;
    const mesh = new THREE.Mesh(mergeForShadow(list, parent), mat);
    mesh.name = 'shadow_merged';
    mesh.layers.set(SHADOW_ONLY_LAYER);
    mesh.castShadow = true;
    parent.add(mesh);
    for (const m of list) { m.castShadow = false; m.userData.castShadowOrig = true; }
    added++;
  }
  return added;
}

/** A shadow-only mesh for one car (shared geometry and material). */
export function shadowProxy(geometry: THREE.BufferGeometry): THREE.Mesh {
  const m = new THREE.Mesh(geometry, proxyMaterial);
  m.name = 'shadow_proxy';
  m.layers.set(SHADOW_ONLY_LAYER);
  m.castShadow = true;
  m.receiveShadow = false;
  return m;
}

export interface LodSpec { ratio: number; error: number; castShadow: boolean }
export const LOD_SPECS: readonly LodSpec[] = [
  { ratio: 0.15, error: 0.004, castShadow: true },
  { ratio: 0.03, error: 0.03, castShadow: false },
];

const triCount = (g: THREE.BufferGeometry) => (g.index ? g.index.count : g.getAttribute('position').count) / 3;

/** Simplify an indexed-or-not geometry to `ratio` of its triangles (relative error bound `error`). */
function simplify(src: THREE.BufferGeometry, ratio: number, error: number): THREE.BufferGeometry {
  const g = mergeVertices(src.index ? src.clone() : src, 1e-5);
  const index = g.index;
  if (!index) return g;
  const pos = g.getAttribute('position').array as Float32Array;
  const idx = new Uint32Array(index.array);
  const target = Math.max(3, Math.floor((idx.length * ratio) / 3) * 3);
  const [out] = MeshoptSimplifier.simplify(idx, pos, 3, target, error);
  g.setIndex(new THREE.BufferAttribute(out, 1));
  return g;
}

/** Merge all meshes under `group` (in group-local coordinates) into one mesh per material. */
function mergeLocal(group: THREE.Object3D): Map<THREE.Material, THREE.BufferGeometry> {
  group.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(group.matrixWorld).invert();
  const buckets = new Map<THREE.Material, THREE.BufferGeometry[]>();
  group.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh || !m.visible) return;
    const g = (m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone());
    g.applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, m.matrixWorld));
    for (const name of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(name)) g.deleteAttribute(name);
    if (!g.getAttribute('normal')) g.computeVertexNormals();
    if (!g.getAttribute('uv')) g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(g.getAttribute('position').count * 2), 2));
    g.clearGroups();
    const mat = m.material as THREE.Material;
    const list = buckets.get(mat) ?? [];
    list.push(g);
    buckets.set(mat, list);
  });
  const out = new Map<THREE.Material, THREE.BufferGeometry>();
  for (const [mat, list] of buckets) {
    const merged = mergeGeometries(list, false);
    if (merged) out.set(mat, merged);
  }
  return out;
}

function levelGroup(parts: Map<THREE.Material, THREE.BufferGeometry>, spec: LodSpec, name: string, minTris: number): { group: THREE.Group; tris: number } {
  const group = new THREE.Group();
  group.name = name;
  let tris = 0;
  for (const [mat, geo] of parts) {
    const g = simplify(geo, spec.ratio, spec.error);
    const t = triCount(g);
    if (t < minTris) continue; // tiny leftovers of small parts are invisible at this distance
    const mesh = new THREE.Mesh(g, mat);
    mesh.castShadow = spec.castShadow;
    mesh.receiveShadow = true;
    group.add(mesh);
    tris += t;
  }
  return { group, tris };
}

/**
 * Build LOD1/LOD2 from the full model's body group (already merged by material, positioned in
 * bodyPivot space) and its wheel spin/fixed groups.
 */
export async function buildCarLods(body: THREE.Group, wheels: readonly { spin: THREE.Group; fixed: THREE.Group }[]): Promise<LodLevel[]> {
  await MeshoptSimplifier.ready;
  // Body meshes are already merged per material; gather them in the body group's own frame.
  const bodyParts = new Map<THREE.Material, THREE.BufferGeometry>();
  body.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(body.matrixWorld).invert();
  for (const c of body.children) {
    const m = c as THREE.Mesh;
    if (!m.isMesh) continue;
    const g = m.geometry.clone();
    g.applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, m.matrixWorld));
    bodyParts.set(m.material as THREE.Material, g);
  }
  const wheelParts = wheels.map((w) => ({ spin: mergeLocal(w.spin), fixed: mergeLocal(w.fixed) }));
  return LOD_SPECS.map((spec, li) => {
    const minTris = li === 0 ? 4 : 12;
    const b = levelGroup(bodyParts, spec, `body_lod${li + 1}`, minTris);
    b.group.position.copy(body.position);
    let tris = b.tris;
    const ws = wheelParts.map((w, wi) => {
      const sp = levelGroup(w.spin, spec, `wheel${wi}_spin_lod${li + 1}`, minTris);
      const fx = levelGroup(w.fixed, spec, `wheel${wi}_fixed_lod${li + 1}`, minTris);
      tris += sp.tris + fx.tris;
      return { spin: sp.group, fixed: fx.group };
    });
    return { body: b.group, wheels: ws, triangles: tris };
  });
}

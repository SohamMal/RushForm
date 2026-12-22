import * as THREE from 'three';
import { mergeByMaterialIn } from '../render/car/carLod';

/**
 * Less work per frame for a phone, from the same scene. A phone's processor is several times slower than a
 * computer's and most of a frame goes into submitting objects, so: only what is in view, and nothing
 * recalculated that cannot move. Called once, on touch devices only, after the circuit is built.
 */

/** Opponents (m from the camera): beyond this, one simple body without turning wheels. Never the full model. */
export const PHONE_CAR_DETAIL = 16;

const SECTORS = 14;

/**
 * Regroup meshes of the same thing, repeated all round the circuit, into slices by direction from its middle: few
 * meshes, and the slices behind the camera are not drawn. `keep` < 1 also leaves some out and widens the rest to fill the gaps.
 */
export function splitInstances(meshes: readonly THREE.InstancedMesh[], keep = 1): THREE.InstancedMesh[] {
  const first = meshes[0], m = new THREE.Matrix4(), col = new THREE.Color();
  const all = meshes.flatMap((mesh) => {
    mesh.updateMatrix();
    return Array.from({ length: mesh.count }, (_, i) => {
      mesh.getMatrixAt(i, m);
      if (mesh.instanceColor) mesh.getColorAt(i, col);
      return { m: mesh.matrix.clone().multiply(m), col: mesh.instanceColor ? col.clone() : null };
    });
  });
  let cx = 0, cz = 0;
  for (const a of all) { cx += a.m.elements[12] / all.length; cz += a.m.elements[14] / all.length; }
  const slices: (typeof all)[] = Array.from({ length: SECTORS }, () => []);
  const widen = new THREE.Matrix4().makeScale(1 / Math.sqrt(keep), 1, 1 / Math.sqrt(keep));
  all.forEach((it, i) => {
    if (Math.floor((i + 1) * keep) === Math.floor(i * keep)) return;
    const a = Math.atan2(it.m.elements[14] - cz, it.m.elements[12] - cx) / (2 * Math.PI) + 0.5;
    slices[Math.min(SECTORS - 1, Math.floor(a * SECTORS))].push(it);
  });
  return slices.filter((s) => s.length).map((items) => {
    const out = new THREE.InstancedMesh(first.geometry, first.material, items.length);
    items.forEach((it, i) => {
      out.setMatrixAt(i, keep < 1 ? it.m.multiply(widen) : it.m);
      if (it.col) out.setColorAt(i, it.col);
    });
    out.name = first.name;
    out.renderOrder = first.renderOrder;
    out.castShadow = first.castShadow; out.receiveShadow = first.receiveShadow;
    out.computeBoundingSphere();
    return out;
  });
}

const plain = (o: THREE.Object3D): o is THREE.Mesh => {
  const m = o as THREE.Mesh;
  return m.isMesh && !(o as THREE.InstancedMesh).isInstancedMesh && !m.children.length && !Array.isArray(m.material) && !m.material.transparent
    && !Object.hasOwn(m, 'onBeforeRender') && m.renderOrder === 0
    && Object.keys(m.geometry.attributes).every((k) => k === 'position' || k === 'normal' || k === 'uv');
};

/** Join the plain parts under `group` into one mesh per material. Only for parts that never move apart or hide. */
export function joinParts(group: THREE.Object3D): void {
  const parts: THREE.Mesh[] = [];
  group.traverseVisible((o) => { if (plain(o) && o.layers.mask === 1) parts.push(o); });
  if (parts.length < 3) return;
  const joined = mergeByMaterialIn(parts, group, false);
  for (const p of parts) p.removeFromParent();
  group.add(joined);
}

export function lightenScenery(track: THREE.Group): void {
  const groups = new Map<string, THREE.InstancedMesh[]>();
  track.traverse((o) => {
    const m = o as THREE.InstancedMesh;
    if (!m.isInstancedMesh || m.children.length || Array.isArray(m.material) || Object.hasOwn(m, 'onBeforeRender')) return;
    if (Object.values(m.geometry.attributes).some((a) => (a as THREE.InstancedBufferAttribute).isInstancedBufferAttribute)) return;
    const key = `${m.parent!.uuid}|${m.geometry.uuid}|${m.material.uuid}|${!!m.instanceColor}`;
    const list = groups.get(key);
    if (list) list.push(m); else groups.set(key, [m]);
  });
  for (const list of groups.values()) {
    const g = list[0].geometry, tris = ((g.index ?? g.getAttribute('position')).count / 3) * list.reduce((n, m) => n + m.count, 0);
    // Many small tiles, or one that is always drawn whole.
    if (list.length <= SECTORS && tris < 25_000) continue;
    const parent = list[0].parent!;
    parent.add(...splitInstances(list, parent.name === 'hill-forest' ? 0.5 : 1));
    for (const m of list) { parent.remove(m); m.dispose(); }
  }
  const venue = track.getObjectByName('venue');
  for (const o of venue?.children ?? []) if (!(o as THREE.Mesh).isMesh && o.name !== 'woodland') joinParts(o);
  // Scenery stands still: place it once. The terrain follows the camera, so it stays live.
  track.updateMatrixWorld(true);
  for (const o of track.children) if (o.name !== 'terrain') o.updateMatrixWorld = () => {};
}

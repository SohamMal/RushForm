import * as THREE from 'three';
import { Rng } from '../../sim/math/rng';
import { worldNoise } from '../proceduralNoise';
import { broadleafCrown, coniferCrown, treeMaterials } from './trees';
import type { Terrain } from './terrain';

/**
 * Real instanced trees on the terrain's hills (conifers up the slopes, a few broadleaves low down),
 * in forest patches: noise decides where woodland grows, slope and altitude set its limits (no trees
 * on steep rock or above the treeline). Trees are larger than the parkland ones because they are seen
 * from far away; no trunks, shadows or AO for the same reason. Ground height comes from `terrain.heightAt`.
 */
export function buildHillForest(terrain: Terrain, count: number, aniso = 8): THREE.Group {
  const { cx, cz, flatRadius } = terrain.o;
  const rng = new Rng(9001), { leaf, needle } = treeMaterials(aniso);
  const conifers = [5, 17].map((s) => new THREE.InstancedMesh(coniferCrown(s), needle, count));
  const broads = [11].map((s) => new THREE.InstancedMesh(broadleafCrown(s), leaf, count));
  const used = new Map<THREE.InstancedMesh, number>();
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3(), pos = new THREE.Vector3();
  const up = new THREE.Vector3(0, 1, 0), col = new THREE.Color();
  const rMin = flatRadius - 40, rMax = flatRadius + 900;
  let placed = 0;
  for (let tries = 0; tries < count * 25 && placed < count; tries++) {
    const a = rng.next() * Math.PI * 2, r = rMin + Math.sqrt(rng.next()) * (rMax - rMin);
    const x = cx + r * Math.cos(a), z = cz + r * Math.sin(a);
    const y = terrain.heightAt(x, z);
    if (y > 95) continue; // treeline
    const slope = Math.hypot(terrain.heightAt(x + 6, z) - terrain.heightAt(x - 6, z), terrain.heightAt(x, z + 6) - terrain.heightAt(x, z - 6)) / 12;
    if (slope > 0.45) continue;
    const forest = worldNoise(x, z, 350, 77, 3); // woodland patches a few hundred metres across
    if (forest < 0.38 + rng.next() * 0.16) continue;
    const k = 0.8 + rng.next() * 0.6, broad = y < 30 && rng.next() < 0.35;
    q.setFromAxisAngle(up, rng.next() * 6.28);
    let mesh: THREE.InstancedMesh;
    if (broad) {
      const r2 = 4.2 * k;
      sc.set(r2, r2 * 1.1, r2); pos.set(x, y + 1.5 * k, z);
      mesh = broads[0];
      col.setHSL(0.22 + rng.next() * 0.08, 0.36 + rng.next() * 0.16, 0.38 + rng.next() * 0.1);
    } else {
      sc.set(3.6 * k, 15 * k * (0.85 + rng.next() * 0.4), 3.6 * k); pos.set(x, y - 0.5, z);
      mesh = conifers[Math.floor(rng.next() * conifers.length)];
      col.setHSL(0.37 + rng.next() * 0.05, 0.4, 0.26 + rng.next() * 0.08);
    }
    m4.compose(pos, q, sc);
    const i = used.get(mesh) ?? 0;
    mesh.setMatrixAt(i, m4); mesh.setColorAt(i, col);
    used.set(mesh, i + 1); placed++;
  }
  const g = new THREE.Group();
  g.name = 'hill-forest';
  for (const mesh of [...conifers, ...broads]) {
    mesh.count = used.get(mesh) ?? 0;
    mesh.frustumCulled = false; // the instances ring the whole circuit; the bounding sphere is not recomputed
    g.add(mesh);
  }
  g.userData.count = placed;
  return g;
}

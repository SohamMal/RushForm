import type { AlpineTerrain } from './alpineTerrain';
import * as T from 'three';
import { createProjection, type TrackModel } from '../../sim/track/trackModel';

/** All roadside props are seeded so the same bend stays recognizable on each lap. */
export function alpineForest(track: TrackModel, road: T.BufferGeometry, terrain: AlpineTerrain): T.Group {
  const group = new T.Group();
  let seed = 1253;
  const rand = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
  const material = (color: number) => new T.MeshStandardMaterial({ color, roughness: 0.91, flatShading: true });
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#bdced9';
  ctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 9500; i++) {
    ctx.fillStyle = rand() < 0.45 ? '#eef4f82a' : '#5e768c22';
    ctx.fillRect(rand() * 256, rand() * 256, 1 + rand() * 14, 1);
  }
  for (const y of [85, 124, 161, 200]) {
    ctx.fillStyle = '#637f922f';
    ctx.fillRect(0, y, 256, 4);
  }
  const texture = new T.CanvasTexture(canvas);
  texture.colorSpace = T.SRGBColorSpace;
  texture.wrapS = T.RepeatWrapping;
  const snowRoad = new T.Mesh(road, new T.MeshStandardMaterial({ map: texture, roughness: 0.68 }));
  snowRoad.receiveShadow = true;
  group.add(snowRoad);
  group.add(terrain.mesh());
  const transform = new T.Object3D();
  function batch(geo: T.BufferGeometry, color: number, instances: T.Matrix4[]) {
    const mesh = new T.InstancedMesh(geo, material(color), instances.length);
    instances.forEach((m, i) => mesh.setMatrixAt(i, m));
    group.add(mesh);
  }
  function place(x: number, y: number, z: number, w: number, h: number, depth: number, yaw = 0) {
    transform.position.set(x, y, z);
    transform.scale.set(w, h, depth);
    transform.rotation.set(0, yaw, 0);
    transform.updateMatrix();
    return transform.matrix.clone();
  }
  const fir: T.Matrix4[] = [], snow: T.Matrix4[] = [], banks: T.Matrix4[] = [];
  const projection = createProjection();
  for (let s = 0; s < track.length; s += 3) {
    for (const sign of [-1, 1]) {
      const p = track.poseAt(s, sign * (17 + rand() ** 1.5 * 110));
      if (Math.abs(track.project(p.x, p.y, projection).lateral) < 16) continue;
      const height = 7 + rand() * 15, yaw = rand() * Math.PI;
      for (let tier = 0; tier < 3; tier++) {
        const radius = height * (0.19 - tier * 0.04);
        const y = terrain.height(p.x, -p.y) + height * (0.32 + tier * 0.23);
        fir.push(place(p.x, y, -p.y, radius, height * 0.48, radius, yaw));
        snow.push(place(p.x, y + height * 0.065, -p.y, radius * 0.85, height * 0.41, radius * 0.85, yaw));
      }
    }
  }
  const cone = new T.ConeGeometry(1, 1, 8);
  batch(cone, 0x244840, fir);
  batch(cone, 0xd9e7e9, snow);
  for (let s = 0; s < track.length; s += 4) for (const side of [-1, 1]) {
    const p = track.poseAt(s, side * (track.def.barrierOffset + 1));
    banks.push(place(p.x, -0.6, -p.y, 4, 1.6 + rand(), 3, p.heading));
  }
  batch(new T.IcosahedronGeometry(1, 0), 0xd2dfe3, banks);
  const ice: T.Matrix4[] = [];
  const cliff: T.Matrix4[] = [];
  for (let s = 55; s < 125; s += 3) {
    const p = track.poseAt(s, -26), lip = track.poseAt(s, -18);
    const height = 17 + 4 * Math.sin(s / 13) + rand() * 3;
    cliff.push(place(p.x, 3, -p.y, 12, height, 10, p.heading));
    if (s > 70 && s < 109) ice.push(place(lip.x, height / 2, -lip.y, 2.4, height, 2.1, p.heading));
  }
  batch(new T.DodecahedronGeometry(1), 0x788793, cliff);
  batch(new T.CylinderGeometry(1.1, 0.65, 1, 7), 0xa1d6e5, ice);
  return group;
}

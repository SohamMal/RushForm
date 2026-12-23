import * as THREE from 'three';
import type { VehicleParams } from '../sim/vehicle/params';

/**
 * Soft contact shadows under the cars: the dark ground right under the floor and around each tyre,
 * where almost no sky light reaches. The sun shadow alone leaves a car looking like it floats,
 * because a sun shadow is offset from the car and has hard edges (2026-12-05 comparison with
 * reference screenshots).
 *
 * One instanced, unlit, transparent quad per car, all in a single draw call. It lies flat on the
 * ground and follows each car root's position and yaw (CarView.root carries only x/z/yaw; body
 * roll and pitch live on a child), so it never tilts into the track.
 */

/** Opacity of the black decal at its darkest (under the floor and at the tyres). */
const STRENGTH = 0.75;

function shadowTexture(front: number, rear: number, halfTrackF: number, halfTrackR: number, x0: number, x1: number, halfW: number): THREE.CanvasTexture {
  const W = 256, H = 96;
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('2D canvas unavailable');
  const img = ctx.createImageData(W, H);
  const smooth = (e0: number, e1: number, x: number) => { const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0))); return t * t * (3 - 2 * t); };
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    const x = x0 + ((i + 0.5) / W) * (x1 - x0), z = (((j + 0.5) / H) * 2 - 1) * halfW;
    // Floor: a long rounded box from just behind the rear axle to the nose, narrower at the nose.
    const tx = x > front ? 0.35 + 0.65 * (1 - (x - front) / (x1 - front)) : 1;
    const fw = 0.62 * tx, dx = Math.max(rear - 0.25 - x, x - (x1 - 0.35), 0), dz = Math.max(Math.abs(z) - fw, 0);
    const floor = 1 - smooth(0, 0.55, Math.hypot(dx, dz));
    // Tyres: a soft oval around each contact patch.
    let tyre = 0;
    for (const [wx, wz] of [[front, halfTrackF], [front, -halfTrackF], [rear, halfTrackR], [rear, -halfTrackR]]) {
      const d = Math.hypot((x - wx) / 0.55, (z - wz) / 0.3);
      tyre = Math.max(tyre, 1 - smooth(0.3, 1.4, d));
    }
    const a = Math.max(floor * 0.8, tyre);
    const k = (j * W + i) * 4;
    img.data[k] = img.data[k + 1] = img.data[k + 2] = 0;
    img.data[k + 3] = a * 255;
  }
  ctx.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.NoColorSpace;
  return t;
}

export class ContactShadows {
  readonly mesh: THREE.InstancedMesh;
  private readonly local = new THREE.Matrix4();
  private readonly m4 = new THREE.Matrix4();

  constructor(p: VehicleParams, maxCars: number) {
    // Car-local frame of CarView.root: origin at the centre of mass, x forward, z to the right.
    const a = p.wheelbase * (1 - p.weightFront), b = p.wheelbase * p.weightFront;
    const front = a, rear = -b, x0 = rear - 0.9, x1 = front + 1.7, halfW = 1.3;
    const geo = new THREE.PlaneGeometry(x1 - x0, 2 * halfW).rotateX(-Math.PI / 2);
    const tex = shadowTexture(front, rear, p.trackFront / 2, p.trackRear / 2, x0, x1, halfW);
    const mat = new THREE.MeshBasicMaterial({
      color: 0x000000, map: tex, transparent: true, opacity: STRENGTH, depthWrite: false,
      polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
    });
    this.mesh = new THREE.InstancedMesh(geo, mat, maxCars);
    this.mesh.count = 0;
    this.mesh.frustumCulled = false; // instances move every frame; the bound would be stale
    this.mesh.renderOrder = 2;
    this.mesh.name = 'contactShadows';
    // The quad's centre sits between the tail and the nose; 4 cm above the road (over the wear decals).
    this.local.makeTranslation((x0 + x1) / 2, 0.04, 0);
  }

  /** Place one shadow under each visible car root (position + yaw). Call once per frame after the cars update. */
  update(roots: Iterable<THREE.Object3D>): void {
    let n = 0;
    for (const r of roots) {
      if (!r.visible || n >= this.mesh.instanceMatrix.count) continue;
      this.m4.compose(r.position, r.quaternion, r.scale).multiply(this.local);
      this.m4.elements[13] = 0.04; // flat on the ground whatever the root's height
      this.mesh.setMatrixAt(n++, this.m4);
    }
    this.mesh.count = n;
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}

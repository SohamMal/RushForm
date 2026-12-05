import type * as THREE from 'three';

/**
 * THE ONLY place physics coordinates are converted to three.js coordinates.
 *   physics world: +X east, +Y north, +Z up      (right-handed)
 *   three.js:      +X,      +Y up,    +Z toward viewer (right-handed)
 *   mapping:       three(x, y, z) = (X, Z, -Y)
 * A physics yaw psi (CCW about +Z) is a three.js rotation.y of psi.
 * Car-local three axes: +X forward, +Y up, -Z left (so body pitch/roll map to rotation.z / rotation.x).
 */
export function physToThree(x: number, y: number, z: number, out: THREE.Vector3): THREE.Vector3 {
  return out.set(x, z, -y);
}

/** Apply a vehicle pose (physics) to an Object3D whose Euler order is 'YZX'. */
export function applyBodyPose(obj: THREE.Object3D, x: number, y: number, z: number, yaw: number, pitch: number, roll: number): void {
  obj.position.set(x, z, -y);
  obj.rotation.set(roll, yaw, -pitch, 'YZX');
}

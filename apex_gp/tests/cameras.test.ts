import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { CameraRig } from '../src/render/cameras';
import { createSnapshot } from '../src/sim/world';

/** Drive straight along +x at `v` m/s for 3 s at 60 fps; return the chase camera's distance behind the car. */
function chaseGap(v: number): number {
  const cam = new THREE.PerspectiveCamera();
  const rig = new CameraRig(cam, [new THREE.Vector3(0, 6, 0)]);
  const s = createSnapshot();
  s.vx = v;
  for (let i = 0; i < 180; i++) {
    s.x = (v * i) / 60;
    rig.update(s, 1 / 60);
  }
  return s.x - cam.position.x;
}

describe('chase camera', () => {
  it('stays at its set distance at any speed (no lag that grows with speed)', () => {
    // Set distance: 6.2 m + 0.03 s x speed.
    expect(chaseGap(10)).toBeCloseTo(6.5, 1);
    expect(chaseGap(89)).toBeCloseTo(6.2 + 0.03 * 89, 1); // 320 km/h: 8.9 m (the old world-space follow added speed x 0.16 s, ~14 m)
  });

  it('cockpit camera sits at the given eye point', () => {
    const cam = new THREE.PerspectiveCamera();
    const rig = new CameraRig(cam, [new THREE.Vector3()], { x: 0.34, y: 0.8 });
    rig.cycle(); rig.cycle(); // chase -> TV pod -> cockpit
    rig.update(createSnapshot(), 1 / 60);
    expect(cam.position.x).toBeCloseTo(0.34, 5);
    expect(cam.position.y).toBeCloseTo(0.8, 5);
  });

  it('TV pod camera rides on top of the airbox, above the driver', () => {
    const cam = new THREE.PerspectiveCamera();
    const rig = new CameraRig(cam, [new THREE.Vector3()], { x: 0.34, y: 0.8 });
    rig.cycle(); // chase -> TV pod
    expect(rig.mode).toBe('tvpod');
    rig.update(createSnapshot(), 1 / 60);
    expect(cam.position.y).toBeGreaterThan(1.0); // above the helmet and halo
    expect(Math.abs(cam.position.x)).toBeLessThan(0.3); // over the roll hoop, near the CG
  });
});

import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { weldVertices } from '../src/render/car/weld';
import { Rng } from '../src/sim/math/rng';

function noisy(seed: number, indexed: boolean): THREE.BufferGeometry {
  const rng = new Rng(seed);
  const base = new THREE.TorusKnotGeometry(1, 0.3, 90, 12).toNonIndexed();
  const pos = base.getAttribute('position') as THREE.BufferAttribute;
  // Jitter below and around the tolerance, and scale up so values cross quantisation steps.
  for (let i = 0; i < pos.count; i++) for (let k = 0; k < 3; k++) pos.array[i * 3 + k] = (pos.array[i * 3 + k] + (rng.next() - 0.5) * 2e-6) * 37.3;
  if (indexed) { const ix = Array.from({ length: pos.count }, (_, i) => (i * 7) % pos.count); base.setIndex(ix); }
  return base;
}

describe('weldVertices matches three mergeVertices', () => {
  for (const indexed of [false, true]) for (const tol of [1e-6, 1e-5, 1e-4]) {
    it(`indexed=${indexed} tol=${tol}`, () => {
      const g = noisy(5, indexed);
      const a = mergeVertices(g, tol), b = weldVertices(g, tol);
      expect(Array.from(b.getIndex()!.array)).toEqual(Array.from(a.getIndex()!.array));
      for (const n of Object.keys(a.attributes)) {
        expect(b.getAttribute(n).count).toBe(a.getAttribute(n).count);
        expect(Array.from(b.getAttribute(n).array)).toEqual(Array.from(a.getAttribute(n).array));
      }
    });
  }
});

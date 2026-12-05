import { describe, expect, it } from 'vitest';
import { broadleafCrown, coniferCrown } from '../src/render/track/trees';

describe('tree crowns', () => {
  it('broadleaf crowns are smooth, shaded, about 3 m across, and cheap', () => {
    for (const seed of [11, 23, 37]) {
      const g = broadleafCrown(seed);
      g.computeBoundingBox();
      const bb = g.boundingBox!;
      expect(bb.max.x - bb.min.x).toBeGreaterThan(2);
      expect(bb.max.x - bb.min.x).toBeLessThan(4.5);
      expect(bb.min.y).toBeGreaterThan(-0.5); // sits on its base
      expect(g.index).not.toBeNull(); // welded: smooth shading
      expect(g.index!.count / 3).toBeLessThanOrEqual(400);
      const c = g.getAttribute('color').array as Float32Array;
      expect(c.every((v) => Number.isFinite(v) && v >= 0 && v <= 1.5)).toBe(true);
    }
  });

  it('conifers are 1 m tall and darker at the bottom than the top', () => {
    const g = coniferCrown(5);
    g.computeBoundingBox();
    expect(g.boundingBox!.max.y).toBeCloseTo(1, 5);
    const pos = g.getAttribute('position'), col = g.getAttribute('color');
    let lo = 0, nlo = 0, hi = 0, nhi = 0;
    for (let i = 0; i < pos.count; i++) {
      if (pos.getY(i) < 0.25) { lo += col.getY(i); nlo++; } else if (pos.getY(i) > 0.75) { hi += col.getY(i); nhi++; }
    }
    expect(hi / nhi).toBeGreaterThan(lo / nlo);
  });
});

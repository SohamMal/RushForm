import { describe, expect, it } from 'vitest';
import { terrainHeight } from '../src/render/track/terrain';

const o = { cx: 100, cz: -50, flatRadius: 1500 };

describe('terrain height field', () => {
  it('is exactly flat inside the flat radius', () => {
    for (let a = 0; a < 360; a += 15) for (const r of [0, 400, 1499]) {
      const x = o.cx + r * Math.cos(a), z = o.cz + r * Math.sin(a);
      expect(terrainHeight(x, z, o)).toBe(0);
    }
  });
  it('rises into hills beyond the ramp, bounded and deterministic', () => {
    let max = 0;
    for (let a = 0; a < 360; a += 5) {
      const x = o.cx + 3000 * Math.cos(a), z = o.cz + 3000 * Math.sin(a);
      const h = terrainHeight(x, z, o);
      expect(h).toBe(terrainHeight(x, z, o));
      expect(h).toBeGreaterThanOrEqual(0);
      max = Math.max(max, h);
    }
    expect(max).toBeGreaterThan(5);
    expect(max).toBeLessThan(70);
  });
});

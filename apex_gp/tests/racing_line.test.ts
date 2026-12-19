import { describe, expect, it } from 'vitest';
import { loadTrack } from '../src/sim/factory';
import { racingLineOffsets } from '../src/sim/track/racingLine';
import { brakingZones } from '../src/render/track/trackWear';

/** Sum of squared heading change per metre along a path given by lateral offsets. */
function bending(track: ReturnType<typeof loadTrack>, off: Float32Array): number {
  const p = track.path, n = p.count, step = 4, pts: [number, number][] = [];
  for (let i = 0; i < n; i += step) pts.push([p.x[i] - p.ty[i] * off[i], p.y[i] + p.tx[i] * off[i]]);
  let sum = 0;
  for (let k = 0; k < pts.length; k++) {
    const a = pts[(k - 1 + pts.length) % pts.length], b = pts[k], c = pts[(k + 1) % pts.length];
    let d = Math.atan2(c[1] - b[1], c[0] - b[0]) - Math.atan2(b[1] - a[1], b[0] - a[0]);
    while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI;
    sum += d * d;
  }
  return sum;
}

describe('racing line', () => {
  for (const id of ['monza', 'kestrel-park'] as const) {
    // A 12-13 m track limits how much a line can straighten corners: the minimum-curvature line
    // (converged; 15,000 iterations give the same result as 600) bends 20-30 % less than the
    // centreline by this measure, most of what remains being the chicanes.
    it(`${id}: stays inside the track and bends less than the centreline`, () => {
      const t = loadTrack(id), off = racingLineOffsets(t);
      const max = t.def.width / 2 - 1.3;
      expect(off.every((o) => Math.abs(o) <= max + 1e-6)).toBe(true);
      expect(bending(t, off)).toBeLessThan(0.9 * bending(t, new Float32Array(off.length)));
    });
  }

  it('finds the heavy braking zones after the long straights (Brianza Park)', () => {
    const t = loadTrack('monza'), p = t.path, n = p.count, L = t.length;
    const zones = brakingZones(L, (s) => p.curvature[Math.floor((t.wrapS(s + t.def.startFinishS) / L) * n) % n]);
    // First chicane, second chicane, the left before the back straight, third chicane, final corner.
    for (const want of [905, 2120, 2850, 3940, 5110]) expect(zones.some((z) => Math.abs(z - want) < 40)).toBe(true);
  });

  it('cuts to the inside at the apex of tight corners', () => {
    const t = loadTrack('monza'), off = racingLineOffsets(t), p = t.path;
    let inside = 0, total = 0;
    for (let i = 0; i < p.count; i++) {
      if (Math.abs(p.curvature[i]) < 0.02) continue; // R < 50 m
      total++;
      if (Math.sign(off[i]) === Math.sign(p.curvature[i])) inside++; // + curvature = left turn, + offset = left
    }
    expect(total).toBeGreaterThan(10);
    expect(inside / total).toBeGreaterThan(0.75);
  });
});

import { describe, expect, it } from 'vitest';
import { defaultCarParams } from '../src/sim/factory';
import { Rng } from '../src/sim/math/rng';
import { brushTyre, createTyreForces, loadSensitiveMu } from '../src/sim/vehicle/tyre';

const tyre = defaultCarParams().tyreFront;

describe('brush tyre', () => {
  it('produces zero force at zero slip and zero load', () => {
    const f = createTyreForces();
    brushTyre(tyre, 3000, 0, 0, 1, f);
    expect(f.fx).toBe(0); expect(f.fy).toBe(0);
    brushTyre(tyre, 0, 0.1, 0.1, 1, f);
    expect(f.fx).toBe(0); expect(f.fy).toBe(0);
  });

  it('is linear with the configured stiffness at small slip', () => {
    const f = createTyreForces();
    const fz = tyre.nominalLoad;
    brushTyre(tyre, fz, 1e-4, 0, 1, f);
    expect(Math.abs(f.fx / 1e-4 / (tyre.cKappa * fz) - 1)).toBeLessThan(2e-3);
    brushTyre(tyre, fz, 0, 1e-4, 1, f);
    expect(Math.abs(f.fy / 1e-4 / (tyre.cAlpha * fz) - 1)).toBeLessThan(2e-3);
  });

  it('is odd-symmetric in slip', () => {
    const a = createTyreForces(), b = createTyreForces();
    brushTyre(tyre, 2500, 0.05, 0.07, 1, a);
    brushTyre(tyre, 2500, -0.05, -0.07, 1, b);
    expect(a.fx).toBeCloseTo(-b.fx, 9);
    expect(a.fy).toBeCloseTo(-b.fy, 9);
  });

  it('keeps combined forces inside the friction ellipse for any slip (seeded sweep)', () => {
    const rng = new Rng(1234);
    const f = createTyreForces();
    for (let i = 0; i < 20000; i++) {
      const fz = rng.range(10, 9000), k = rng.range(-1.5, 1.5), a = Math.tan(rng.range(-1.2, 1.2)), grip = rng.range(0.3, 1);
      brushTyre(tyre, fz, k, a, grip, f);
      const e = (f.fx / (f.muX * fz)) ** 2 + (f.fy / (f.muY * fz)) ** 2;
      expect(e).toBeLessThanOrEqual(1 + 1e-9);
      expect(Number.isFinite(f.fx) && Number.isFinite(f.fy)).toBe(true);
    }
  });

  it('cannot produce full braking and full cornering force at the same time', () => {
    const fz = 3000, f = createTyreForces();
    brushTyre(tyre, fz, -0.3, 0, 1, f); const fxOnly = Math.abs(f.fx);
    brushTyre(tyre, fz, 0, Math.tan(0.25), 1, f); const fyOnly = Math.abs(f.fy);
    brushTyre(tyre, fz, -0.3, Math.tan(0.25), 1, f);
    expect(Math.abs(f.fx)).toBeLessThan(fxOnly * 0.95);
    expect(Math.abs(f.fy)).toBeLessThan(fyOnly * 0.95);
    expect(Math.hypot(f.fx / f.muX, f.fy / f.muY)).toBeLessThanOrEqual(fz * (1 + 1e-9));
  });

  it('peaks then falls to the sliding ratio', () => {
    const fz = 2000, f = createTyreForces();
    let peak = 0, peakAngle = 0;
    for (let deg = 0.25; deg <= 40; deg += 0.25) {
      brushTyre(tyre, fz, 0, Math.tan((deg * Math.PI) / 180), 1, f);
      if (f.fy > peak) { peak = f.fy; peakAngle = deg; }
    }
    brushTyre(tyre, fz, 0, Math.tan((60 * Math.PI) / 180), 1, f);
    expect(peakAngle).toBeGreaterThan(4);
    expect(peakAngle).toBeLessThan(15);
    expect(f.fy / peak).toBeGreaterThan(tyre.slideRatio - 0.02);
    expect(f.fy / peak).toBeLessThan(0.95);
  });

  it('has degressive load sensitivity', () => {
    expect(loadSensitiveMu(tyre, 4000)).toBeLessThan(loadSensitiveMu(tyre, 2000));
    const f = createTyreForces();
    brushTyre(tyre, 2000, 0, Math.tan(0.15), 1, f); const f1 = f.fy;
    brushTyre(tyre, 4000, 0, Math.tan(0.15), 1, f); const f2 = f.fy;
    expect(f2).toBeGreaterThan(f1);
    expect(f2).toBeLessThan(2 * f1);
  });

  it('scales with surface grip', () => {
    const f = createTyreForces();
    brushTyre(tyre, 3000, 0, Math.tan(0.4), 1, f); const dry = f.fy;
    brushTyre(tyre, 3000, 0, Math.tan(0.4), 0.5, f);
    expect(f.fy).toBeLessThan(dry * 0.6);
  });
});

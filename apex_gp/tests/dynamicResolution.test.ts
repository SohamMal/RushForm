import { describe, expect, it } from 'vitest';
import { DYNRES_MIN, DynamicResolution } from '../src/render/dynamicResolution';

/** Run `seconds` of frames whose time depends on the current scale. */
function run(d: DynamicResolution, seconds: number, frameMs: (scale: number) => number): void {
  let t = 0;
  while (t < seconds * 1000) { const f = frameMs(d.scale); d.frame(f, true); t += f; }
}

describe('dynamic resolution', () => {
  it('stays at full resolution when 60 FPS holds', () => {
    const d = new DynamicResolution(() => {});
    run(d, 20, () => 16.7);
    expect(d.scale).toBe(1);
  });

  it('steps down while too slow, never below the minimum', () => {
    const changes: number[] = [];
    const d = new DynamicResolution((s) => changes.push(s));
    run(d, 30, () => 40);
    expect(d.scale).toBe(DYNRES_MIN);
    expect(changes[0]).toBe(0.95);
    // one step at a time, at most about once a second
    expect(changes.length).toBe(Math.round((1 - DYNRES_MIN) / 0.05));
  });

  it('settles where a GPU-bound frame meets the target (cost ~ pixels)', () => {
    const d = new DynamicResolution(() => {});
    // 24 ms at full resolution, cost proportional to pixel count; vsync caps at 16.7 ms
    const gpu = (s: number) => Math.max(16.7, 24 * s * s);
    run(d, 60, gpu);
    expect(d.scale).toBeGreaterThanOrEqual(0.8);
    expect(d.scale).toBeLessThanOrEqual(0.85);
    expect(gpu(d.scale)).toBeLessThanOrEqual(17.5);
  });

  it('does not keep bouncing at a vsync cap: failed trials back off', () => {
    const changes: number[] = [];
    const d = new DynamicResolution((s) => changes.push(s));
    const gpu = (s: number) => Math.max(16.7, 24 * s * s);
    run(d, 30, gpu);
    const before = changes.length;
    run(d, 120, gpu);
    // with doubling waits (4, 8, 16, 32, 32 s…) two minutes allow only a handful of trials (2 changes each)
    expect(changes.length - before).toBeLessThanOrEqual(12);
  });

  it('climbs back to full resolution once the load goes away', () => {
    const d = new DynamicResolution(() => {});
    run(d, 20, () => 30);
    expect(d.scale).toBeLessThan(1);
    run(d, 20, () => 8);
    expect(d.scale).toBe(1);
  });

  it('ignores hidden-tab frames and long stalls', () => {
    const d = new DynamicResolution(() => {});
    for (let i = 0; i < 1000; i++) d.frame(50, false);
    for (let i = 0; i < 20; i++) d.frame(400, true);
    expect(d.scale).toBe(1);
  });
});

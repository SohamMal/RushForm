/* eslint-disable @typescript-eslint/no-explicit-any -- page.evaluate bodies reach into window.__apex, which is untyped here */
import { test } from '@playwright/test';
import { boot, window_, med, type W } from './perfUtil';
import { writeFileSync, mkdirSync } from 'node:fs';

/**
 * Render cost breakdown (not pass/fail). Runs only with PERF_BREAKDOWN=1:
 *   PERF_BREAKDOWN=1 LABEL=race1 npx playwright test e2e/perf-breakdown.spec.ts      (MODE=practice for the player alone)
 * Headless Edge, 1920x1080, Medium, no vsync or frame cap. In ONE race each part of the scene is switched off
 * at run time (visibility, pass.enabled, shadow-map update) in A B B A order (base, off, off, base), so drift of
 * the shared machine hits both sides equally. Per window: frame interval p50, game CPU render / sim / total and
 * GPU time of the whole render() call (EXT_disjoint_timer_query_webgl2, patched around rig.render, test only).
 * Writes perf/breakdown-<label>.json. SPEC=1 additionally runs page-load variants (?spec=, ?lod=0).
 */
test.skip(!process.env.PERF_BREAKDOWN, 'set PERF_BREAKDOWN=1');
test.setTimeout(40 * 60_000);
test.use({
  viewport: { width: 1920, height: 1080 },
  launchOptions: { args: ['--use-angle=d3d11', '--ignore-gpu-blocklist', '--disable-gpu-vsync', '--disable-frame-rate-limit'] },
});

test('render cost breakdown', async ({ page }) => {
  const mode = process.env.MODE ?? 'race';
  const frames = Number(process.env.FRAMES ?? 240);
  const rounds = Number(process.env.ROUNDS ?? 2);
  await boot(page, '', mode);
  const names = Object.keys(await page.evaluate(() => (window as any).__tog));
  const only = process.env.ONLY?.split('|');
  const results: Record<string, { base: W[]; off: W[] }> = {};
  for (const name of names) {
    if (only && !only.includes(name)) continue;
    const base: W[] = [], off: W[] = [];
    // Fine interleave (base/off every 60 frames, `rounds` x 5 cycles) so both sides see the same stretches of the lap.
    for (let r = 0; r < rounds * 5; r++) {
      for (const state of ['base', 'off']) {
        await page.evaluate(([n, s]) => (window as any).__tog[n](s === 'base'), [name, state]);
        (state === 'base' ? base : off).push(await window_(page, 60, 10));
      }
    }
    await page.evaluate((n) => (window as any).__tog[n](true), name);
    results[name] = { base, off };
    const f = (k: keyof W) => (med(base.map((x) => x[k] as number)) - med(off.map((x) => x[k] as number)));
    console.log(`${name.padEnd(46)} saved: frame p50 ${f('dtP50').toFixed(2)}  gpu ${f('gpu').toFixed(2)}  render cpu ${f('render').toFixed(2)}  calls ${f('calls').toFixed(0)}  tris ${f('tris').toFixed(2)}M`);
  }
  const label = process.env.LABEL ?? mode;
  mkdirSync('perf', { recursive: true });
  writeFileSync(`perf/breakdown-${label}.json`, JSON.stringify({ date: new Date().toISOString(), mode, frames, rounds, results }, null, 1));
});

test('page-load variants', async ({ page }) => {
  test.skip(!process.env.SPEC, 'set SPEC=1');
  const mode = process.env.MODE ?? 'race';
  const frames = Number(process.env.FRAMES ?? 300);
  const variants: [string, string][] = [['preset', ''], ['no shadows (cascades:0)', '&spec=cascades:0'], ['shadow map 1024', '&spec=shadowMapSize:1024'], ['render scale 0.75', '&spec=renderScale:0.75'], ['render scale 0.5', '&spec=renderScale:0.5'], ['no car LODs (lod=0)', '&lod=0'], ['preset', ''], ['no bloom+haze', '&spec=bloom:0,haze:0'], ['no motion blur', '&spec=motionBlur:0'], ['preset', '']];
  const out: { variant: string; w: W }[] = [];
  for (const [variant, q] of variants) {
    await boot(page, q, mode);
    const w = await window_(page, frames); out.push({ variant, w });
    console.log(`${variant.padEnd(26)} frame p50 ${w.dtP50.toFixed(2)} p95 ${w.dtP95.toFixed(2)} gpu ${w.gpu.toFixed(2)} render cpu ${w.render.toFixed(2)} calls ${w.calls}`);
  }
  mkdirSync('perf', { recursive: true });
  writeFileSync(`perf/breakdown-spec-${process.env.LABEL ?? mode}.json`, JSON.stringify({ date: new Date().toISOString(), mode, out }, null, 1));
});

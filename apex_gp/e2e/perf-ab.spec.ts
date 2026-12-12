import { test } from '@playwright/test';
import { writeFileSync, mkdirSync } from 'node:fs';
import { boot, window_, med, type W } from './perfUtil';

/**
 * Matched A/B of one render change (not pass/fail). PERF_AB=1 AB='A=&spec=fuse:0;B=' PAIRS=3 LABEL=x
 *   npx playwright test e2e/perf-ab.spec.ts
 * Each variant is a query string; variants alternate A B A B ... (PAIRS times) with a fresh page load each, same build,
 * 20-car race (MODE=practice for one car), Medium, 1920x1080. Every load is measured in 4 windows of 300 frames after 3 s of
 * racing. Prints the median over loads of: frame p50 / p95, GPU ms (render() call, GPU timer), render CPU ms, sim CPU ms.
 * Writes perf/ab-<label>.json with the raw numbers.
 */
test.skip(!process.env.PERF_AB, 'set PERF_AB=1');
test.setTimeout(60 * 60_000);
test.use({
  viewport: { width: 1920, height: 1080 },
  launchOptions: { args: ['--use-angle=d3d11', '--ignore-gpu-blocklist', '--disable-gpu-vsync', '--disable-frame-rate-limit'] },
});

test('render A/B', async ({ page }) => {
  const mode = process.env.MODE ?? 'race';
  const variants = (process.env.AB ?? 'A=;B=').split(';').map((v) => { const k = v.indexOf('='); return [v.slice(0, k), v.slice(k + 1)] as const; });
  const pairs = Number(process.env.PAIRS ?? 3);
  const raw: Record<string, W[][]> = {};
  for (let p = 0; p < pairs; p++) {
    for (const [name, query] of variants) {
      await boot(page, query, mode);
      const wins: W[] = [];
      for (let k = 0; k < 4; k++) wins.push(await window_(page, 300, k === 0 ? 40 : 5));
      (raw[name] ??= []).push(wins);
      const m = (f: (w: W) => number) => med(wins.map(f));
      console.log(`${name} #${p + 1}: frame p50 ${m((w) => w.dtP50).toFixed(2)} p95 ${m((w) => w.dtP95).toFixed(2)}  gpu ${m((w) => w.gpu).toFixed(2)}  render cpu ${m((w) => w.render).toFixed(2)}  sim ${m((w) => w.sim).toFixed(2)}  calls ${m((w) => w.calls)}`);
    }
  }
  console.log('--- medians over loads ---');
  for (const [name] of variants) {
    const loads = raw[name].map((wins) => ({ p50: med(wins.map((w) => w.dtP50)), p95: med(wins.map((w) => w.dtP95)), gpu: med(wins.map((w) => w.gpu)), render: med(wins.map((w) => w.render)), sim: med(wins.map((w) => w.sim)) }));
    console.log(`${name}: frame p50 ${med(loads.map((l) => l.p50)).toFixed(2)}  p95 ${med(loads.map((l) => l.p95)).toFixed(2)}  gpu ${med(loads.map((l) => l.gpu)).toFixed(2)}  render cpu ${med(loads.map((l) => l.render)).toFixed(2)}  sim ${med(loads.map((l) => l.sim)).toFixed(2)}`);
  }
  mkdirSync('perf', { recursive: true });
  writeFileSync(`perf/ab-${process.env.LABEL ?? 'x'}.json`, JSON.stringify({ date: new Date().toISOString(), mode, variants, pairs, raw }, null, 1));
});

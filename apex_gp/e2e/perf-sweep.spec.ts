import { test, type Page } from '@playwright/test';
import { writeFileSync, mkdirSync } from 'node:fs';

/**
 * One-variable cost sweep of a preset (not a pass/fail test). Runs only with PERF_SWEEP=1:
 *   PERF_SWEEP=1 npx playwright test e2e/perf-sweep.spec.ts            (default GPU)
 *   PERF_SWEEP=1 PRESET=medium GPU=high npx playwright test e2e/perf-sweep.spec.ts
 * Same conditions as perf.spec.ts (headless Edge, 1920x1080, no vsync or frame cap). Each variant
 * changes one setting of the preset through ?spec= (see specOverrides in scene.ts) and is measured
 * in a 20-car race (LODs on). The unchanged preset runs first, in the middle and last, so drift of
 * the shared machine shows in the table. SWEEP=dynres alternates dynamic resolution off / on, 3 times. SWEEP=aa alternates preset / MSAA off (FXAA) / MSAA 2, 3 times. Writes perf/sweep-<preset>-<gpu>.json.
 */
test.skip(!process.env.PERF_SWEEP, 'set PERF_SWEEP=1 to run the preset cost sweep');
test.setTimeout(20 * 60_000);
test.use({
  viewport: { width: 1920, height: 1080 },
  launchOptions: {
    args: ['--use-angle=d3d11', '--ignore-gpu-blocklist', '--disable-gpu-vsync', '--disable-frame-rate-limit',
      ...(process.env.GPU === 'high' ? ['--force_high_performance_gpu'] : [])],
  },
});

type Apex = {
  setAutopilot(on: boolean): void; setPaused(p: boolean): void;
  startWeekend(w: { laps: number; opponents: number; difficulty: string; grid: string }): void;
  race: { phase: string } | null;
  frameCpu: { simMs: number; renderMs: number; totalMs: number };
  rig: { frameStats: { calls: number } };
  dynamicScale?: number;
};

async function measure(page: Page, frames = 360) {
  return page.evaluate(async (n) => {
    const a = (window as unknown as { __apex: Apex }).__apex;
    const dt: number[] = [], ren: number[] = [];
    let last = performance.now();
    await new Promise<void>((res) => {
      const f = (t: number) => {
        dt.push(t - last); last = t; ren.push(a.frameCpu.renderMs);
        if (dt.length < n) requestAnimationFrame(f); else res();
      };
      requestAnimationFrame(f);
    });
    dt.splice(0, 5);
    const q = (arr: number[], p: number) => { const s = arr.slice().sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(s.length * p))]; };
    return { frameP50: q(dt, 0.5), frameP95: q(dt, 0.95), fpsP50: 1000 / q(dt, 0.5), renderMs: ren.reduce((x, y) => x + y, 0) / ren.length, calls: a.rig.frameStats.calls, scale: a.dynamicScale ?? 1 };
  }, frames);
}

const VARIANTS: [string, string][] = process.env.SWEEP === 'dynres'
  ? [0, 1, 2].flatMap(() => [['dynres off', '&dynres=0'], ['dynres on', '']] as [string, string][])
  : process.env.SWEEP === 'aa'
  ? [0, 1, 2].flatMap(() => [['preset', ''], ['msaa 0 (FXAA)', 'msaa:0'], ['msaa 2', 'msaa:2']] as [string, string][])
  : [
    ['preset', ''],
    ['msaa 0 (FXAA)', 'msaa:0'],
    ['bloom off', 'bloom:0,haze:1'],
    ['heat haze off', 'haze:0'],
    ['motion blur off', 'motionBlur:0'],
    ['preset', ''],
    ['shadow map 1024', 'shadowMapSize:1024'],
    ['shadow far 120', 'shadowFar:120'],
    ['render scale 0.8', 'renderScale:0.8'],
    ['msaa 2', 'msaa:2'],
    ['preset', ''],
  ];

test('preset cost sweep', async ({ page }) => {
  const preset = process.env.PRESET ?? 'medium';
  const out: { variant: string; spec: string; fpsP50: number; frameP50: number; frameP95: number; renderMs: number; calls: number; scale: number }[] = [];
  for (const [variant, spec] of VARIANTS) {
    // A variant starting with '&' is a raw query string; otherwise it is a ?spec= override.
    await page.goto(`/?mode=practice&quality=${preset}${spec.startsWith('&') ? spec : spec ? `&spec=${spec}` : ''}`);
    await page.waitForFunction(() => (window as unknown as { __apex?: unknown }).__apex !== undefined);
    await page.waitForTimeout(1500); // LODs build after load
    await page.evaluate(() => {
      const a = (window as unknown as { __apex: Apex }).__apex;
      a.startWeekend({ laps: 3, opponents: 19, difficulty: 'medium', grid: 'pole' });
      a.setAutopilot(true); a.setPaused(false);
    });
    await page.waitForFunction(() => (window as unknown as { __apex: Apex }).__apex.race?.phase === 'racing', null, { timeout: 90_000 });
    await page.waitForTimeout(3000);
    out.push({ variant, spec, ...(await measure(page)) });
    const s = out[out.length - 1];
    console.log(`${variant.padEnd(18)} ${s.fpsP50.toFixed(0).padStart(4)} fps  frame p50/p95 ${s.frameP50.toFixed(1)}/${s.frameP95.toFixed(1)} ms  render cpu ${s.renderMs.toFixed(1)} ms  calls ${s.calls}  scale ${s.scale}`);
  }
  const gpu = process.env.GPU === 'high' ? 'high' : 'default';
  mkdirSync('perf', { recursive: true });
  writeFileSync(`perf/sweep-${preset}-${gpu}${process.env.SWEEP ? '-' + process.env.SWEEP : ''}.json`, JSON.stringify({ date: new Date().toISOString(), preset, viewport: '1920x1080', race: '20 cars, LODs', samples: out }, null, 2));
});

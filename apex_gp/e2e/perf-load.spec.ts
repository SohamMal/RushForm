import { test } from '@playwright/test';
import { writeFileSync } from 'node:fs';

/**
 * Time to first interactive. PERF_LOAD=1 LABEL=before RUNS=3 npx playwright test e2e/perf-load.spec.ts
 * Marks (ms from navigation start): script done (DOMContentLoaded), boot overlay gone, __apex ready, first frame drawn.
 */
test.skip(!process.env.PERF_LOAD, 'set PERF_LOAD=1');
test.use({ viewport: { width: 1280, height: 720 }, launchOptions: { args: ['--use-angle=d3d11', '--ignore-gpu-blocklist'] } });

test('load time', async ({ browser }) => {
  const runs = Number(process.env.RUNS ?? 3);
  const out: Record<string, number>[] = [];
  for (let i = 0; i < runs; i++) {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } }); // cold cache each run
    const page = await ctx.newPage();
    await page.addInitScript(() => {
      const t: Record<string, number> = {};
      (window as unknown as { __t: typeof t }).__t = t;
      const poll = (): void => {
        const w = window as unknown as { __apex?: unknown };
        if (w.__apex && t.apex === undefined) t.apex = performance.now();
        if (!document.getElementById('boot') && t.bootGone === undefined) t.bootGone = performance.now();
        if (t.apex !== undefined && t.bootGone !== undefined) {
          requestAnimationFrame(() => requestAnimationFrame(() => { t.firstFrames = performance.now(); }));
          return;
        }
        setTimeout(poll, 5);
      };
      poll();
    });
    await page.goto('/?quality=medium&dynres=0');
    await page.waitForFunction(() => (window as unknown as { __t: Record<string, number> }).__t.firstFrames !== undefined, undefined, { timeout: 60000 });
    const r = await page.evaluate(() => {
      const nav = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming;
      const res = performance.getEntriesByType('resource') as PerformanceResourceTiming[];
      const js = res.filter((e) => e.name.endsWith('.js')).reduce((a, e) => a + e.transferSize, 0);
      return { ...(window as unknown as { __t: Record<string, number> }).__t, dcl: nav.domContentLoadedEventEnd, jsKB: js / 1024 };
    });
    out.push(r);
    console.log(JSON.stringify(r));
    await ctx.close();
  }
  const med = (k: string): number => { const v = out.map((o) => o[k] ?? 0).sort((a, b) => a - b); return v[Math.floor(v.length / 2)]; };
  console.log('MEDIAN', JSON.stringify({ dcl: med('dcl'), apex: med('apex'), bootGone: med('bootGone'), firstFrames: med('firstFrames'), jsKB: med('jsKB') }));
  writeFileSync(`perf/load-${process.env.LABEL ?? 'x'}.json`, JSON.stringify(out, null, 1));
});

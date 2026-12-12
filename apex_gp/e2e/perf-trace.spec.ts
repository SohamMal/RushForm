/* eslint-disable @typescript-eslint/no-explicit-any -- page.evaluate bodies reach into window.__apex, which is untyped here */
import { test } from '@playwright/test';
import { mkdirSync } from 'node:fs';

/**
 * Chrome trace of a race start (not pass/fail). PERF_TRACE=1 LABEL=x npx playwright test e2e/perf-trace.spec.ts
 * Records GPU-process and renderer events (gpu, gpu.angle, v8.gc, toplevel, devtools.timeline) from the moment the
 * race is started until 12 s after lights out, and writes perf/trace-<label>.json (open in chrome://tracing or Perfetto, or
 * analyse with tools/trace-long-events.py). MODE=practice, QUERY as in perf-stutter.spec.ts.
 */
test.skip(!process.env.PERF_TRACE, 'set PERF_TRACE=1');
test.setTimeout(5 * 60_000);
test.use({
  viewport: { width: 1920, height: 1080 },
  launchOptions: { args: ['--use-angle=d3d11', '--ignore-gpu-blocklist', ...(process.env.VSYNC ? [] : ['--disable-gpu-vsync', '--disable-frame-rate-limit'])] },
});

test('trace race start', async ({ page, browser }) => {
  const mode = process.env.MODE ?? 'race';
  await page.goto(`/?mode=practice&quality=medium&dynres=0${process.env.QUERY ?? ''}`);
  await page.waitForFunction(() => (window as any).__apex !== undefined);
  await page.waitForTimeout(1500);
  await page.evaluate(() => { [...document.querySelectorAll('button')].find((b) => b.textContent === 'Got it')?.click(); });
  await page.waitForTimeout(3000);
  mkdirSync('perf', { recursive: true });
  await browser.startTracing(page, { path: `perf/trace-${process.env.LABEL ?? mode}.json`, categories: (process.env.CATEGORIES ?? 'toplevel,gpu,gpu.angle,v8.gc,devtools.timeline,blink.user_timing,loading').split(',') });
  await page.evaluate((m) => {
    const a = (window as any).__apex;
    (window as any).__t0 = performance.now(); performance.mark('race-start-call');
    if (m === 'race') a.startWeekend({ laps: 5, opponents: 19, difficulty: 'medium', grid: 'pole', penalties: 'standard' });
    [...document.querySelectorAll('button')].find((b) => /Soft/.test(b.textContent ?? '') && /Hard/.test(b.textContent ?? ''))?.click();
    a.setAutopilot(true); a.setPaused(false);
  }, mode);
  if (process.env.SHORT) await page.waitForTimeout(Number(process.env.SHORT));
  else {
  if (mode === 'race') await page.waitForFunction(() => (window as any).__apex.race?.phase === 'racing', null, { timeout: 90_000 });
  await page.evaluate(() => performance.mark('phase-racing'));
  await page.waitForTimeout(12000);
  }
  await browser.stopTracing();
});

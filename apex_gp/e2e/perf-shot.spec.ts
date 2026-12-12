import { test } from '@playwright/test';
import { mkdirSync } from 'node:fs';

/**
 * Screenshot of a fixed practice view for before/after picture checks (not pass/fail).
 *   SHOT=1 NAME=before QUERY='&spec=fuseOutputGrade:0' npx playwright test e2e/perf-shot.spec.ts
 * The game is paused on the grid, so the same query gives the same pixels; compare two PNGs with tools/image_diff.py.
 * Writes docs/perf/shots/<NAME>.png at 1280x720.
 */
test.skip(!process.env.SHOT, 'set SHOT=1');
test.use({ viewport: { width: 1280, height: 720 }, launchOptions: { args: ['--use-angle=d3d11', '--ignore-gpu-blocklist'] } });

test('screenshot', async ({ page }) => {
  page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') console.log(`[${m.type()}] ${m.text().slice(0, 600)}`); });
  await page.goto(`/?mode=practice&quality=medium&dynres=0${process.env.QUERY ?? ''}`);
  await page.waitForFunction(() => (window as unknown as { __apex?: unknown }).__apex !== undefined);
  await page.waitForTimeout(2500);
  await page.evaluate(() => { [...document.querySelectorAll('button')].find((b) => b.textContent === 'Got it')?.click(); });
  await page.evaluate(() => (window as unknown as { __apex: { setPaused(p: boolean): void } }).__apex.setPaused(true));
  await page.waitForTimeout(1500);
  mkdirSync('docs/perf/shots', { recursive: true });
  await page.screenshot({ path: `docs/perf/shots/${process.env.NAME ?? 'shot'}.png` });
});

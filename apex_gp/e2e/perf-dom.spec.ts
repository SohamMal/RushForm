/* eslint-disable @typescript-eslint/no-explicit-any -- page.evaluate bodies reach into window.__apex, which is untyped here */
import { test } from '@playwright/test';
test.skip(!process.env.PERF_DOM, 'set PERF_DOM=1');
test.setTimeout(3 * 60_000);
test.use({ viewport: { width: 1920, height: 1080 }, launchOptions: { args: ['--use-angle=d3d11', '--ignore-gpu-blocklist'] } });
/** Lists the DOM overlays present once a race is running (for bisecting what the compositor has to draw). */
test('dom list', async ({ page }) => {
  await page.goto('/?mode=practice&quality=medium&dynres=0');
  await page.waitForFunction(() => (window as unknown as { __apex?: unknown }).__apex !== undefined);
  await page.waitForTimeout(1500);
  await page.evaluate(() => { [...document.querySelectorAll('button')].find((b) => b.textContent === 'Got it')?.click(); });
  await page.evaluate(() => {
    const a = (window as unknown as { __apex: { startWeekend(w: unknown): void; setAutopilot(on: boolean): void; setPaused(p: boolean): void } }).__apex;
    a.startWeekend({ laps: 5, opponents: 19, difficulty: 'medium', grid: 'pole', penalties: 'standard' });
    [...document.querySelectorAll('button')].find((b) => /Soft/.test(b.textContent ?? '') && /Hard/.test(b.textContent ?? ''))?.click();
    a.setAutopilot(true); a.setPaused(false);
  });
  await page.waitForTimeout(12000);
  const list = await page.evaluate(() => Array.from(document.body.children).map((el) => {
    const r = el.getBoundingClientRect(); const cs = getComputedStyle(el);
    return `${el.tagName}#${el.id}.${(el.className as string).toString().slice(0, 40)} ${Math.round(r.width)}x${Math.round(r.height)} display=${cs.display} vis=${cs.visibility} filter=${cs.filter !== 'none'} backdrop=${cs.backdropFilter !== 'none'} kids=${el.children.length}`;
  }));
  console.log(list.join('\n'));
});

import { expect, test, type Page } from '@playwright/test';

interface ApexState { kmh: number; yaw: number; x: number; y: number; gear: number; lap: number; timing: boolean; steps: number }

async function state(page: Page): Promise<ApexState> {
  return page.evaluate(() => {
    const a = (window as unknown as { __apex: { sim: { vehicle: { vx: number; yaw: number; x: number; y: number; gear: number }; timing: { lapNumber: number; timing: boolean }; stepCount: number } } }).__apex;
    const v = a.sim.vehicle;
    return { kmh: v.vx * 3.6, yaw: v.yaw, x: v.x, y: v.y, gear: v.gear, lap: a.sim.timing.lapNumber, timing: a.sim.timing.timing, steps: a.sim.stepCount };
  });
}

async function hold(page: Page, key: string, ms: number) {
  await page.keyboard.down(key);
  await page.waitForTimeout(ms);
  await page.keyboard.up(key);
}

test('boots without errors and drives with the keyboard', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });

  await page.goto('/?mode=practice&quality=medium');
  await page.waitForFunction(() => 'window' in globalThis && (window as unknown as { __apex?: unknown }).__apex !== undefined);
  await expect(page.locator('#game canvas')).toBeVisible();
  await expect(page.locator('.hud-top-left .sub')).toContainText('PARCO REALE');
  await page.evaluate(() => (window as unknown as { __apex: { setPaused(p: boolean): void } }).__apex.setPaused(false));
  await page.locator('body').click({ position: { x: 640, y: 300 } });
  await page.evaluate(() => (window as unknown as { __apex: { setPaused(p: boolean): void } }).__apex.setPaused(false));

  const s0 = await state(page);
  expect(s0.kmh).toBeLessThan(0.5);

  // The simulation advances in real time (fixed steps).
  await page.waitForTimeout(500);
  expect((await state(page)).steps).toBeGreaterThan(s0.steps);

  // Throttle.
  await hold(page, 'KeyW', 3000);
  const s1 = await state(page);
  expect(s1.kmh).toBeGreaterThan(50);
  expect(s1.gear).toBeGreaterThanOrEqual(2);
  await expect(page.locator('#hud-speed')).not.toHaveText('0');

  // Steer left while on throttle: yaw increases (CCW, physics +Z).
  await page.keyboard.down('KeyW');
  await hold(page, 'KeyA', 800);
  await page.keyboard.up('KeyW');
  const s2 = await state(page);
  expect(s2.yaw - s1.yaw).toBeGreaterThan(0.05);

  // Brake.
  await hold(page, 'KeyS', 1200);
  const s3 = await state(page);
  expect(s3.kmh).toBeLessThan(s2.kmh);

  // Telemetry overlay toggle.
  await page.keyboard.press('KeyT');
  await expect(page.locator('#telemetry')).toBeVisible();
  await page.keyboard.press('KeyT');
  await expect(page.locator('#telemetry')).toBeHidden();

  // Assists menu: open with O, apply the Pro preset, change one level, close; settings persist.
  type Win = { __apex: { assists: { abs: string; tractionControl: string; braking: string; autoShift: boolean } } };
  await page.keyboard.press('KeyO');
  await expect(page.locator('#assists-menu')).toBeVisible();
  await page.locator('#assists-menu button[data-preset="pro"]').click();
  expect(await page.evaluate(() => (window as unknown as Win).__apex.assists)).toMatchObject({ abs: 'off', tractionControl: 'off', braking: 'off', autoShift: false });
  await page.locator('#assists-menu button[data-key="tractionControl"][data-level="medium"]').click();
  expect(await page.evaluate(() => (window as unknown as Win).__apex.assists.tractionControl)).toBe('medium');
  await page.keyboard.press('KeyO');
  await expect(page.locator('#assists-menu')).toBeHidden();
  await expect(page.locator('#hud-assists')).toHaveCount(0); // the assist chips are gone; assists live in the O menu
  await page.reload();
  await page.waitForFunction(() => (window as unknown as { __apex?: unknown }).__apex !== undefined);
  expect(await page.evaluate(() => (window as unknown as Win).__apex.assists.tractionControl)).toBe('medium');
  await page.evaluate(() => localStorage.clear());
  await page.evaluate(() => (window as unknown as { __apex: { setPaused(p: boolean): void } }).__apex.setPaused(false));

  // Reset returns to the grid at rest.
  await page.keyboard.press('KeyR');
  await page.waitForTimeout(100);
  const s4 = await state(page);
  expect(Math.abs(s4.kmh)).toBeLessThan(1);
  expect(Math.hypot(s4.x - s0.x, s4.y - s0.y)).toBeLessThan(0.5);

  expect(errors).toEqual([]);
});

test('reports frame timing and draw calls (informational)', async ({ page }) => {
  await page.goto('/?mode=practice&quality=medium');
  await page.waitForFunction(() => (window as unknown as { __apex?: unknown }).__apex !== undefined);
  await page.evaluate(() => (window as unknown as { __apex: { setPaused(p: boolean): void; setAutopilot(on: boolean): void } }).__apex.setAutopilot(true));
  await page.evaluate(() => (window as unknown as { __apex: { setPaused(p: boolean): void } }).__apex.setPaused(false));
  await page.waitForTimeout(3000);
  const perf = await page.evaluate(async () => {
    const times: number[] = [];
    let last = performance.now();
    await new Promise<void>((res) => {
      const f = (t: number) => { times.push(t - last); last = t; if (times.length < 180) requestAnimationFrame(f); else res(); };
      requestAnimationFrame(f);
    });
    times.shift();
    times.sort((a, b) => a - b);
    const st = (window as unknown as { __apex: { rig: { frameStats: { calls: number; triangles: number } } } }).__apex.rig.frameStats;
    const gl = document.createElement('canvas').getContext('webgl2');
    const ext = gl?.getExtension('WEBGL_debug_renderer_info');
    return {
      p50: times[times.length >> 1], p95: times[Math.floor(times.length * 0.95)],
      calls: st.calls, triangles: st.triangles,
      gpu: ext && gl ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : 'unknown',
    };
  });
  console.log(`[perf] headless Edge 1280x720: frame p50 ${perf.p50.toFixed(1)} ms, p95 ${perf.p95.toFixed(1)} ms, draw calls ${perf.calls}, triangles ${perf.triangles}, GPU ${perf.gpu}`);
  const s = await state(page);
  expect(s.kmh).toBeGreaterThan(30); // autopilot is driving
});

test('keeps practice paused through graphics loss until the player resumes', async ({ page }) => {
  await page.goto('/?mode=practice&quality=low');
  await page.waitForFunction(() => '__apex' in window);
  const canvas = page.locator('#game canvas').first();
  const extension = await canvas.evaluateHandle(el =>
    (el as HTMLCanvasElement).getContext('webgl2')?.getExtension('WEBGL_lose_context'));
  await extension.evaluate(ext => {
    if (!ext) throw new Error('WEBGL_lose_context unavailable');
    ext.loseContext();
  });
  const resume = page.locator('[data-pause="resume"]');
  await expect(resume).toBeVisible();
  const stopped = (await state(page)).steps;
  await resume.click();
  await expect(resume).toBeVisible();
  expect((await state(page)).steps).toBe(stopped);
  await extension.evaluate(ext => new Promise<void>(resolve => {
    document.querySelector('#game canvas')!.addEventListener('webglcontextrestored', () => resolve(), { once: true });
    ext!.restoreContext();
  }));
  await expect(resume).toBeVisible();
  expect((await state(page)).steps).toBe(stopped);
  await resume.click();
  await expect.poll(async () => (await state(page)).steps).toBeGreaterThan(stopped);
});

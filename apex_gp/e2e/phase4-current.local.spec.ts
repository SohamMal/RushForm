import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
test.beforeEach(async ({page}) => {
  await page.route('http://127.0.0.1:4179/**', async route => {
    const path = decodeURIComponent(new URL(route.request().url()).pathname);
    const contentType = path.endsWith('.js') ? 'application/javascript' : path.endsWith('.css') ? 'text/css' : path === '/' ? 'text/html' : 'application/octet-stream';
    try { await route.fulfill({body:await readFile(resolve('node_modules/.cache/phase4-current','.'+(path==='/'?'/index.html':path))),contentType}); }
    catch {await route.fulfill({status:404});}
  });
});
import { test, type Page } from '@playwright/test';
import { writeFileSync, mkdirSync } from 'node:fs';

/**
 * Cost of graphics phase 2 (ground AO strips, tree AO blobs, car contact shadows). Not pass/fail.
 *   PERF_AO=1 npx playwright test e2e/perf-ao.spec.ts            (default GPU)
 *   PERF_AO=1 PRESET=low npx playwright test e2e/perf-ao.spec.ts
 * Same conditions as perf-sweep.spec.ts (headless Edge, 1920x1080, no vsync or frame cap, 20-car
 * race, LODs on). One race; the decals are shown and hidden in ABBA order (on off off on ...),
 * so the shared machine's drift and the race's own trend affect both sides equally. Writes perf/ao-<preset>-<gpu>.json.
 */
test.skip(!process.env.PERF_AO, 'set PERF_AO=1 to run the phase 2 cost A/B');
test.setTimeout(15 * 60_000);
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
  frameCpu: { renderMs: number };
  rig: { frameStats: { calls: number }; scene: { traverse(f: (o: { name: string; visible: boolean }) => void): void } };
};
/** Objects to show/hide; TOGGLE=trees measures the tree group instead (phase 3). */
const NAMES = (process.env.TOGGLE ?? 'groundAO,treeAO,contactShadows').split(',');

async function setDecals(page: Page, on: boolean): Promise<number> {
  return page.evaluate(([names, v]) => {
    let n = 0;
    (window as unknown as { __apex: Apex }).__apex.rig.scene.traverse((o) => { if ((names as string[]).includes(o.name)) { o.visible = v as boolean; n++; } });
    return n;
  }, [NAMES, on] as const);
}

async function measure(page: Page, frames = 300) {
  return page.evaluate(async (n) => {
    const a = (window as unknown as { __apex: Apex }).__apex;
    const dt: number[] = [], ren: number[] = [];
    let last = performance.now();
    await new Promise<void>((res) => {
      const f = (t: number) => { dt.push(t - last); last = t; ren.push(a.frameCpu.renderMs); if (dt.length < n) requestAnimationFrame(f); else res(); };
      requestAnimationFrame(f);
    });
    dt.splice(0, 5);
    const q = (arr: number[], p: number) => { const s = arr.slice().sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(s.length * p))]; };
    return { frameP50: q(dt, 0.5), frameP95: q(dt, 0.95), fpsP50: 1000 / q(dt, 0.5), renderMs: ren.reduce((x, y) => x + y, 0) / ren.length, calls: a.rig.frameStats.calls };
  }, frames);
}

test('phase 2 decal cost A/B', async ({ page }) => {
  const preset = process.env.PRESET ?? 'medium';
  await page.goto(`/?mode=practice&quality=${preset}&dynres=0`); // fixed render scale in both arms
  await page.waitForFunction(() => (window as unknown as { __apex?: unknown }).__apex !== undefined);
  await page.waitForTimeout(1500);
  await page.evaluate(() => {
    const a = (window as unknown as { __apex: Apex }).__apex;
    a.startWeekend({ laps: 20, opponents: 19, difficulty: 'medium', grid: 'pole' });
    a.setAutopilot(true); a.setPaused(false);
  });
  await page.waitForFunction(() => (window as unknown as { __apex: Apex }).__apex.race?.phase === 'racing', null, { timeout: 90_000 });
  await page.waitForTimeout(3000);
  const found = await setDecals(page, true);
  const out: { decals: boolean; fpsP50: number; frameP50: number; frameP95: number; renderMs: number; calls: number }[] = [];
  // ABBA order (on off off on, ...), so a steady trend over the race (cars spreading out) cancels.
  for (let i = 0; i < 12; i++) {
    const on = [true, false, false, true][i % 4];
    await setDecals(page, on);
    await page.waitForTimeout(500);
    const s = { decals: on, ...(await measure(page)) };
    out.push(s);
    console.log(`decals ${on ? 'on ' : 'off'} ${s.fpsP50.toFixed(0).padStart(4)} fps  frame p50/p95 ${s.frameP50.toFixed(1)}/${s.frameP95.toFixed(1)} ms  render cpu ${s.renderMs.toFixed(1)} ms  calls ${s.calls}`);
  }
  const med = (on: boolean, k: 'frameP50' | 'renderMs') => { const r = out.filter((s) => s.decals === on).map((s) => s[k]).sort((x, y) => x - y); return (r[(r.length - 1) >> 1] + r[r.length >> 1]) / 2; };
  console.log(`objects found: ${found}/${NAMES.length}; median frame p50 on ${med(true, 'frameP50').toFixed(2)} ms, off ${med(false, 'frameP50').toFixed(2)} ms; median render cpu on ${med(true, 'renderMs').toFixed(2)}, off ${med(false, 'renderMs').toFixed(2)} ms`);
  const gpu = process.env.GPU === 'high' ? 'high' : 'default';
  mkdirSync('perf', { recursive: true });
  writeFileSync(`perf/ao-${preset}-${gpu}${process.env.TOGGLE ? '-' + process.env.TOGGLE.replace(/,/g, '+') : ''}${process.env.TAG ? '-' + process.env.TAG : ''}.json`, JSON.stringify({ date: new Date().toISOString(), preset, viewport: '1920x1080', race: '20 cars, LODs', found, samples: out }, null, 2));
});


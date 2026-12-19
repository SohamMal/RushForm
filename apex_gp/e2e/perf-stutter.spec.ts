import { test } from '@playwright/test';
import { writeFileSync, mkdirSync } from 'node:fs';

/**
 * Frame-spike breakdown (not a pass/fail test). Runs only with PERF_STUTTER=1:
 *   PERF_STUTTER=1 npx playwright test e2e/perf-stutter.spec.ts
 * Same conditions as perf.spec.ts (headless Edge, 1920x1080, no vsync or frame cap), Medium, dynamic
 * resolution off (a scale change resizes render targets and would add its own spikes). Records every
 * frame of a 20-car race: interval, the game's own sim / render / total CPU time, sim steps, JS heap
 * (precise memory info on, so a drop marks a garbage collection), draw calls and triangles (millions). Writes perf/stutter-<label>.json.
 * MODE=practice measures the player's car alone. QUERY adds raw query options, e.g. QUERY='&lod=0'.
 */
test.skip(!process.env.PERF_STUTTER, 'set PERF_STUTTER=1 to run the frame-spike breakdown');
test.setTimeout(10 * 60_000);
test.use({
  viewport: { width: 1920, height: 1080 },
  launchOptions: {
    args: ['--use-angle=d3d11', '--ignore-gpu-blocklist', '--disable-gpu-vsync', '--disable-frame-rate-limit',
      '--enable-precise-memory-info', '--js-flags=--expose-gc'],
  },
});

type Apex = {
  setAutopilot(on: boolean): void; setPaused(p: boolean): void;
  startWeekend(w: { laps: number; opponents: number; difficulty: string; grid: string; penalties: string }): void;
  race: { phase: string; incidents: { current: unknown } } | null;
  frameCpu: { simMs: number; renderMs: number; totalMs: number; steps: number };
  rig: { frameStats: { calls: number; triangles: number } };
};

test('frame-spike breakdown', async ({ page }) => {
  const mode = process.env.MODE ?? 'race';
  const frames = Number(process.env.FRAMES ?? 1500);
  await page.goto(`/?mode=practice&quality=medium&dynres=0${process.env.QUERY ?? ''}`);
  await page.waitForFunction(() => (window as unknown as { __apex?: unknown }).__apex !== undefined);
  await page.waitForTimeout(1500);
  // The first-run help modal pauses the game until dismissed.
  await page.evaluate(() => { [...document.querySelectorAll('button')].find((b) => b.textContent === 'Got it')?.click(); });
  await page.evaluate((m) => {
    const a = (window as unknown as { __apex: Apex }).__apex;
    if (m === 'race') a.startWeekend({ laps: 5, opponents: 19, difficulty: 'medium', grid: 'pole', penalties: 'standard' });
    // Brianza Park asks for the opening slick first; choose the usual Soft to Hard.
    [...document.querySelectorAll('button')].find((b) => /Soft → Hard/.test(b.textContent ?? ''))?.click();
    a.setAutopilot(true); a.setPaused(false);
  }, mode);
  if (mode === 'race') await page.waitForFunction(() => (window as unknown as { __apex: Apex }).__apex.race?.phase === 'racing', null, { timeout: 90_000 });
  await page.waitForTimeout(3000);

  const rows = await page.evaluate(async (n) => {
    const a = (window as unknown as { __apex: Apex }).__apex;
    const mem = () => (performance as unknown as { memory?: { usedJSHeapSize: number } }).memory?.usedJSHeapSize ?? 0;
    const out: number[][] = [];
    let last = performance.now();
    await new Promise<void>((res) => {
      const f = (t: number) => {
        const c = a.frameCpu;
        out.push([t - last, c.simMs, c.renderMs, c.totalMs, c.steps, mem() / 1048576, a.rig.frameStats.calls, a.rig.frameStats.triangles / 1e6, a.race?.incidents.current ? 1 : 0]);
        last = t;
        if (out.length < n) requestAnimationFrame(f); else res();
      };
      requestAnimationFrame(f);
    });
    return out.slice(5);
  }, frames);

  const q = (arr: number[], p: number) => { const s = arr.slice().sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(s.length * p))]; };
  const dts = rows.map((r) => r[0]);
  const p50 = q(dts, 0.5), p95 = q(dts, 0.95);
  const spikeAt = Math.max(25, p50 * 1.6);
  // A frame follows a GC when the heap fell by > 1 MB since the previous frame.
  const gcAt = new Set(rows.map((r, i) => (i > 0 && rows[i - 1][5] - r[5] > 1 ? i : -1)).filter((i) => i >= 0));
  // A long interval i is caused by the work of the frame before it (that frame's work delays the next
  // tick), so each interval is paired with the previous row's CPU times. Both rows' steps are kept:
  // a slow frame makes the next frame catch up with extra sim steps.
  const spikes = rows.map((r, i) => {
    const p = rows[Math.max(0, i - 1)];
    return { i, dt: r[0], sim: p[1], render: p[2], total: p[3], steps: p[4], nextSteps: r[4], heap: r[5], gc: gcAt.has(i) || gcAt.has(i - 1) || gcAt.has(i + 1) };
  }).filter((s) => s.i > 0 && s.dt > spikeAt);
  const avg = (k: 'sim' | 'render' | 'total' | 'steps', list: { [key: string]: number | boolean }[]) => list.reduce((x, s) => x + (s[k] as number), 0) / Math.max(1, list.length);
  const all = rows.map((r) => ({ sim: r[1], render: r[2], total: r[3], steps: r[4] }));
  const summary = {
    frames: rows.length, p50, p95, p99: q(dts, 0.99), spikeAt, spikes: spikes.length,
    spikesNearGc: spikes.filter((s) => s.gc).length, gcs: gcAt.size,
    meanAll: { sim: avg('sim', all), render: avg('render', all), total: avg('total', all), steps: avg('steps', all) },
    meanSpikes: { sim: avg('sim', spikes), render: avg('render', spikes), total: avg('total', spikes), steps: avg('steps', spikes) },
    // Spikes whose own CPU work explains most of the interval vs spikes spent outside the measured CPU.
    cpuBound: spikes.filter((s) => s.total > 0.6 * s.dt).length,
    heapMb: [Math.min(...rows.map((r) => r[5])), Math.max(...rows.map((r) => r[5]))],
  };
  console.log(JSON.stringify(summary, null, 1));
  const label = process.env.LABEL ?? mode;
  mkdirSync('perf', { recursive: true });
  writeFileSync(`perf/stutter-${label}.json`, JSON.stringify({ date: new Date().toISOString(), mode, query: process.env.QUERY ?? '', summary, spikes, rows }, null, 1));
});

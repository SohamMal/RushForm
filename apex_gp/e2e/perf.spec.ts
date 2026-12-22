import { test, type Page } from '@playwright/test';
import { writeFileSync, mkdirSync } from 'node:fs';

/**
 * M2 performance profile (not a pass/fail test). Runs only with PERF=1:
 *   PERF=1 npx playwright test e2e/perf.spec.ts          (default GPU choice)
 *   PERF=1 GPU=high npx playwright test e2e/perf.spec.ts (ask for the discrete GPU)
 * Headless Edge, production build, 1920x1080, frame-rate limit and vsync off so frame times show the
 * real cost rather than a 60 FPS cap. For each preset: practice (player on autopilot), a 10-car and
 * a 20-car race (player on pole, autopilot), sampled once the race is running. Races run twice in
 * the same build: opponents on the full model (?lod=0) and with levels of detail, a matched pair.
 * Writes perf/profile-<gpu>.json and prints a table.
 */
test.skip(!process.env.PERF, 'set PERF=1 to run the performance profile');
test.setTimeout(15 * 60_000);
test.use({
  viewport: { width: 1920, height: 1080 },
  launchOptions: {
    args: ['--use-angle=d3d11', '--ignore-gpu-blocklist', '--disable-gpu-vsync', '--disable-frame-rate-limit',
      ...(process.env.GPU === 'high' ? ['--force_high_performance_gpu'] : [])],
  },
});

interface Sample { preset: string; scene: string; fpsP50: number; frameP50: number; frameP95: number; frameP99: number; cpuTotal: number; cpuSim: number; cpuRender: number; calls: number; triangles: number; textures: number; geometries: number; gpu: string }

type Apex = {
  setAutopilot(on: boolean): void; setPaused(p: boolean): void;
  startWeekend(w: { laps: number; opponents: number; difficulty: string; grid: string; penalties: string }): void;
  race: { phase: string } | null;
  frameCpu: { simMs: number; renderMs: number; totalMs: number };
  rig: { frameStats: { calls: number; triangles: number; textures: number; geometries: number } };
};

async function measure(page: Page, frames = 400) {
  return page.evaluate(async (n) => {
    const a = (window as unknown as { __apex: Apex }).__apex;
    const dt: number[] = [], cpu: number[] = [], sim: number[] = [], ren: number[] = [], calls: number[] = [], tris: number[] = [];
    let last = performance.now();
    await new Promise<void>((res) => {
      const f = (t: number) => {
        dt.push(t - last); last = t;
        cpu.push(a.frameCpu.totalMs); sim.push(a.frameCpu.simMs); ren.push(a.frameCpu.renderMs);
        calls.push(a.rig.frameStats.calls); tris.push(a.rig.frameStats.triangles);
        if (dt.length < n) requestAnimationFrame(f); else res();
      };
      requestAnimationFrame(f);
    });
    dt.splice(0, 5);
    const q = (arr: number[], p: number) => { const s = arr.slice().sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(s.length * p))]; };
    const mean = (arr: number[]) => arr.reduce((x, y) => x + y, 0) / arr.length;
    const gl = document.createElement('canvas').getContext('webgl2');
    const ext = gl?.getExtension('WEBGL_debug_renderer_info');
    return {
      frameP50: q(dt, 0.5), frameP95: q(dt, 0.95), frameP99: q(dt, 0.99), fpsP50: 1000 / q(dt, 0.5),
      cpuTotal: mean(cpu), cpuSim: mean(sim), cpuRender: mean(ren), calls: q(calls, 0.5), triangles: q(tris, 0.5),
      textures: a.rig.frameStats.textures, geometries: a.rig.frameStats.geometries,
      gpu: ext && gl ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : 'unknown',
    };
  }, frames);
}

async function boot(page: Page, preset: string, lod = true) {
  await page.goto(`/?mode=practice&quality=${preset}${lod ? '' : '&lod=0'}`);
  await page.waitForFunction(() => (window as unknown as { __apex?: unknown }).__apex !== undefined);
  // The first-run help modal pauses the game until dismissed.
  await page.evaluate(() => { [...document.querySelectorAll('button')].find((b) => b.textContent === 'Got it')?.click(); });
  await page.evaluate(() => { const a = (window as unknown as { __apex: Apex }).__apex; a.setAutopilot(true); a.setPaused(false); });
}

test('M2 performance profile', async ({ page }) => {
  const out: Sample[] = [];
  for (const preset of ['low', 'medium', 'high']) for (const lod of [false, true]) {
    await boot(page, preset, lod);
    await page.waitForTimeout(4000);
    if (lod) out.push({ preset, scene: 'practice', ...(await measure(page)) });
    for (const opponents of [9, 19]) {
      await page.evaluate((n) => {
        const a = (window as unknown as { __apex: Apex }).__apex;
        a.startWeekend({ laps: 3, opponents: n, difficulty: 'medium', grid: 'pole', penalties: 'standard' });
        // Brianza Park asks for the opening slick first; choose the usual Soft to Hard.
        [...document.querySelectorAll('button')].find((b) => /Soft → Hard/.test(b.textContent ?? ''))?.click();
        a.setAutopilot(true); a.setPaused(false);
      }, opponents);
      // Lights go out ~9 s in; sample with the field running down to turn 1.
      await page.waitForFunction(() => (window as unknown as { __apex: Apex }).__apex.race?.phase === 'racing', null, { timeout: 60_000 });
      await page.waitForTimeout(3000);
      out.push({ preset, scene: `race ${opponents + 1}${lod ? ' LOD' : ' full'}`, ...(await measure(page)) });
    }
  }
  const gpu = process.env.GPU === 'high' ? 'high' : 'default';
  mkdirSync('perf', { recursive: true });
  writeFileSync(`perf/profile-${gpu}.json`, JSON.stringify({ date: new Date().toISOString(), viewport: '1920x1080', samples: out }, null, 2));
  console.log(`\n[perf] GPU: ${out[0].gpu}`);
  console.log('preset  scene          fps(p50) frame p50/p95/p99 ms   cpu total/sim/render ms   calls  triangles');
  for (const s of out) {
    console.log(`${s.preset.padEnd(7)} ${s.scene.padEnd(14)} ${s.fpsP50.toFixed(0).padStart(6)}   ${s.frameP50.toFixed(1)}/${s.frameP95.toFixed(1)}/${s.frameP99.toFixed(1)}`.padEnd(52)
      + `${s.cpuTotal.toFixed(1)}/${s.cpuSim.toFixed(1)}/${s.cpuRender.toFixed(1)}`.padEnd(26) + `${String(s.calls).padStart(5)}  ${(s.triangles / 1e6).toFixed(2)}M`);
  }
});

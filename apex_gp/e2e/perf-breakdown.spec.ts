import { test, type Page } from '@playwright/test';
import { writeFileSync, mkdirSync } from 'node:fs';

/**
 * Render cost breakdown (not pass/fail). Runs only with PERF_BREAKDOWN=1:
 *   PERF_BREAKDOWN=1 MODE=list npx playwright test e2e/perf-breakdown.spec.ts   (what is in the scene)
 *   PERF_BREAKDOWN=1 npx playwright test e2e/perf-breakdown.spec.ts             (cost of each group)
 * Headless Edge, 1920x1080, no vsync or frame cap, Medium, dynamic resolution off, a 20-car race. Each
 * group of scene objects is hidden and shown in ABBA order (on off off on) inside one race, so machine
 * drift and the race's own trend hit both sides equally. Reports the change in frame time, render CPU
 * time and draw calls when the group is hidden. BREAKDOWN_GROUPS='a,b|c' lists groups to test, '|' separates
 * groups, ',' joins object names hidden together. Writes perf/breakdown-<label>.json.
 */
test.skip(!process.env.PERF_BREAKDOWN, 'set PERF_BREAKDOWN=1 to run the render cost breakdown');
test.setTimeout(25 * 60_000);
test.use({
  viewport: { width: 1920, height: 1080 },
  launchOptions: { args: ['--use-angle=d3d11', '--ignore-gpu-blocklist', '--disable-gpu-vsync', '--disable-frame-rate-limit'] },
});

interface Obj { name: string; visible: boolean; children: Obj[]; isMesh?: boolean; count?: number; geometry?: { index?: { count: number } | null; attributes: { position: { count: number } } }; traverse(f: (o: Obj) => void): void; parent: Obj | null; type: string }
type Apex = {
  setAutopilot(on: boolean): void; setPaused(p: boolean): void;
  startWeekend(w: Record<string, unknown>): void;
  race: { phase: string } | null;
  frameCpu: { renderMs: number };
  rig: { frameStats: { calls: number; triangles: number }; scene: Obj };
};

async function boot(page: Page) {
  await page.goto('/?mode=practice&quality=medium&dynres=0');
  await page.waitForFunction(() => (window as unknown as { __apex?: unknown }).__apex !== undefined);
  await page.waitForTimeout(1500);
  await page.evaluate(() => { [...document.querySelectorAll('button')].find((b) => b.textContent === 'Got it')?.click(); });
  await page.evaluate(() => {
    const a = (window as unknown as { __apex: Apex }).__apex;
    a.startWeekend({ laps: 5, opponents: 19, difficulty: 'medium', grid: 'pole', penalties: 'standard' });
    [...document.querySelectorAll('button')].find((b) => /Soft → Hard/.test(b.textContent ?? ''))?.click();
    a.setAutopilot(true); a.setPaused(false);
  });
  await page.waitForFunction(() => (window as unknown as { __apex: Apex }).__apex.race?.phase === 'racing', null, { timeout: 90_000 });
  await page.waitForTimeout(3000);
}

/** Top-level groups of the scene (two levels), with how much each holds. */
async function list(page: Page) {
  return page.evaluate(() => {
    const scene = (window as unknown as { __apex: Apex }).__apex.rig.scene;
    const stat = (o: Obj) => {
      let meshes = 0, tris = 0, instances = 0;
      o.traverse((c) => {
        if (c.isMesh) {
          meshes++;
          const t = (c.geometry?.index ? c.geometry.index.count : c.geometry?.attributes.position.count ?? 0) / 3;
          const n = c.count ?? 1; // InstancedMesh
          tris += t * n; if (c.count !== undefined) instances += c.count;
        }
      });
      return { meshes, tris: Math.round(tris), instances };
    };
    const rows: { path: string; type: string; visible: boolean; meshes: number; tris: number; instances: number }[] = [];
    for (const c of scene.children) {
      rows.push({ path: c.name || `(${c.type})`, type: c.type, visible: c.visible, ...stat(c) });
      for (const g of c.children) if (g.children.length || g.isMesh) rows.push({ path: (c.name || `(${c.type})`) + ' > ' + (g.name || `(${g.type})`), type: g.type, visible: g.visible, ...stat(g) });
    }
    return rows;
  });
}

async function setHidden(page: Page, names: string[], hidden: boolean): Promise<number> {
  return page.evaluate(([ns, h]) => {
    let n = 0;
    const scene = (window as unknown as { __apex: Apex }).__apex.rig.scene;
    const list = ns as string[];
    // Unnamed top-level groups with hundreds of meshes are the track (it contains 'trees'), the AI cars (each has a
    // 'shadow_proxy') and the player's car (neither). '@track', '@aicars', '@player'; '@shadows' is the sun's shadow casting.
    const kinds = ['@track', '@aicars', '@player'].filter((k) => list.includes(k));
    if (kinds.length) for (const c of scene.children) {
      let meshes = 0, hasTrees = false, hasProxy = false;
      c.traverse((o) => { if (o.isMesh) meshes++; if (o.name === 'trees') hasTrees = true; if (o.name === 'shadow_proxy') hasProxy = true; });
      if (c.type !== 'Group' || c.name || meshes < 90) continue;
      const kind = hasTrees ? '@track' : hasProxy ? '@aicars' : '@player';
      if (kinds.includes(kind)) { c.visible = !h; n++; }
    }
    scene.traverse((o) => {
      if (list.includes(o.name)) { o.visible = !h; n++; }
      if (list.includes('@shadows') && o.type === 'DirectionalLight') { (o as unknown as { castShadow: boolean }).castShadow = !h; n++; }
    });
    return n;
  }, [names, hidden] as const);
}

async function measure(page: Page, frames = 240) {
  return page.evaluate(async (n) => {
    const a = (window as unknown as { __apex: Apex }).__apex;
    const dt: number[] = [], ren: number[] = [];
    let last = performance.now();
    await new Promise<void>((res) => {
      const f = (t: number) => { dt.push(t - last); last = t; ren.push(a.frameCpu.renderMs); if (dt.length < n) requestAnimationFrame(f); else res(); };
      requestAnimationFrame(f);
    });
    dt.splice(0, 5);
    const mean = (x: number[]) => x.reduce((p, q) => p + q, 0) / x.length;
    return { frameMean: mean(dt), renderMs: mean(ren), calls: a.rig.frameStats.calls, tris: a.rig.frameStats.triangles };
  }, frames);
}

test('render breakdown', async ({ page }) => {
  await boot(page);
  if (process.env.MODE === 'list') {
    const rows = await list(page);
    mkdirSync('perf', { recursive: true });
    writeFileSync('perf/breakdown-list.json', JSON.stringify(rows, null, 1));
    for (const r of rows) console.log(`${r.path.padEnd(60)} ${r.type.padEnd(14)} vis ${r.visible ? 1 : 0}  meshes ${String(r.meshes).padStart(5)}  tris ${String(r.tris).padStart(9)}  inst ${r.instances}`);
    const s = await page.evaluate(() => (window as unknown as { __apex: Apex }).__apex.rig.frameStats);
    console.log('frame stats', JSON.stringify(s));
    return;
  }
  const groups = (process.env.BREAKDOWN_GROUPS ?? '').split('|').filter(Boolean).map((g) => g.split(','));
  const results: unknown[] = [];
  for (const names of groups) {
    const on: Awaited<ReturnType<typeof measure>>[] = [], off: Awaited<ReturnType<typeof measure>>[] = [];
    let found = 0;
    for (const arm of [true, false, false, true, true, false, false, true]) { // ABBA ABBA
      found = await setHidden(page, names, !arm);
      (arm ? on : off).push(await measure(page));
    }
    await setHidden(page, names, false);
    const avg = (xs: typeof on, k: 'frameMean' | 'renderMs' | 'calls' | 'tris') => xs.reduce((p, q) => p + q[k], 0) / xs.length;
    const row = {
      group: names.join('+'), found,
      frameOn: avg(on, 'frameMean'), frameOff: avg(off, 'frameMean'), renderOn: avg(on, 'renderMs'), renderOff: avg(off, 'renderMs'),
      callsOn: avg(on, 'calls'), callsOff: avg(off, 'calls'), trisOn: avg(on, 'tris'), trisOff: avg(off, 'tris'),
    };
    results.push(row);
    console.log(`${row.group.padEnd(40)} found ${String(found).padStart(3)}  frame ${row.frameOn.toFixed(2)} -> ${row.frameOff.toFixed(2)} ms (${(row.frameOn - row.frameOff).toFixed(2)})  render cpu ${row.renderOn.toFixed(2)} -> ${row.renderOff.toFixed(2)}  calls ${row.callsOn.toFixed(0)} -> ${row.callsOff.toFixed(0)}  tris ${(row.trisOn / 1e6).toFixed(2)}M -> ${(row.trisOff / 1e6).toFixed(2)}M`);
  }
  mkdirSync('perf', { recursive: true });
  writeFileSync(`perf/breakdown-${process.env.LABEL ?? 'run'}.json`, JSON.stringify({ date: new Date().toISOString(), results }, null, 2));
});

import { test, type Page } from '@playwright/test';
import { writeFileSync, mkdirSync } from 'node:fs';

/**
 * Cost of the pit crew (not pass/fail). PERF_CREW=1 npx playwright test e2e/perf-crew.spec.ts
 * A 20-car race, the player's car driven (by the pit guidance) to the middle of a stop and frozen there, the camera beside the box.
 * The crew is hidden and shown in ABBA order (on off off on, 240 frames each) and the frame time, render CPU time and draw calls are
 * compared. A second figure times building the crew's instances, which happens ~30 times a second while a stop is running.
 */
test.skip(!process.env.PERF_CREW, 'set PERF_CREW=1 to measure the pit crew');
test.setTimeout(10 * 60_000);
test.use({
  viewport: { width: 1920, height: 1080 },
  launchOptions: { args: ['--use-angle=d3d11', '--ignore-gpu-blocklist', '--disable-gpu-vsync', '--disable-frame-rate-limit'] },
});

type Apex = {
  setPaused(p: boolean): void;
  startWeekend(w: Record<string, unknown>): void;
  lookFrom(pos: number[], target: number[]): void;
  race: Record<string, any> | null; // eslint-disable-line @typescript-eslint/no-explicit-any
  crew: Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
  frameCpu: { renderMs: number };
  rig: { frameStats: { calls: number; triangles: number }; scene: { getObjectByName(n: string): { visible: boolean } | undefined } };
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
  });
  await page.waitForFunction(() => (window as unknown as { __apex: Apex }).__apex.race?.phase !== undefined, null, { timeout: 60_000 });
  // Freeze the game, run the race by hand past the start, put the player on the pit entry road and run to the middle of the stop.
  await page.evaluate(() => {
    const a = (window as unknown as { __apex: Apex }).__apex, r = a.race!;
    a.setPaused(true);
    const idle = { steer: 0, throttle: 0, brake: 0, shiftUp: false, shiftDown: false };
    for (let i = 0; i < 500 * 14; i++) r.step(idle);
    const p = r.player, pit = p.sim.track.pit, T = p.sim.track, L = T.length;
    const d = pit.def.entryS + 40;
    p.sim.placeAt(((d % L) + L) % L, -pit.pathRight(d), false);
    let n = 0;
    while (p.stint.phase !== 'Changing tyres' && n++ < 500 * 60) r.step(idle);
    while (p.stint.serviceFraction < 0.5 && n++ < 500 * 80) r.step(idle);
    const s = ((pit.boxS(p.stint.box) % L) + L) % L;
    const c = T.poseAt(s, -pit.workRight), cam = T.poseAt((s - 5 + L) % L, -pit.workRight + 6.5);
    a.lookFrom([cam.x, 2.2, -cam.y], [c.x, 0.8, -c.y]);
    // The pause menu covers the view in a screenshot, not in the render; nothing to do.
  });
  await page.waitForTimeout(2000);
}

async function block(page: Page, crewOn: boolean) {
  return page.evaluate(async ({ crewOn, frames }) => {
    const a = (window as unknown as { __apex: Apex }).__apex;
    const root = a.rig.scene.getObjectByName('pit-box')! as { visible: boolean };
    Object.defineProperty(root, 'visible', { configurable: true, get: () => crewOn, set: () => undefined });
    const dts: number[] = [], render: number[] = [], calls: number[] = [];
    let last = performance.now();
    for (let i = 0; i < frames; i++) {
      await new Promise<void>((res) => requestAnimationFrame(() => res()));
      const now = performance.now();
      if (i > 20) { dts.push(now - last); render.push(a.frameCpu.renderMs); calls.push(a.rig.frameStats.calls); }
      last = now;
    }
    const mean = (v: number[]) => v.reduce((x, y) => x + y, 0) / v.length;
    return { frame: mean(dts), render: mean(render), calls: mean(calls) };
  }, { crewOn, frames: 260 });
}

test('pit crew cost', async ({ page }) => {
  await boot(page);
  const order = [true, false, false, true, true, false, false, true];
  const rows: { on: boolean; frame: number; render: number; calls: number }[] = [];
  for (const on of order) rows.push({ on, ...(await block(page, on)) });
  const avg = (on: boolean, k: 'frame' | 'render' | 'calls') => {
    const v = rows.filter((r) => r.on === on).map((r) => r[k]);
    return v.reduce((x, y) => x + y, 0) / v.length;
  };
  const build = await page.evaluate(() => {
    const a = (window as unknown as { __apex: Apex }).__apex, r = a.race!, c = a.crew;
    const job = { car: r.player, box: r.player.sim.track.pit.boxS(r.player.stint.box), progress: 0.5, working: true, sign: 'up' };
    const t0 = performance.now();
    const N = 2000;
    for (let i = 0; i < N; i++) { c.nb = c.nh = c.nw = 0; job.progress = 0.2 + (i % 50) / 100; c.build(job); }
    return { perBuildMs: (performance.now() - t0) / N, instances: c.nb + c.nh + c.nw };
  });
  const out = {
    frameOn: avg(true, 'frame'), frameOff: avg(false, 'frame'), renderOn: avg(true, 'render'), renderOff: avg(false, 'render'),
    callsOn: avg(true, 'calls'), callsOff: avg(false, 'calls'), ...build, rows,
  };
  mkdirSync('perf', { recursive: true });
  writeFileSync(`perf/crew-${process.env.LABEL ?? 'run'}.json`, JSON.stringify(out, null, 1));
  console.log(`crew on/off  frame ${out.frameOn.toFixed(2)} / ${out.frameOff.toFixed(2)} ms   render cpu ${out.renderOn.toFixed(2)} / ${out.renderOff.toFixed(2)} ms   calls ${out.callsOn.toFixed(0)} / ${out.callsOff.toFixed(0)}   build ${out.perBuildMs.toFixed(3)} ms x ${out.instances} instances`);
});

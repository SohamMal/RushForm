/* eslint-disable @typescript-eslint/no-explicit-any -- page.evaluate bodies reach into window.__apex, which is untyped here */
import type { Page } from '@playwright/test';

/**
 * Shared helpers of the render performance specs: boot a Medium race or practice session, patch a GPU timer
 * (EXT_disjoint_timer_query_webgl2) around rig.render, and measure windows of frames. Test code only.
 */
export async function boot(page: Page, query: string, mode: string) {
  await page.goto(`/?mode=practice&quality=medium&dynres=0${query}`);
  await page.waitForFunction(() => (window as any).__apex !== undefined);
  await page.waitForTimeout(1500);
  await page.evaluate(() => { [...document.querySelectorAll('button')].find((b) => b.textContent === 'Got it')?.click(); });
  await page.evaluate((m) => {
    const a = (window as any).__apex;
    if (m === 'race') a.startWeekend({ laps: 8, opponents: 19, difficulty: 'medium', grid: 'pole', penalties: 'standard' });
    [...document.querySelectorAll('button')].find((b) => /Soft/.test(b.textContent ?? '') && /Hard/.test(b.textContent ?? ''))?.click();
    a.setAutopilot(true); a.setPaused(false);
  }, mode);
  if (mode === 'race') await page.waitForFunction(() => (window as any).__apex.race?.phase === 'racing', null, { timeout: 90_000 });
  await page.waitForTimeout(3000);
  // GPU timer around rig.render, and the toggle registry.
  await page.evaluate(() => {
    const w = window as any; const a = w.__apex; const rig = a.rig; const gl = rig.renderer.getContext();
    const ext = gl.getExtension('EXT_disjoint_timer_query_webgl2');
    w.__gpu = [] as number[]; const pending: any[] = [];
    const orig = rig.render.bind(rig);
    rig.render = (...args: unknown[]) => {
      if (!ext) { orig(...args); return; }
      const q = gl.createQuery(); gl.beginQuery(ext.TIME_ELAPSED_EXT, q); orig(...args); gl.endQuery(ext.TIME_ELAPSED_EXT); pending.push(q);
      while (pending.length && gl.getQueryParameter(pending[0], gl.QUERY_RESULT_AVAILABLE)) {
        const q0 = pending.shift(); if (!gl.getParameter(ext.GPU_DISJOINT_EXT)) w.__gpu.push(gl.getQueryParameter(q0, gl.QUERY_RESULT) / 1e6); gl.deleteQuery(q0);
      }
    };
    const named = (names: string[]) => { const out: any[] = []; rig.scene.traverse((o: any) => { if (names.includes(o.name)) out.push(o); }); return out; };
    const setVis = (names: string[]) => (on: boolean) => { for (const o of named(names)) o.visible = on; };
    const cars = () => rig.scene.children.filter((c: any) => c.type === 'Group' && c.name === '' && c.children.length === 6);
    const aiCars = () => { const cam = rig.camera.position; const cs = cars(); let best: any = null, bd = 1e12; const p = new (cam.constructor as any)();
      for (const c of cs) { c.getWorldPosition(p); const d = p.distanceToSquared(cam); if (d < bd) { bd = d; best = c; } } return cs.filter((c: any) => c !== best); };
    const pass = (i: number) => (on: boolean) => { rig.composer.passes[i].enabled = on; };
    const world = () => rig.scene.children.filter((c: any) => (c.type === 'Group' || c.type === 'Mesh') && c !== rig.sky && !cars().includes(c) && !['lobby', 'car-effects', 'racing-line'].includes(c.name) && c.name !== 'Race control car' && c.name !== 'Incident scene' && c.name !== 'pit-box' && c.name !== 'contactShadows');
    const reg: Record<string, (on: boolean) => void> = {
      'shadow pass (map update)': (on) => { rig.renderer.shadowMap.autoUpdate = on; },
      sky: (on) => { rig.sky.visible = on; },
      'trees + skyline + banks': setVis(['trees', 'forest-skyline', 'Parco Reale wooded banks']),
      'crowd + flags': setVis(['crowd', 'crowdFlags', 'crowdFlagPoles']),
      'grandstands + backdrop + banners + terraces': setVis(['grandstands', 'standBackdrop', 'standBanners', 'spectatorTerraces']),
      'trackside group': setVis(['trackside']),
      'verge + paved runoff': setVis(['verge', 'pavedRunoff']),
      'ground AO + tree AO + contact shadows': setVis(['groundAO', 'treeAO', 'contactShadows']),
      'track wear + skid marks': setVis(['track-wear', 'skid-marks']),
      'pit lane + pit box': setVis(['pit-lane', 'pit-box']),
      'other cars (all but nearest)': (on) => { for (const c of aiCars()) c.visible = on; },
      'tyre smoke + sparks': (on) => { a.effects.group.visible = on; },
      'racing line': setVis(['racing-line']),
      'post: motion blur': pass(1), 'post: heat haze': pass(2), 'post: bloom': pass(3), 'post: colour grade': pass(5), 'post: FXAA': pass(6),
      'all world geometry (track+scenery)': (on) => { for (const c of world()) c.visible = on; },
      'HUD and DOM overlays': (on) => { for (const el of Array.from(document.body.children) as HTMLElement[]) if (el.tagName !== 'CANVAS' && !el.contains(rig.renderer.domElement) && el.tagName !== 'SCRIPT') { el.style.display = on ? '' : 'none'; } },
    };
    w.__tog = reg;
  });
}

export async function window_(page: Page, frames: number, settle = 40) {
  return page.evaluate(async ([n, settle]) => {
    const w = window as any; const a = w.__apex;
    // settle: a few frames after the toggle so shader/state changes are out of the sample
    await new Promise<void>((res) => { let k = 0; const f = () => { if (++k < settle) requestAnimationFrame(f); else res(); }; requestAnimationFrame(f); });
    w.__gpu.length = 0;
    const dt: number[] = [], ren: number[] = [], sim: number[] = [], tot: number[] = [];
    let last = performance.now();
    await new Promise<void>((res) => {
      const f = (t: number) => { dt.push(t - last); last = t; ren.push(a.frameCpu.renderMs); sim.push(a.frameCpu.simMs); tot.push(a.frameCpu.totalMs); if (dt.length < n) requestAnimationFrame(f); else res(); };
      requestAnimationFrame(f);
    });
    await new Promise<void>((res) => { let k = 0; const f = () => { if (++k < 8) requestAnimationFrame(f); else res(); }; requestAnimationFrame(f); }); // let GPU queries land
    const q = (arr: number[], p: number) => { const s = arr.slice(1).sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(s.length * p))]; };
    const mean = (arr: number[]) => arr.reduce((x, y) => x + y, 0) / Math.max(1, arr.length);
    return { dtP50: q(dt, 0.5), dtP95: q(dt, 0.95), render: mean(ren), sim: mean(sim), total: mean(tot), gpu: mean(w.__gpu), gpuN: w.__gpu.length, calls: a.rig.frameStats.calls, tris: a.rig.frameStats.triangles / 1e6 };
  }, [frames, settle] as const);
}

export const med = (v: number[]) => { const s = v.slice().sort((x, y) => x - y); return s[Math.floor(s.length / 2)]; };
export type W = Awaited<ReturnType<typeof window_>>;


/* eslint-disable @typescript-eslint/no-explicit-any -- page.evaluate bodies reach into window.__apex, which is untyped here */
import { test } from '@playwright/test';
import { writeFileSync, mkdirSync } from 'node:fs';

/**
 * Hitch hunt (not pass/fail). PERF_HITCH=1 [PROF=1 for an unminified build, so function names are readable]
 *   PERF_HITCH=1 PROF=1 LABEL=x npx playwright test e2e/perf-hitch.spec.ts
 * From page load to ~14 s after the race starts it records: every rAF interval with a timestamp, long-animation-frame
 * and long-task entries (with script attribution), a CDP CPU profile (250 us sampling), and the game's own phase
 * events. Then it prints every frame over 60 ms with the top self-time functions inside that frame. Writes perf/hitch-<label>.json.
 * MODE=practice for the player alone; QUERY adds raw query options; VSYNC=1 keeps the browser's normal 60 Hz frame pacing
 * (the default harness removes the frame limit, which lets the GPU queue grow deep; see the report); STYLE / HIDE_DOM are bisect experiments.
 */
test.skip(!process.env.PERF_HITCH, 'set PERF_HITCH=1');
test.setTimeout(5 * 60_000);
test.use({
  viewport: { width: 1920, height: 1080 },
  launchOptions: { args: ['--use-angle=d3d11', '--ignore-gpu-blocklist', '--enable-precise-memory-info', ...(process.env.VSYNC ? [] : ['--disable-gpu-vsync', '--disable-frame-rate-limit'])] },
});

test('hitch hunt', async ({ page }) => {
  const mode = process.env.MODE ?? 'race';
  await page.addInitScript(() => {
    const w = window as any; const process_diff = true; w.__loaf = []; w.__lt = []; w.__ev = []; w.__frames = [];
    try { new PerformanceObserver((l) => { for (const e of l.getEntries() as any[]) w.__loaf.push({ start: e.startTime, dur: e.duration, block: e.blockingDuration, render: e.renderStart, style: e.styleAndLayoutStart, scripts: (e.scripts ?? []).map((s: any) => ({ src: s.sourceURL?.split('/').pop(), fn: s.sourceFunctionName, inv: s.invoker, type: s.invokerType, dur: s.duration, forced: s.forcedStyleAndLayoutDuration, pause: s.pauseDuration, char: s.sourceCharPosition })) }); }).observe({ type: 'long-animation-frame', buffered: true }); } catch { /* unsupported */ }
    try { new PerformanceObserver((l) => { for (const e of l.getEntries()) w.__lt.push({ start: e.startTime, dur: e.duration }); }).observe({ type: 'longtask', buffered: true }); } catch { /* unsupported */ }
    let last = performance.now(); let seen = new Set<string>(); w.__new = [];
    const f = (t: number) => {
      const aa = w.__apex; if (aa) { const pl = aa.renderer.info.programs; if (pl && pl.length !== (w.__pn ?? 0)) { const keys = pl.map((q: any) => q.cacheKey); const old = new Set(w.__pk ?? []); w.__pnew = (w.__pnew ?? []); w.__pnew.push([t, pl.length, pl.filter((q: any) => !old.has(q.cacheKey)).map((q: any) => `${q.name}#${q.id} ${String(q.cacheKey).slice(0, 220)}`)]); w.__pn = pl.length; w.__pk = keys; } }
      if (aa && process_diff) { const cur = new Set<string>(); const born: string[] = []; aa.rig.scene.traverseVisible((o: any) => { cur.add(o.uuid); if (!seen.has(o.uuid) && o.isMesh) born.push(`${o.name || o.type}|${o.material?.type ?? ''}|${o.isInstancedMesh ? 'inst' : ''}|${o.isSkinnedMesh ? 'skin' : ''}`); }); if (born.length && seen.size) w.__new.push([t, born.length, [...new Set(born)].slice(0, 12)]); seen = cur; }
 const a = w.__apex; w.__frames.push([t, t - last, a ? a.renderer.info.programs?.length ?? -1 : -1, a?.race?.phase ?? '']); last = t; requestAnimationFrame(f); };
    requestAnimationFrame(f);
  });
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Profiler.enable'); await cdp.send('Profiler.setSamplingInterval', { interval: 250 });
  await cdp.send('Profiler.start');
  await page.goto(`/?mode=practice&quality=medium&dynres=0${process.env.QUERY ?? ''}`);
  await page.waitForFunction(() => (window as any).__apex !== undefined);
  // STYLE='css' (experiment): extra CSS injected after load, e.g. STYLE='*{backdrop-filter:none !important}'.
  if (process.env.STYLE) await page.addStyleTag({ content: process.env.STYLE });
  // WARM_DOM=1 (experiment): paint every race overlay once, almost transparent, before the race, then remove again.
  if (process.env.WARM_DOM) {
    await page.waitForTimeout(1500);
    const h = await page.addStyleTag({ content: '.start-lights,.tower,.race-head,#hud-flash,.pit-radio,.quali-panel{display:block !important;opacity:.01 !important}' });
    await page.waitForTimeout(1200);
    await h.evaluate((el) => (el as Element).remove());
  }
  const mark = (name: string) => page.evaluate((n) => (window as any).__ev.push([performance.now(), n]), name);
  await mark('apex ready');
  await page.waitForTimeout(1500);
  await page.evaluate(() => { [...document.querySelectorAll('button')].find((b) => b.textContent === 'Got it')?.click(); });
  await mark('help dismissed');
  await page.evaluate((m) => {
    const a = (window as any).__apex;
    if (m === 'race') a.startWeekend({ laps: 5, opponents: 19, difficulty: 'medium', grid: 'pole', penalties: 'standard' });
    [...document.querySelectorAll('button')].find((b) => /Soft/.test(b.textContent ?? '') && /Hard/.test(b.textContent ?? ''))?.click();
    a.setAutopilot(true); a.setPaused(false);
  }, mode);
  // HIDE_DOM=1 (experiment): display:none on every DOM overlay except the canvas, from the race start on.
  if (process.env.HIDE_DOM) await page.evaluate(() => { const cv = (window as any).__apex.renderer.domElement as HTMLElement; for (const el of Array.from(document.body.children) as HTMLElement[]) if (el.tagName !== 'SCRIPT' && !el.contains(cv)) el.style.setProperty('display', 'none', 'important'); });
  await mark('race started call');
  if (mode === 'race') await page.waitForFunction(() => (window as any).__apex.race?.phase === 'racing', null, { timeout: 90_000 });
  await mark('phase racing');
  await page.waitForTimeout(Number(process.env.RUN_MS ?? 14000));
  await mark('end');
  const { profile } = await cdp.send('Profiler.stop');
  const data = await page.evaluate(() => { const w = window as any; return { loaf: w.__loaf, lt: w.__lt, ev: w.__ev, frames: w.__frames, born: w.__new, pnew: w.__pnew, origin: performance.timeOrigin }; });

  // Profile: sample times are in microseconds on the profiler's own clock; align the end of the profile to the end mark.
  const samples = profile.samples ?? [], deltas = profile.timeDeltas ?? [];
  const nodes = new Map<number, any>(); for (const n of profile.nodes) nodes.set(n.id, n);
  const t0 = profile.startTime; const times: number[] = []; let acc = t0;
  for (const d of deltas) { acc += d; times.push(acc); }
  const endMark = data.ev[data.ev.length - 1][0]; // performance.now() ms
  const shift = endMark - (times[times.length - 1] - t0) / 1000 - 0; // sample ms (relative to profile start) -> page ms (approx)
  const sampleMs = (i: number) => (times[i] - t0) / 1000 + shift;
  const fname = (n: any) => `${n.callFrame.functionName || '(anon)'} ${n.callFrame.url.split('/').pop()}:${n.callFrame.lineNumber}`;
  const slow = data.frames.filter((fr: any[]) => fr[1] > 60);
  const report: any[] = [];
  for (const fr of slow as any[][]) {
    const [t, dt] = fr as number[]; const progs = fr[2]; const phase = fr[3];
    const lo = t - dt, hi = t; const self = new Map<string, number>();
    for (let i = 0; i < samples.length; i++) {
      const ms = sampleMs(i); if (ms < lo || ms > hi) continue;
      const k = fname(nodes.get(samples[i])); self.set(k, (self.get(k) ?? 0) + deltas[i] / 1000);
    }
    const top = [...self.entries()].sort((a, b) => b[1] - a[1]).slice(0, 12).map(([k, v]) => `${v.toFixed(1)} ms ${k}`);
    const loaf = data.loaf.filter((l: any) => l.start < hi && l.start + l.dur > lo);
    const evs = data.ev.filter(([et]: number[]) => et > lo - 2000 && et < hi + 500);
    report.push({ at: t, dt, progs, phase, top, loaf, evs });
  }
  const label = process.env.LABEL ?? mode;
  mkdirSync('perf', { recursive: true });
  writeFileSync(`perf/hitch-${label}.json`, JSON.stringify({ date: new Date().toISOString(), mode, query: process.env.QUERY ?? '', events: data.ev, slowFrames: report, longTasks: data.lt, frames: data.frames.length, pnew: (data as any).pnew, born: data.born.filter((b: any[]) => b[0] > 14000), programTimeline: data.frames.filter((fr: any[], i: number, a: any[][]) => i === 0 || fr[2] !== a[i - 1][2]).map((fr: any[]) => [Math.round(fr[0]), fr[2], fr[3], Math.round(fr[1])]) }, null, 1));
  console.log(JSON.stringify({ events: data.ev, slowFrames: report }, null, 1));
});

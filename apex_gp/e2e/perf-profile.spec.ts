/* eslint-disable @typescript-eslint/no-explicit-any -- CDP profile nodes and window.__apex are untyped here */
import { test } from '@playwright/test';
import { writeFileSync, mkdirSync } from 'node:fs';
import { boot } from './perfUtil';

/**
 * Steady-state CPU profile of a race (not pass/fail). PERF_PROFILE=1 PROF=1 LABEL=x npx playwright test e2e/perf-profile.spec.ts
 * Boots a 20-car race (MODE=practice for one car), waits 4 s after lights out, then samples the main thread for PROFILE_MS (default 10000)
 * with the CDP profiler (250 us). Prints self time per function (top 45) and inclusive time of the largest game functions;
 * with PROF=1 (unminified build) the names are readable. Writes perf/profile-<label>.json (summary only).
 */
test.skip(!process.env.PERF_PROFILE, 'set PERF_PROFILE=1');
test.setTimeout(10 * 60_000);
test.use({
  viewport: { width: 1920, height: 1080 },
  launchOptions: { args: ['--use-angle=d3d11', '--ignore-gpu-blocklist', '--disable-gpu-vsync', '--disable-frame-rate-limit'] },
});

test('cpu profile', async ({ page }) => {
  const mode = process.env.MODE ?? 'race';
  await boot(page, process.env.QUERY ?? '', mode);
  await page.waitForTimeout(4000);
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Profiler.enable'); await cdp.send('Profiler.setSamplingInterval', { interval: 250 });
  await cdp.send('Profiler.start');
  await page.waitForTimeout(Number(process.env.PROFILE_MS ?? 10000));
  const { profile } = await cdp.send('Profiler.stop');
  const nodes = new Map<number, any>(); for (const n of profile.nodes) nodes.set(n.id, n);
  const parent = new Map<number, number>(); for (const n of profile.nodes) for (const c of n.children ?? []) parent.set(c, n.id);
  const samples = profile.samples ?? [], deltas = profile.timeDeltas ?? [];
  const name = (n: any) => `${n.callFrame.functionName || '(anon)'} ${n.callFrame.url.split('/').pop()}:${n.callFrame.lineNumber}`;
  const self = new Map<string, number>(), incl = new Map<string, number>(); let total = 0;
  for (let i = 0; i < samples.length; i++) {
    const ms = deltas[i] / 1000; total += ms;
    const seen = new Set<string>(); let id: number | undefined = samples[i]; let first = true;
    while (id !== undefined) {
      const k = name(nodes.get(id));
      if (first) { self.set(k, (self.get(k) ?? 0) + ms); first = false; }
      if (!seen.has(k)) { seen.add(k); incl.set(k, (incl.get(k) ?? 0) + ms); }
      id = parent.get(id);
    }
  }
  const top = (m: Map<string, number>, n: number) => [...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, n).map(([k, v]) => `${(v / total * 100).toFixed(1).padStart(5)} %  ${v.toFixed(0).padStart(6)} ms  ${k}`);
  const selfTop = top(self, 45), inclTop = top(incl, 45);
  console.log(`total sampled ${total.toFixed(0)} ms\n--- self ---\n${selfTop.join('\n')}\n--- inclusive ---\n${inclTop.join('\n')}`);
  mkdirSync('perf', { recursive: true });
  writeFileSync(`perf/profile-${process.env.LABEL ?? mode}.json`, JSON.stringify({ date: new Date().toISOString(), mode, total, selfTop, inclTop }, null, 1));
});

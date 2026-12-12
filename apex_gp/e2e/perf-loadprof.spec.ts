import { test } from '@playwright/test';

/** CPU profile of page load (top self-time functions). PERF_LOADPROF=1 PROF=1 npx playwright test e2e/perf-loadprof.spec.ts */
test.skip(!process.env.PERF_LOADPROF, 'set PERF_LOADPROF=1');
test.use({ viewport: { width: 1280, height: 720 }, launchOptions: { args: ['--use-angle=d3d11', '--ignore-gpu-blocklist'] } });

test('load profile', async ({ page }) => {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Profiler.enable');
  await cdp.send('Profiler.setSamplingInterval', { interval: 500 });
  await cdp.send('Profiler.start');
  await page.goto('/?quality=medium&dynres=0');
  await page.waitForFunction(() => (window as unknown as { __apex?: unknown }).__apex !== undefined, undefined, { timeout: 60000 });
  const { profile } = await cdp.send('Profiler.stop') as { profile: { nodes: { id: number; callFrame: { functionName: string; url: string; lineNumber: number } }[]; samples?: number[]; timeDeltas?: number[] } };
  const self = new Map<number, number>();
  (profile.samples ?? []).forEach((id, i) => self.set(id, (self.get(id) ?? 0) + (profile.timeDeltas?.[i] ?? 0)));
  const byFn = new Map<string, number>();
  for (const n of profile.nodes) {
    const k = `${n.callFrame.functionName || '(anon)'} ${n.callFrame.url.split('/').pop()}:${n.callFrame.lineNumber}`;
    byFn.set(k, (byFn.get(k) ?? 0) + (self.get(n.id) ?? 0));
  }
  // inclusive callers of the hot functions
  const parent = new Map<number, number>(); const node = new Map<number, typeof profile.nodes[0] & { children?: number[] }>();
  for (const n of profile.nodes as (typeof profile.nodes[0] & { children?: number[] })[]) { node.set(n.id, n); for (const c of n.children ?? []) parent.set(c, n.id); }
  const callers = new Map<string, number>();
  for (const [id, t] of self) {
    const f = node.get(id)!.callFrame.functionName;
    if (!['segDist2', 'mergeVertices', 'project', 'onFirstUse'].includes(f)) continue;
    const chain: string[] = []; let cur = parent.get(id);
    while (cur !== undefined && chain.length < 4) { const cf = node.get(cur)!.callFrame; if (cf.functionName !== f && cf.functionName !== 'project' && cf.functionName !== 'segDist2') chain.push(cf.functionName || '(anon)'); cur = parent.get(cur); }
    const k = f + ' <- ' + chain.join(' < '); callers.set(k, (callers.get(k) ?? 0) + t);
  }
  [...callers.entries()].sort((a, b) => b[1] - a[1]).slice(0, 12).forEach(([k, v]) => console.log('CALLER ' + (v / 1000).toFixed(0) + ' ms ' + k));
  [...byFn.entries()].sort((a, b) => b[1] - a[1]).slice(0, 25).forEach(([k, v]) => console.log((v / 1000).toFixed(0).padStart(6) + ' ms  ' + k));
});

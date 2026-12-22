// The test driver laps the first stretch: speed, tyre spray, and frame cost. Usage: node tools/sahyadri-drive.mjs <outDir> <quality> [shots]   (PORT, default 5211)
import { chromium } from '@playwright/test';
import { mkdirSync } from 'node:fs';
const [out, quality = 'low', shots] = process.argv.slice(2); mkdirSync(out, { recursive: true });
const b = await chromium.launch({ channel: process.env.BROWSER ?? 'msedge', headless: true, args: ['--use-angle=d3d11', '--ignore-gpu-blocklist', ...(shots || process.env.CAPPED ? [] : ['--disable-gpu-vsync', '--disable-frame-rate-limit'])] });
const bc = await b.newBrowserCDPSession(); await bc.send('Target.setDiscoverTargets', { discover: true }); bc.on('Target.targetCrashed', (e) => console.log('crash', e.status, e.errorCode, '0x' + (e.errorCode >>> 0).toString(16)));
const p = await b.newPage({ viewport: shots ? { width: 1600, height: 900 } : { width: 1280, height: 720 } }); p.on('console', (m) => /warning X|ERROR/.test(m.text()) && console.log(m.text().slice(0, 300))); p.on('pageerror', (e) => console.log('ERR', e.message));
await p.addInitScript(() => localStorage.setItem('rushform.v4.guideSeen', '1'));
await p.goto(`http://127.0.0.1:${process.env.PORT ?? 5211}/?mode=practice&quality=${quality}&dynres=0&track=${process.env.TRACK ?? 'sahyadri'}`);
await p.waitForFunction(() => window.__apex?.sim, null, { timeout: 40000 }); await p.waitForTimeout(2000);
if (shots) {
  await p.addStyleTag({ content: 'body > *:not(#game){visibility:hidden !important}' });
  await p.evaluate(() => window.__apex.setAutopilot(true));
  for (const s of [150, 330, 640]) { const ok = await p.waitForFunction((s) => window.__apex.sim.s > s && window.__apex.sim.s < s + 200, s, { timeout: 14000, polling: 30 }).then(() => 1, () => 0); console.log(s, ok, await p.evaluate(() => [window.__apex.sim.s | 0, window.__apex.sim.vehicle.speed * 3.6 | 0])); await p.screenshot({ path: `${out}/drive${s}.jpg`, type: 'jpeg', quality: 90 }); }
} else console.log(quality, JSON.stringify(await p.evaluate(async (at) => {
  const a = window.__apex, R = a.renderer ?? a.rig.renderer, gl = R.getContext(), e = gl.getExtension('WEBGL_debug_renderer_info'), raf = () => new Promise((r) => requestAnimationFrame(r)), out = { gpu: gl.getParameter(e.UNMASKED_RENDERER_WEBGL).slice(0, 60), ms: {} };
  for (const s of at) { const v = a.sim.vehicle, P = a.sim.track.poseAt(s, 0); v.x = P.x; v.y = P.y; v.yaw = P.heading; for (let i = 0; i < 15; i++) await raf(); const t = performance.now(); for (let i = 0; i < 60; i++) await raf(); out.ms[`${s}#${Object.keys(out.ms).length}`] = +((performance.now() - t) / 60).toFixed(1); }
  const st = a.rig?.frameStats; if (st) { out.calls = st.calls; out.tris = st.triangles; } return out;
}, (process.env.AT ?? '20,250,400,560,900,1100').split(',').map(Number))));
await b.close();

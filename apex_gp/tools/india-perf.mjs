// Frame cost round the Mumbai lap. Usage: node tools/india-perf.mjs [quality] [track]   (dev server on 5201)
import { chromium } from '@playwright/test';
const q = process.argv[2] ?? 'low', track = process.argv[3] ?? 'mumbai';
const b = await chromium.launch({ channel: 'msedge', args: ['--use-angle=d3d11', '--ignore-gpu-blocklist', '--disable-gpu-vsync', '--disable-frame-rate-limit'] });
const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
await p.addInitScript(() => localStorage.setItem('rushform.v4.guideSeen', '1'));
await p.goto(`http://127.0.0.1:5201/?mode=practice&quality=${q}&dynres=0&track=${track}`);
await p.waitForFunction(() => window.__apex?.sim, null, { timeout: 90000 }); await p.waitForTimeout(4000);
const r = await p.evaluate(async () => {
  const a = window.__apex, R = a.renderer ?? a.rig.renderer, gl = R.getContext(), e = gl.getExtension('WEBGL_debug_renderer_info'), out = { gpu: e && gl.getParameter(e.UNMASKED_RENDERER_WEBGL), keys: Object.keys(a), rig: Object.keys(a.rig), spots: [] };
  const raf = () => new Promise((r) => requestAnimationFrame(r));
  const groups = {}; a.rig.scene.traverse((o) => { if (o.isMesh || o.isPoints) { const n = o.name || o.parent?.name || 'unnamed'; const t = (o.geometry.index?.count ?? o.geometry.attributes.position.count) / 3 * (o.count ?? 1); const g = (groups[n] ??= { meshes: 0, tris: 0, cast: 0 }); g.meshes++; g.tris += t | 0; if (o.castShadow) g.cast++; } });
  out.groups = Object.entries(groups).sort((x, y) => y[1].tris - x[1].tris).slice(0, 14);
  for (const s of a.sim.track.length > 6000 ? [20, 1100, 2000, 2750, 3800, 5100, 5500, 5700, 6200, 7000, 7800] : [20, 700, 1150, 1700, 2400, 3500, 4100, 4550, 5000]) {
    const v = a.sim.vehicle, P = a.sim.track.poseAt(s, 0); v.x = P.x; v.y = P.y; v.yaw = P.heading;
    for (let i = 0; i < 20; i++) await raf();
    const t = performance.now(); for (let i = 0; i < 60; i++) await raf();
    out.spots.push([s, +((performance.now() - t) / 60).toFixed(1) + ' ms', R.info.render.calls, R.info.render.triangles]);
  }
  return out;
});
console.log(JSON.stringify(r, null, 1)); await b.close();

// Checks the proposal page's pictures and how often a train is on the bridge over the road.
// Usage: node tools/india-check.mjs <outDir>   (dev server on 5201)
import { chromium } from '@playwright/test';
const out = process.argv[2];
const b = await chromium.launch({ channel: 'msedge', args: ['--use-angle=d3d11', '--ignore-gpu-blocklist'] });
const w = await b.newPage({ viewport: { width: 1300, height: 900 } });
await w.goto('file:///D:/RUSHFORM/game/apex_gp/docs/india-concept/index.html');
console.log('missing images', await w.evaluate(() => [...document.images].filter((i) => !i.naturalWidth).length));
await w.locator('.map').screenshot({ path: `${out}/map.png` });
const p = await b.newPage({ viewport: { width: 900, height: 500 } }), errs = [];
p.on('pageerror', (e) => errs.push(e.message));
await p.addInitScript(() => localStorage.setItem('rushform.v4.guideSeen', '1'));
await p.goto('http://127.0.0.1:5201/?mode=practice&quality=low&dynres=0&track=mumbai');
await p.waitForFunction(() => window.__apex?.sim, null, { timeout: 90000 });
await p.waitForTimeout(2000);
console.log(JSON.stringify(await p.evaluate(async () => {
  const a = window.__apex, t = a.sim.track, q = t.poseAt(4845, 0);
  let g;
  a.rig.scene.traverse((o) => { if (!g && o.type === 'Group' && o.children.length === 37) g = o; }); // 4 trains of 9 cars + clock
  if (!g) return 'train not found';
  const lat = (o) => -(o.position.x - q.x) * Math.sin(q.heading) + (-o.position.z - q.y) * Math.cos(q.heading);
  let over = 0;
  for (let i = 0; i < 150; i++) {
    if (g.children.some((o) => o.visible && o.type === 'Group' && Math.abs(lat(o)) < 22)) over++;
    await new Promise((r) => setTimeout(r, 200));
  }
  return { shareOfTimeTrainOverRoad: over / 150 };
})), 'page errors', errs);
await b.close();

// Concept pictures of a city circuit. Usage: node tools/india-shots.mjs <outDir> [name,name...]
import { chromium } from '@playwright/test';
import { mkdirSync } from 'node:fs';
const [out, only] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
/** name: [car at s, car lateral, car], camera [s, lat, height], target [s, lat, height] */
const SHOTS = {
  station: [40, -1, [27, -7, 2.8], [140, 24, 15]],
  stationfull: [95, -3, [120, -38, 9], [152, 30, 20]],
  gateway: [752, -1, [738, -6, 2.8], [800, 30, 14]],
  gatewayfull: [800, -4, [798, -15, 3], [800, 40, 17]],
  statue: [682, -1, [670, -6, 2.8], [705, 32, 11]],
  statuehero: [704, 0, [697, 25, 9], [705.5, 36, 18]],
  statueface: [704, 0, [700, 29, 19], [705.5, 36, 21.6]],
  statueclose: [700, 0, [690, 12, 5], [706, 37, 13]],
  mandir: [1154, -1, [1141, -6, 2.8], [1200, 34, 14]],
  mandirfull: [1194, -4, [1198, -15, 3], [1200, 40, 16]],
  rohini: [1556, 0, [1557.2, 8.6, 2.6], [1558.5, 21.8, 2.45]],
  vadapav: [1546, 0, [1535, -3, 2.6], [1560, 21, 5.5]],
  vadapavclose: [1556, -3, [1553, -8, 3], [1560, 22, 5.5]],
  hotel: [735, 2, [722, 8, 2.6], [785, -30, 17]],
  oldtown: [1330, 0, [1317, 3, 3], [1370, -2, 4]],
  marine: [2560, 1, [2546, 0, 3.4], [2610, 22, 1.5]],
  seadrive: [2300, 0, [2293.5, 0, 2.3], [2325, 1, 0.8]],
  seadrive2: [2620, 2, [2613.5, 2, 2.3], [2645, 4, 0.8]],
  seadrive3: [3560, 0, [3553.5, 0, 2.3], [3585, 1, 0.8]],
  cruise: [2700, 0, [2690, 4, 4], [2960, 330, 25]],
  hoteldrive: [735, 0, [728.5, 0, 2.3], [760, -1, 0.8]],
  boards1: [1690, 0, [1683.5, 0, 2.3], [1715, 0, 2]],
  boards2: [3950, 0, [3943.5, 0, 2.3], [3975, 0, 2]],
  boards3: [2150, 0, [2143.5, 0, 2.3], [2175, 0, 2]],
  splash: [2640, 4, [2630, 12, 2.4], [2650, 27, 2]],
  harbour: [880, 9, [873.5, 9, 2.3], [905, 9.5, 0.8]],
  towers: [1800, 0, [1780, 6, 8], [1860, -50, 34]],
  rocks: [2640, 4, [2630, 14, 4], [2655, 30, 0.5]],
  marinehigh: [2700, 0, [2450, 75, 45], [2900, -10, 0]],
  bridge: [3440, 1, [3427, -3, 2.4], [3540, 0, 24]],
  local: [4022, 1, [3996, -6, 8.5], [4062, 13, 3]],
  metro: [4465, 0, [4450, 5, 2.6], [4530, -1, 9]],
  metroexit: [4740, 0, [4726, 0, 3], [4800, 0, 5]],
  train1: [4806, 0, [4790, 0, 3], [4845, 0, 8]],
};
const b = await chromium.launch({ channel: 'msedge', headless: true, args: ['--use-angle=d3d11', '--ignore-gpu-blocklist'] });
const page = await b.newPage({ viewport: { width: 1600, height: 900 } });
page.on('pageerror', (e) => console.log('ERR', e.message));
page.on('console', (m) => { if (m.type() === 'error') console.log('console', m.text().slice(0, 300)); });
await page.addInitScript(() => localStorage.setItem('rushform.v4.guideSeen', '1'));
await page.goto('http://127.0.0.1:5201/?mode=practice&quality=high&dynres=0&track=mumbai');
await page.waitForFunction(() => window.__apex?.sim && window.__apex.lookFrom, null, { timeout: 120000 });
await page.waitForTimeout(5000);
await page.addStyleTag({ content: 'body > *:not(#game){visibility:hidden !important}' });
for (const [name, [s, lat, cam, at]] of Object.entries(SHOTS)) {
  if (only && !only.split(',').includes(name)) continue;
  await page.evaluate(([s, lat, cam, at]) => {
    const a = window.__apex, t = a.sim.track, v = a.sim.vehicle, p = t.poseAt(s, lat);
    v.x = p.x; v.y = p.y; v.yaw = p.heading;
    const w = ([s, l, h]) => { const q = t.poseAt(s, l); return [q.x, h, -q.y]; };
    a.lookFrom(w(cam), w(at));
  }, [s, lat, cam, at]);
  await page.waitForTimeout(1800);
  await page.screenshot({ path: `${out}/${name}.jpg`, quality: 88, type: 'jpeg' });
  if (name === 'splash') for (const n of [2, 3, 4]) { await page.waitForTimeout(400); await page.screenshot({ path: `${out}/splash${n}.jpg`, quality: 88, type: 'jpeg' }); }
  if (name === 'train1') for (const n of [2, 3]) { await page.waitForTimeout(1200); await page.screenshot({ path: `${out}/train${n}.jpg`, quality: 88, type: 'jpeg' }); }
}
console.log(JSON.stringify(await page.evaluate(() => { const i = window.__apex.renderer.info.render; return { calls: i.calls, tris: i.triangles }; })));
await b.close();

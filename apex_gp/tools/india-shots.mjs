// Concept pictures of a city circuit. Usage: node tools/india-shots.mjs <outDir> [name,name...]
import { chromium } from '@playwright/test';
import { mkdirSync } from 'node:fs';
const [out, only, trackArg] = process.argv.slice(2);
const TRACK = trackArg ?? 'mumbai';
mkdirSync(out, { recursive: true });
/** name: [car at s, car lateral, car], camera [s, lat, height], target [s, lat, height] */
const SHOTS = {
  // Taj Mahal
  t_start: [100, 0, [80, 0, 2.6], [160, 0, 2.2]],
  t_fort: [60, 0, [40, 4, 4], [140, 90, 14]],
  t_bridge: [420, 0, [400, 0, 2.6], [500, 0, 2]],
  t_bank: [1250, 0, [1230, 0, 2.6], [1330, -60, 8]],
  t_across: [1330, 0, [1330, -14, 5], [1340, -440, 40]],
  t_bridge2: [2250, 0, [2230, 0, 2.6], [2330, 0, 2]],
  t_quarter: [2700, 0, [2680, 0, 2.6], [2760, 0, 3]],
  t_gate: [3740, 0, [3730, -8, 3], [3755, -260, 18]],
  t_south: [3500, 0, [3480, 0, 2.6], [3580, -30, 8]],
  t_garden: [3760, 0, [3760, -300, 40], [3760, -560, 30]],
  t_hero: [3721, 0, [3721, -318, 4], [3721, -575, 32]],
  t_dawn: [1290, 0, [1290, -18, 3], [1300, -440, 30]],
  t_high: [1300, 0, [700, -900, 380], [3750, -400, 0]],
  // Jaipur
  j_start: [200, 0, [170, 0, 2.6], [260, 0, 2.2]],
  j_museum: [420, 0, [400, -6, 5], [470, 60, 14]],
  j_gate: [820, 0, [800, 0, 2.6], [880, 0, 8]],
  j_bazaar: [1000, 0, [975, 0, 2.6], [1060, 2, 4]],
  j_winds: [1440, 0, [1420, -10, 3], [1500, 30, 15]],
  w_start: [100, 0, [60, 0, 2.6], [160, 0, 2.2]],
  w_beach: [300, 0, [300, 10, 4], [380, 70, 0]],
  w_christ: [7000, 0, [6950, 0, 3], [7050, -430, 200]],
  w_christgrid: [300, 0, [300, -6, 3], [300, -560, 230]],
  w_christnear: [6600, 0, [6600, 0, 3], [6800, -440, 300]],
  w_tunnelin: [880, 0, [840, 0, 3], [950, 0, 5]],
  w_tunnel: [1100, 0, [1070, 0, 2.6], [1150, 0, 2.4]],
  w_tajout: [1450, 0, [1450, -5, 4], [1110, -185, 40]],
  w_bridge: [2000, 0, [1960, 0, 3], [1110, -185, 35]],
  w_col: [2700, 0, [2620, 0, 3], [2760, 0, 8]],
  w_colhigh: [2750, 0, [2500, 160, 140], [2750, 0, 0]],
  w_wall: [3600, 0, [3560, 0, 3], [3700, 0, 4]],
  w_wallhigh: [3800, 0, [3650, 220, 110], [3900, 0, 0]],
  w_canyon: [5050, 0, [5020, 0, 3], [5110, 0, 8]],
  w_treasury: [5460, 0, [5440, 0, 3], [5516, -32, 18]],
  w_pyramid: [5650, 0, [5620, 0, 3], [5660, 130, 18]],
  w_pyrnear: [5650, 0, [5650, 40, 12], [5700, 130, 15]],
  w_machu: [6100, 0, [6060, 0, 3], [6200, 90, 40]],
  w_high: [5800, 0, [7600, 1700, 1500], [2700, -300, 0]],
  j_pitA: [4050, 0, [4000, -70, 80], [4300, -10, 0]],
  j_pitB: [100, 0, [50, -70, 70], [150, -10, 0]],
  j_pitC: [4250, 0, [4200, -5, 3], [4300, -8, 1.5]],
  j_pitD: [4300, 0, [4230, -10, 2.5], [4330, -12, 1.5]],
  j_pitE: [4400, 0, [4380, -10, 2.5], [4480, -12, 1.5]],
  j_pitF: [100, 0, [60, -10, 2.5], [160, -12, 1.5]],
  j_pitG: [250, 0, [230, -9, 2.5], [330, -5, 1.5]],
  j_windsfront: [1500, 0, [1500, -13, 2.5], [1500, 40, 16]],
  j_windsfar: [1400, 0, [1380, 0, 2.6], [1480, 10, 8]],
  j_obs: [1800, 0, [1785, -8, 4], [1850, 60, 12]],
  j_north: [2380, 0, [2360, 0, 2.6], [2440, 0, 8]],
  j_lake: [2900, 0, [2880, 0, 2.6], [2960, 30, 4]],
  j_lakeview: [3100, 0, [3090, 6, 6], [3200, 220, 20]],
  j_painted: [3840, 0, [3820, 0, 2.6], [3900, 0, 8]],
  j_high: [1500, 0, [1100, -300, 300], [1700, 200, 0]],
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
  raja: [1570, 0, [1556, 0, 2.6], [1690, 30, 10]],
  rajanear: [1630, 0, [1624, 0, 2.6], [1690, 34, 11]],
  rajafull: [1700, -6, [1672, -9, 5], [1691, 34, 12]],
  rajaclose: [1700, -6, [1683, 16, 9.5], [1691, 35, 11]],
  rajaface: [1700, -6, [1686, 25, 13], [1690.5, 35, 13.2]],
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
await page.goto(`http://127.0.0.1:5201/?mode=practice&quality=high&dynres=0&track=${TRACK}`);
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

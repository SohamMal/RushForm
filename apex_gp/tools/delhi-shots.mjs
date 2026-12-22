// Concept pictures of a city circuit. Usage: node tools/delhi-shots.mjs <outDir> [name,name...]
import { chromium } from '@playwright/test';
import { mkdirSync } from 'node:fs';
const [out, only] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
/**
 * Road shots: [anchor x, y on the map, car ds, camera [ds, lat, height], target [ds, lat, height]], ds in metres from the anchor along the lap.
 * Sky shots: ['sky', camera [x, y, height], target [x, y, height]] in map metres.
 */
const SHOTS = {
  bsover: ['sky', [99, 224, 28], [-319, 396, 0]],
  bsleft: ['sky', [-201, 309, 2.2], [-199, 372, 6]],
  rajface: ['sky', [-459, 92, 2.4], [-476, 121, 3.5]],
  hospface: ['sky', [-222, -30, 2.6], [-230, 12, 3.6]],
  groundtop: ['sky', [-120, -60, 40], [-247, -138, 0]],
  dograface: ['sky', [22, -142, 3], [62, -88, 13]],
  dogratop: ['sky', [-10, -40, 45], [62, -82, 8]],
  namewall: ['sky', [140, -50, 5], [124, -56, 6]],
  cafeclose: ['sky', [112, -13, 2.6], [108, -2, 1.4]],
  logoface: ['sky', [153, -42, 2.6], [124, -55, 6.5]],
  cafeface: ['sky', [115, -26, 2.2], [109, -5, 2.6]],
  gardenface: ['sky', [196, -96, 5], [204, -37, 0]],
  amulface: ['sky', [31, -106, 2.4], [52, -118, 2.6]],
  ...Object.fromEntries([[300, 1], [450, -1], [2100, -1], [2200, 1], [2450, -1], [2550, 1]].map(([s, d]) => [`side${s}${d > 0 ? 'L' : 'R'}`, ['side', s, d]])),
  ...Object.fromEntries(Array.from({ length: 21 }, (_, i) => [`lap${String(i * 140).padStart(4, '0')}`, ['lap', i * 140]])),
  start: [-75, 260, 8, [-20, 0, 3], [30, 0, 2]],
  gate: [497, 52, -40, [-70, 0, 3], [-10, 0, 6]],
  tunnel: [125, -18, -30, [-40, 0, 2.6], [10, 0, 5]],
  intunnel: [84, -30, -14, [-24, 0, 2.4], [10, 0, 2.2]],
  ccd: [84, -30, 6, [-4, 2, 2.4], [6, -16, 2.2]],
  cafe: [62, -38, -4, [-12, 0, 2.6], [8, -14, 3]],
  redsquare: [24, -60, 4, [-6, 0, 2.6], [26, 0, 3]],
  bridge: [30, -88, -18, [-30, 0, 2.4], [0, 0, 5]],
  amul: [26, -84, 0, [-10, 3, 2.8], [2, -14, 2.4]],
  hostels: [-452, 148, -30, [-40, 0, 3], [0, 0, 8]],
  gateclose: [497, 52, 0, [-6, 0, 2.6], [30, 0, 4]],
  himadri: [285, -65, -10, [-45, 0, 3], [5, 0, 2]],
  drona: ['sky', [-300, 95, 22], [-370, 160, 12]],
  shivalik: ['sky', [-470, 160, 25], [-530, 225, 12]],
  himadrisky: ['sky', [330, -10, 45], [270, -90, 0]],
  himadriclose: ['sky', [292, -74, 3.5], [277, -36, 2]],
  gatesky: ['sky', [540, 90, 30], [480, 30, 3]],
  avenue1: [497, 52, 140, [-30, 0, 2.6], [10, 0, 3.5]],
  avenue2: [-30, -152, 230, [-30, 0, 2.6], [10, 0, 3.5]],
  stair: [20, -46, -5, [-35, 0, 2.6], [0, -12, 5]],
  sports: [-30, -152, 145, [-28, -2, 2.8], [0, 14, 4]],
  research: [-30, -152, 170, [0, -3, 3], [0, 160, 14]],
  rajdhani: [-470, 66, 47, [-26, -3, 2.8], [0, 18, 2.5]],
  murals: [-470, 66, 120, [-30, 3, 2.6], [0, -16, 3]],
  sportsgate: ['sky', [-139, -130, 5], [-167, -98, 2]],
  researchview: ['sky', [-177, -116, 8], [-307, -266, 15]],
  rajdhaniclose: ['sky', [-499, 92, 4], [-480, 122, 2]],
  d_gate: ['sky', [-117, -101, 2.4], [-166, -97, 3]],
  d_research: ['sky', [-160, -76, 2.6], [-307, -266, 18]],
  d_rajdhani: ['sky', [-459, 76, 2.4], [-476, 121, 2.5]],
  d_avenue1: ['sky', [427, -9, 2.4], [371, -31, 3]],
  d_avenue2: ['sky', [-236, -37, 2.4], [-289, -9, 3]],
  d_murals: ['sky', [-472, 153, 2.4], [-530, 170, 4]],
  bharti1: [-109, -52, -10, [-55, 0, 2.6], [10, 0, 6]],
  bharti2: [-109, -52, 0, [-30, 0, 9], [0, -25, 8]],
  bharti3: [-109, -52, 0, [-30, 0, 9], [0, 25, 8]],
  sacsky: ['sky', [-440, 60, 40], [-530, 0, 0]],
  sacdrive: ['sky', [-462, 70, 2.4], [-505, 12, 4]],
  oatsky: ['sky', [-592, 5, 22], [-592, -42, 0]],
  life: ['sky', [-430, 110, 2.4], [-470, 160, 4]],
  above: ['sky', [210, -230, 95], [70, -40, 0]],
  tunneltop: ['sky', [170, -110, 70], [80, -25, 0]],
  tunnelside: ['sky', [40, -140, 30], [85, -25, 6]],
  campus: ['sky', [-150, -420, 330], [-150, 120, 0]],
};
// lap<s>: the driver's view at any lap position, in metres from the line (lap-120 is before it).
for (const n of (only ?? '').split(',')) { const m = /^lap(-?\d+)$/.exec(n); if (m) SHOTS[n] = ['lap', +m[1]]; }
const b = await chromium.launch({ channel: 'msedge', headless: true, args: ['--use-angle=d3d11', '--ignore-gpu-blocklist'] });
const page = await b.newPage({ viewport: { width: 1600, height: 900 } });
page.on('pageerror', (e) => console.log('ERR', e.message));
page.on('console', (m) => { if (m.type() === 'error') console.log('console', m.text().slice(0, 300)); });
await page.addInitScript(() => localStorage.setItem('rushform.v4.guideSeen', '1'));
await page.goto('http://127.0.0.1:5202/?mode=practice&quality=high&dynres=0&track=delhi');
await page.waitForFunction(() => window.__apex?.sim && window.__apex.lookFrom, null, { timeout: 40000 }).catch(async () => { console.log('page did not start'); await b.close(); process.exit(1); });
await page.waitForTimeout(5000);
await page.addStyleTag({ content: 'body > *:not(#game){visibility:hidden !important}' });
for (const [name, shot] of Object.entries(SHOTS)) {
  if (only && !only.split(',').includes(name)) continue;
  await page.evaluate((shot) => {
    const a = window.__apex, t = a.sim.track, v = a.sim.vehicle;
    if (shot[0] === 'side') { const c = t.poseAt(shot[1] - 12, shot[2] * (a.sim.track.def.barrierOffset - 4)), f = t.poseAt(shot[1] + 12, shot[2] * (a.sim.track.def.barrierOffset + 6)); a.lookFrom([c.x, 1.7, -c.y], [f.x, 1.2, -f.y]); return; }
    if (shot[0] === 'lap') { const q = t.poseAt(shot[1], 0); v.x = q.x; v.y = q.y; v.yaw = q.heading; const c = t.poseAt(shot[1] - 7, 0), f = t.poseAt(shot[1] + 35, 0); a.lookFrom([c.x, 2.3, -c.y], [f.x, 1.6, -f.y]); return; }
    if (shot[0] === 'sky') { const w = ([x, y, h]) => [x, h, -y]; a.lookFrom(w(shot[1]), w(shot[2])); return; }
    const [x, y, ds, cam, at] = shot, pr = { segment: 0, s: 0, lateral: 0, nx: 0, ny: 1 }; t.project(x, y, pr);
    const p = t.poseAt(pr.s + ds, 0); v.x = p.x; v.y = p.y; v.yaw = p.heading;
    const w = ([d, l, h]) => { const q = t.poseAt(pr.s + d, l); return [q.x, h, -q.y]; };
    a.lookFrom(w(cam), w(at));
  }, shot);
  await page.waitForTimeout(1800);
  await page.screenshot({ path: `${out}/${name}.jpg`, quality: 88, type: 'jpeg' });
  if (name === 'train1') for (const n of [2, 3]) { await page.waitForTimeout(1200); await page.screenshot({ path: `${out}/train${n}.jpg`, quality: 88, type: 'jpeg' }); }
}
console.log(JSON.stringify(await page.evaluate(() => { const i = window.__apex.renderer.info.render; return { calls: i.calls, tris: i.triangles }; })));
await b.close();

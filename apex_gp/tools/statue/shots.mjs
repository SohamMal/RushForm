// Pictures of the sculpture alone. Usage: node tools/statue/shots.mjs <outDir> (dev server on 5201)
import { chromium } from '@playwright/test';
const b = await chromium.launch({ channel: 'msedge', args: ['--use-angle=d3d11', '--ignore-gpu-blocklist'] }), p = await b.newPage({ viewport: { width: 1200, height: 900 } });
p.on('pageerror', (e) => console.log(e.message)); p.on('console', (m) => { if (m.type() !== 'debug') console.log(m.text()); });
await p.goto('http://127.0.0.1:5201/tools/statue/preview.html'); await p.waitForFunction(() => window.ready?.(), null, { timeout: 30000 });
for (const [n, ...a] of [
  ['right', [1, 1.9, 8], [0, 1.6, 0], 25], ['left', [1, 1.6, -8], [0, 1.6, 0], 25, [4, 6, -5]], ['front', [6.5, 1.4, 3.6], [0, 1.65, 0], 25],
  ['rider', [2.6, 2.3, 2.4], [0.1, 2.2, 0], 26], ['face', [1.15, 2.62, 0.55], [0.07, 2.64, 0], 24], ['horsehead', [3, 2, 2.2], [1.05, 2, 0], 24],
]) { await p.evaluate((x) => window.shot(...x), a); await p.screenshot({ path: `${process.argv[2]}/${n}.png` }); }
await b.close();

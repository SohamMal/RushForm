// Matched before/after car screenshots: same camera, same viewport, two builds.
// Usage: node tools/phase5-shots.mjs <label> <baseUrl> <outDir>
import { chromium } from '@playwright/test';
import { mkdirSync } from 'node:fs';

const [label, base, outDir] = process.argv.slice(2);
mkdirSync(outDir, { recursive: true });
const browser = await chromium.launch({ channel: 'msedge', headless: true, args: ['--use-angle=d3d11', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
await page.goto(`${base}/?mode=practice&quality=medium&dynres=0&track=monza`);
await page.waitForFunction(() => window.__apex?.sim && window.__apex.lookFrom, null, { timeout: 60000 });
await page.waitForTimeout(3000);
await page.addStyleTag({ content: 'body > *:not(#game){visibility:hidden !important}' });
const views = [[4.2, 3.2, 1.6], [0.3, 5.2, 1.3], [-5.5, 2.5, 2.2]];
for (let i = 0; i < views.length; i++) {
  await page.evaluate(([f, l, h]) => {
    const a = window.__apex, v = a.sim.vehicle;
    const fx = Math.cos(v.yaw), fy = Math.sin(v.yaw), lx = -fy, ly = fx;
    const px = v.x + fx * f + lx * l, py = v.y + fy * f + ly * l;
    a.lookFrom([px, h, -py], [v.x + fx * 0.3, 0.55, -(v.y + fy * 0.3)]);
  }, views[i]);
  await page.waitForTimeout(2000);
  await page.screenshot({ path: `${outDir}/${i + 1}-${label}.png` });
}
await browser.close();
console.log('saved', label);

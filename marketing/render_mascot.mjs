// Exports the final mascot (mascot_art.mjs) to marketing/mascot/.
// <face>.png has the navy background (profile picture); <face>-cutout.png is transparent (video overlays).
// Run: node marketing/render_mascot.mjs
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defs, helmet, faces } from './mascot_art.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const { chromium } = createRequire(join(here, '..', 'apex_gp', 'node_modules', 'x.js'))('playwright');

const browser = await chromium.launch({ channel: 'msedge' });
const page = await browser.newPage({ viewport: { width: 1080, height: 1080 } });
for (const [name, [eyes, mouth]] of Object.entries(faces)) {
  for (const cutout of [false, true]) {
    await page.setContent(`<body style="margin:0;background:transparent">
<svg width="1080" height="1080" viewBox="-82 -78 164 164" style="display:block">${defs}
${cutout ? '' : '<rect x="-82" y="-78" width="164" height="164" fill="url(#bg)"/>'}${helmet}${eyes}${mouth}</svg>`);
    await page.screenshot({ path: join(here, 'mascot', `${name}${cutout ? '-cutout' : ''}.png`), omitBackground: cutout });
  }
  console.log(name);
}
await browser.close();

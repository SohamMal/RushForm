// Preview of the tweaked mascot: navy-led colours, shading, mouth expressions, new shocked eyes.
// Writes only marketing/mascot/preview-v2.png. Run: node marketing/preview_mascot_v2.mjs
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defs, helmet, faces } from './mascot_art.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const { chromium } = createRequire(join(here, '..', 'apex_gp', 'node_modules', 'x.js'))('playwright');


const card = ([name, [eyes, mouth]]) => `<figure style="margin:0;text-align:center">
<svg width="460" height="460" viewBox="-82 -78 164 164" style="border-radius:50%">${defs}<rect x="-82" y="-78" width="164" height="164" fill="url(#bg)"/>${helmet}${eyes}${mouth}</svg>
<figcaption>${name}</figcaption></figure>`;

const browser = await chromium.launch({ channel: 'msedge' });
const page = await browser.newPage({ viewport: { width: 1040, height: 1070 } });
await page.setContent(`<body style="margin:0;padding:30px;background:#1a1a1a;color:#eee;font:28px sans-serif;display:grid;grid-template-columns:460px 460px;gap:30px 60px">
${Object.entries(faces).map(card).join('')}`);
await page.screenshot({ path: join(here, 'mascot', 'preview-v2.png') });
await browser.close();

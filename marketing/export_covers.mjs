// Instagram highlight covers (1080x1920, icon inside the centre circle). Run: node marketing/export_covers.mjs
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const { chromium } = createRequire(join(here, '..', 'apex_gp', 'node_modules', 'x.js'))('playwright');
const out = join(here, 'covers');
mkdirSync(out, { recursive: true });

const line = 'fill="none" stroke="#c8f53a" stroke-width="34" stroke-linecap="round" stroke-linejoin="round"';
const icons = {
  play: '<path d="M-90 -135 L140 0 L-90 135Z" fill="#c8f53a" stroke="#c8f53a" stroke-width="34" stroke-linejoin="round"/>',
  updates: '<path d="M30 -170 L-105 30 L-5 30 L-30 170 L105 -30 L5 -30Z" fill="#c8f53a" stroke="#c8f53a" stroke-width="16" stroke-linejoin="round"/>',
  tracks: `<path d="M-140 60 C-180 -20 -120 -130 -40 -110 C20 -95 10 -40 70 -55 C150 -80 175 30 120 90 C70 140 20 70 -40 105 C-90 135 -120 105 -140 60Z" ${line}/>`,
  'behind-it': `<path d="M-60 -100 L-160 0 L-60 100 M60 -100 L160 0 L60 100 M28 -125 L-28 125" ${line}/>`,
};

const browser = await chromium.launch({ channel: 'msedge' });
const page = await browser.newPage({ viewport: { width: 1080, height: 1920 } });
for (const [name, icon] of Object.entries(icons)) {
  await page.setContent(`<body style="margin:0"><svg width="1080" height="1920" viewBox="-540 -960 1080 1920" style="display:block">
<rect x="-540" y="-960" width="1080" height="1920" fill="#0b1a2e"/>
<circle r="330" fill="#132c4b" stroke="#c8f53a" stroke-width="16"/><g transform="scale(1.15)">${icon}</g></svg>`);
  await page.screenshot({ path: join(out, `${name}.png`) });
}
await page.setViewportSize({ width: 1080, height: 300 });
await page.setContent(`<body style="margin:0;background:#1a1a1a;display:flex;justify-content:space-around;align-items:center;height:300px">` +
  Object.keys(icons).map((n) => `<div style="width:220px;height:220px;border-radius:50%;background:url(data:image/png;base64,__${n}__) center/220px auto"></div>`).join(''));
const { readFileSync } = await import('node:fs');
let html = await page.content();
for (const n of Object.keys(icons)) html = html.replace(`__${n}__`, readFileSync(join(out, `${n}.png`)).toString('base64'));
await page.setContent(html);
await page.screenshot({ path: join(out, 'preview.png') });
await browser.close();

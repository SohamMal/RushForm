// Three RUSHFORM profile-picture logo options. Run: node marketing/logo_options.mjs
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defs, faces, kart } from './mascot_art.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const { chromium } = createRequire(join(here, '..', 'apex_gp', 'node_modules', 'x.js'))('playwright');
const out = join(here, 'logo');
mkdirSync(out, { recursive: true });

const word = (x, y, size, text, fill = '#f4f6f2') => `<text x="${x}" y="${y}" text-anchor="middle" font-family="Arial Black, Arial" font-weight="900" font-style="italic" font-size="${size}" letter-spacing="-2" fill="${fill}">${text}</text>`;
const logos = {
  a: `<g transform="scale(.86)"><path d="M-108 34 L-40 -62 L-20 -62 L-88 34Z M-78 34 L-10 -62 L-2 -62 L-70 34Z" fill="#c8f53a" opacity=".9"/>
${word(14, 30, 108, 'R<tspan fill="#c8f53a">F</tspan>')}${word(0, 70, 27, 'RUSHFORM')}</g>`,
  b: `${word(-6, -4, 56, 'RUSH')}${word(6, 46, 56, 'FORM', '#c8f53a')}
<path d="M-70 -60 L34 -60 L28 -52 L-76 -52Z M-34 62 L76 62 L70 70 L-40 70Z" fill="#c8f53a"/>`,
  c: `<g transform="translate(0 -30) scale(.82)">${kart.head}${faces.happy.join('')}</g>${word(0, 62, 30, 'RUSH<tspan fill="#c8f53a">FORM</tspan>')}`,
};
const svg = (body) => `<svg width="1080" height="1080" viewBox="-110 -110 220 220" style="display:block">${defs}
<rect x="-110" y="-110" width="220" height="220" fill="url(#bg)"/>${body}</svg>`;

const browser = await chromium.launch({ channel: 'msedge' });
const page = await browser.newPage({ viewport: { width: 1080, height: 1080 } });
const shots = [];
for (const [name, body] of Object.entries(logos)) {
  await page.setContent(`<body style="margin:0">${svg(body)}`);
  shots.push((await page.screenshot({ path: join(out, `logo-${name}.png`) })).toString('base64'));
}
// Preview as Instagram shows it: large circle and tiny circle.
await page.setViewportSize({ width: 1080, height: 520 });
await page.setContent(`<body style="margin:0;background:#1a1a1a;color:#eee;font:28px sans-serif;display:flex;justify-content:space-around;align-items:center;height:520px">` +
  shots.map((s, i) => `<div style="text-align:center"><img src="data:image/png;base64,${s}" width="300" style="border-radius:50%"><br>${'ABC'[i]}<br><img src="data:image/png;base64,${s}" width="66" style="border-radius:50%;margin-top:14px"></div>`).join(''));
await page.screenshot({ path: join(out, 'preview.png') });
await browser.close();

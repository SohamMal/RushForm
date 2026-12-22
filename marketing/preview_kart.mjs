// The mascot sitting in its kart, original navy and lime, four faces.
// Run: node marketing/preview_kart.mjs  -> marketing/mascot/preview-kart.png
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defs, helmet, faces } from './mascot_art.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const { chromium } = createRequire(join(here, '..', 'apex_gp', 'node_modules', 'x.js'))('playwright');
const head = helmet.trim().split('\n').slice(1).join('\n');
const red = '#1d477a', dark = '#0e2748', white = '#f4f6f2', black = '#10141b';
const recolour = (s) => s;

// Front view: round wheels with rims either side, steering wheel in front with both gloves on it.
const wheel = (x, y, rx, ry) => `<ellipse cx="${x}" cy="${y}" rx="${rx}" ry="${ry}" fill="${black}" stroke="#56606e" stroke-width="3"/>
<ellipse cx="${x}" cy="${y}" rx="${rx * 0.56}" ry="${ry * 0.56}" fill="#c3cad3"/>
<path d="M${x} ${y - ry * 0.5} L${x} ${y + ry * 0.5} M${x - rx * 0.5} ${y} L${x + rx * 0.5} ${y}" stroke="#56606e" stroke-width="3"/>
<ellipse cx="${x}" cy="${y}" rx="${rx * 0.2}" ry="${ry * 0.2}" fill="#c8f53a"/>`;
const glove = (x) => `<circle cx="${x}" cy="86" r="10.5" fill="${white}" stroke="${black}" stroke-width="2.5"/>`;
const behind = `<ellipse cx="0" cy="119" rx="100" ry="6" fill="#000" opacity=".4"/>
${wheel(-66, 66, 15, 21)}${wheel(66, 66, 15, 21)}`;
const front = `<path d="M-46 66 Q0 60 46 66 L34 108 L-34 108Z" fill="${red}"/>
<path d="M-38 90 L-64 92 M38 90 L64 92" stroke="#8b94a1" stroke-width="6" stroke-linecap="round"/>
<rect x="-58" y="107" width="116" height="9" rx="4" fill="#c8f53a"/>
${wheel(-74, 90, 23, 29)}${wheel(74, 90, 23, 29)}
<ellipse cx="0" cy="86" rx="30" ry="23" fill="none" stroke="${black}" stroke-width="9"/>
<ellipse cx="0" cy="86" rx="34.5" ry="27.5" fill="none" stroke="#c3cad3" stroke-width="1.5"/>
<path d="M-28 86 L28 86 M0 86 L0 108" stroke="${black}" stroke-width="8" stroke-linecap="round"/>
<path d="M-7 63 L7 63" stroke="#c8f53a" stroke-width="8"/>
<circle cx="0" cy="86" r="11" fill="${black}" stroke="#c3cad3" stroke-width="1.5"/><text x="0" y="91" text-anchor="middle" font-family="Arial Black, Arial" font-size="14" font-style="italic" fill="${white}">R</text>
${glove(-30)}${glove(30)}`;

const card = ([name, face], i) => {
  const art = recolour(`${defs}<rect x="-135" y="-80" width="270" height="230" fill="url(#bg)"/>${behind}
<g transform="translate(0 -4)">${head}${faces[face].join('')}</g>${front}`)
    .replace(/id="(\w+)"/g, `id="$1${i}"`).replace(/url\(#(\w+)\)/g, `url(#$1${i})`);
  return `<figure style="margin:0;text-align:center"><svg width="460" height="430" viewBox="-105 -68 210 196" style="border-radius:24px">${art}</svg><figcaption>${name}</figcaption></figure>`;
};

const browser = await chromium.launch({ channel: 'msedge' });
const page = await browser.newPage({ viewport: { width: 1000, height: 1000 } });
await page.setContent(`<body style="margin:0;padding:20px;background:#111;color:#eee;font:24px sans-serif;display:grid;grid-template-columns:460px 460px;gap:20px 40px">
${[['Happy', 'happy'], ['Shocked', 'shocked'], ['Annoyed', 'annoyed'], ['Wink', 'wink']].map(card).join('')}`);
await page.screenshot({ path: join(here, 'mascot', 'preview-kart.png'), fullPage: true });
await browser.close();

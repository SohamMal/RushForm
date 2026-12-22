// Colour and body options for the mascot, side by side.
// Run: node marketing/preview_options.mjs  -> marketing/mascot/preview-options.png
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defs, helmet, faces } from './mascot_art.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const { chromium } = createRequire(join(here, '..', 'apex_gp', 'node_modules', 'x.js'))('playwright');
const head = helmet.trim().split('\n').slice(1).join('\n');

// shell light/mid/dark, chin top/bottom, eye colour, background
const colours = {
  '1. Racing red': ['#ff6b6b', '#d81f2a', '#8f0f18', '#ffffff', '#cfd6dd', '#ffffff', '#1b1f27'],
  '2. Black and gold': ['#4a4f59', '#1d2026', '#0b0c0f', '#ffd76a', '#d49a1e', '#ffcf4a', '#2a2d34'],
  '3. White and blue': ['#ffffff', '#e9eef4', '#b9c4d1', '#3aa0ff', '#1666d6', '#5fd0ff', '#10233f'],
  '4. Orange and navy': ['#ffb05c', '#ff7a1a', '#c94f00', '#24406e', '#10213f', '#ffa040', '#0d1b30'],
};

let n = 0;
// Every picture gets its own gradient ids so the colour sets do not leak into each other.
const picture = (c, body, face = 'happy', box = '-82 -70 164 190') => {
  const [a, b, d, chin1, chin2, eye, back] = colours[c], id = `p${n++}`;
  const svg = `${defs}<rect x="-100" y="-90" width="200" height="240" fill="${back}"/>${body.under ?? ''}
<g>${head}${faces[face].join('')}</g>${body.over ?? ''}`
    .replace(/#4d82bd/g, a).replace(/#1d477a/g, b).replace(/#0e2748/g, d)
    .replace(/#dcff62/g, chin1).replace(/#8fbf1c/g, chin2).replace(/#c8f53a/g, eye)
    .replace(/id="(\w+)"/g, `id="$1${id}"`).replace(/url\(#(\w+)\)/g, `url(#$1${id})`);
  return `<svg width="300" height="348" viewBox="${box}" style="border-radius:18px">${svg}</svg>`;
};

const shade = (cy) => `<ellipse cx="0" cy="${cy}" rx="38" ry="5" fill="#000" opacity=".35"/>`;
const hand = (x, y) => `<circle cx="${x}" cy="${y}" r="12" fill="#f4f6f2" stroke="#08121f" stroke-width="2"/>`;
const shoe = (x) => `<ellipse cx="${x}" cy="104" rx="17" ry="9" fill="#f4f6f2" stroke="#08121f" stroke-width="2"/>`;
const bodies = {
  'A. Floating hands, no body': { under: shade(100), over: hand(-58, 78) + hand(58, 70) },
  'B. Bean body': {
    under: `${shade(108)}${shoe(-18)}${shoe(18)}<path d="M-36 50 C-46 112 46 112 36 50Z" fill="#1d477a" stroke="#08121f" stroke-width="2"/><path d="M-9 62 L9 62 L5 96 L-5 96Z" fill="#c8f53a"/>`,
    over: hand(-46, 80) + hand(46, 80),
  },
  'C. Shoulders only': {
    under: `<path d="M-66 112 C-62 66 -34 56 0 56 C34 56 62 66 66 112Z" fill="#1d477a"/><path d="M-30 62 L-44 112 M30 62 L44 112" stroke="#c8f53a" stroke-width="9"/><path d="M0 62 L0 112" stroke="#f4f6f2" stroke-width="3"/>`,
  },
  'D. Sitting in a kart': {
    under: `${shade(110)}<rect x="-66" y="78" width="22" height="30" rx="8" fill="#08121f"/><rect x="44" y="78" width="22" height="30" rx="8" fill="#08121f"/><path d="M-48 72 L48 72 L36 102 L-36 102Z" fill="#1d477a"/><rect x="-56" y="96" width="112" height="9" rx="4" fill="#c8f53a"/>`,
    over: `<ellipse cx="0" cy="76" rx="24" ry="8" fill="none" stroke="#08121f" stroke-width="6"/>${hand(-24, 76)}${hand(24, 76)}`,
  },
};

const figure = (label, art) => `<figure style="margin:0;text-align:center">${art}<figcaption>${label}</figcaption></figure>`;
const row = (title, cells) => `<h2 style="font-size:24px;margin:8px 0">${title}</h2><div style="display:flex;gap:16px">${cells.join('')}</div>`;

const browser = await chromium.launch({ channel: 'msedge' });
const page = await browser.newPage({ viewport: { width: 1288, height: 700 } });
await page.setContent(`<body style="margin:0;padding:20px;background:#1a1a1a;color:#eee;font:20px sans-serif">
${row('Colours', Object.keys(colours).map((c) => figure(c, picture(c, {}, 'happy', '-82 -82 164 190'))))}
${row('Bodies (shown in colour 1)', Object.entries(bodies).map(([name, b]) => figure(name, picture('1. Racing red', b))))}`);
await page.screenshot({ path: join(here, 'mascot', 'preview-options.png'), fullPage: true });
await browser.close();

// Preview of the flat mascot with a small body, four poses.
// Run: node marketing/preview_body.mjs  -> marketing/mascot/preview-body.png
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defs, helmet, faces } from './mascot_art.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const { chromium } = createRequire(join(here, '..', 'apex_gp', 'node_modules', 'x.js'))('playwright');

// The helmet without its own ground shadow.
const head = helmet.trim().split('\n').slice(1).join('\n');

const suit = '#1d477a', lime = '#c8f53a', white = '#f4f6f2', black = '#08121f';
const limb = (d) => `<path d="${d}" fill="none" stroke="${suit}" stroke-width="15" stroke-linecap="round" stroke-linejoin="round"/>`;
const glove = (x, y) => `<circle cx="${x}" cy="${y}" r="10" fill="${white}"/>`;
const boot = (x) => `<path d="M${x - 14} 133 Q${x - 14} 120 ${x} 120 Q${x + 14} 120 ${x + 14} 133Z" fill="${black}"/><rect x="${x - 14}" y="131" width="28" height="4" rx="2" fill="${lime}"/>`;

const legs = `${limb('M-15 100 L-17 122')}${limb('M15 100 L17 122')}${boot(-18)}${boot(18)}`;
const torso = `<path d="M-30 62 Q0 52 30 62 L27 100 Q0 114 -27 100Z" fill="${suit}"/>
<path d="M-27 90 Q0 99 27 90 L27 97 Q0 106 -27 97Z" fill="${black}"/>
<rect x="-7" y="91" width="14" height="10" rx="2" fill="${lime}"/>
<path d="M-24 66 L-18 92 M24 66 L18 92" stroke="${lime}" stroke-width="4" fill="none"/>
<path d="M0 62 L0 90" stroke="${white}" stroke-width="2" opacity=".6"/>`;

const down = (s) => `${limb(`M${26 * s} 70 Q${44 * s} 76 ${43 * s} 94`)}${glove(43 * s, 98)}`;
const thumb = `${limb('M27 70 Q58 94 76 70')}${glove(77, 65)}<rect x="73" y="46" width="9" height="18" rx="4.5" fill="${white}"/>`;
const wave = `${limb("M-26 70 Q-60 82 -76 52")}${glove(-78, 46)}
<path d="M-93 40 Q-97 48 -93 58 M-87 28 Q-77 24 -69 30" stroke="${white}" stroke-width="3" fill="none" stroke-linecap="round" opacity=".7"/>`;
const hips = (s) => `${limb(`M${26 * s} 70 Q${58 * s} 80 ${30 * s} 92`)}${glove(28 * s, 93)}`;
const point = `${limb('M27 70 L82 66')}${glove(86, 66)}<rect x="90" y="61" width="18" height="8" rx="4" fill="${white}"/>`;

const poses = [
  ['Thumbs up', 'happy', down(-1), thumb],
  ['Waving hello', 'wink', wave, down(1)],
  ['Hands on hips (bugs)', 'annoyed', hips(-1), hips(1)],
  ['Pointing (look here)', 'shocked', down(-1), point],
];

const card = ([label, face, left, right]) => `<figure style="margin:0;text-align:center">
<svg width="480" height="490" viewBox="-93 -62 186 190" style="border-radius:24px">${defs}
<rect x="-100" y="-60" width="200" height="220" fill="#0b1a2e"/>
<ellipse cx="0" cy="113" rx="40" ry="5" fill="#000" opacity=".4"/>
<g transform="translate(0 56) scale(.78) translate(0 -62)">${legs}${torso}</g>
<g transform="translate(0 -4)">${head}${faces[face].join('')}</g>
<g transform="translate(0 56) scale(.78) translate(0 -62)">${left}${right}</g></svg>
<figcaption>${label}</figcaption></figure>`;

const browser = await chromium.launch({ channel: 'msedge' });
const page = await browser.newPage({ viewport: { width: 1040, height: 1100 } });
await page.setContent(`<body style="margin:0;padding:20px;background:#1a1a1a;color:#eee;font:24px sans-serif;display:grid;grid-template-columns:480px 480px;gap:20px 40px">
${poses.map(card).join('')}`);
await page.screenshot({ path: join(here, 'mascot', 'preview-body.png'), fullPage: true });
await browser.close();

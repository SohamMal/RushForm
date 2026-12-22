/**
 * Draws the Delhi Campus GP lap map (SVG, then PNG through Edge): campus buildings and lawns from
 * OpenStreetMap, the lap as built, corner numbers, landmarks and where each in-game picture is taken.
 * Run: node tools/delhi-map.mjs <outDir>
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { chromium } from 'playwright';

const out = process.argv[2];
const T = JSON.parse(readFileSync('src/content/tracks/delhi.json', 'utf8'));
const M = JSON.parse(readFileSync('src/render/track/delhiMap.json', 'utf8'));
const P = T.controlPoints;

// Lap distance along the line, measured from the start/finish line.
const cum = [0]; for (let i = 1; i <= P.length; i++) cum.push(cum[i - 1] + Math.hypot(P[i % P.length][0] - P[i - 1][0], P[i % P.length][1] - P[i - 1][1]));
const L = cum[P.length];
const at = (s) => { const d = ((s + T.startFinishS) % L + L) % L; let i = 0; while (cum[i + 1] < d) i++; const a = P[i], b = P[(i + 1) % P.length], f = (d - cum[i]) / (cum[i + 1] - cum[i]); return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, Math.atan2(b[1] - a[1], b[0] - a[0])]; };
const near = (x, y) => { let best = 0, bd = Infinity; for (let s = 0; s < L; s += 2) { const p = at(s), d = Math.hypot(p[0] - x, p[1] - y); if (d < bd) { bd = d; best = s; } } return best; };

const x0 = -760, x1 = 640, y0 = -260, y1 = 560, S = 1.15, W = (x1 - x0) * S, H = (y1 - y0) * S + 150;
const X = (x) => ((x - x0) * S).toFixed(1), Y = (y) => ((y1 - y) * S + 90).toFixed(1);
const path = (p, close = true) => 'M' + p.map((q) => `${X(q[0])},${Y(q[1])}`).join('L') + (close ? 'Z' : '');

const HERO = { 'Main Building': '#d9b48a', 'Dogra Hall': '#d9b48a', 'Central Library': '#e0a294', HPMC: '#d8202a', Nescafe: '#b3261e' };
let svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" font-family="Segoe UI, sans-serif">
<rect width="100%" height="100%" fill="#efe9dc"/>`;
for (const a of M.areas) svg += `<path d="${path(a.p)}" fill="${a.n === 'Red Square' ? '#c9806c' : /pitch|track/.test(a.k) ? '#a9cf8e' : '#c4dcae'}" stroke="none"/>`;
for (const b of M.buildings) {
  const hero = HERO[b.n], hostel = b.k === 'hostel' || /giri|Shivalik|Kumaon|Vindhyachal|Satpura|Udaigiri|Girnar|Himadri/.test(b.n);
  const fill = hero ?? (/Dronagiri|Saptagiri/.test(b.n) ? '#c0694a' : hostel ? '#e3c9a8' : '#cfc6b6');
  svg += `<path d="${path(b.p)}" fill="${fill}" stroke="#9c927f" stroke-width="0.8"/>`;
}
// The lap: run-off, road, kerb line, then the racing direction arrows.
const lap = []; for (let s = 0; s < L; s += 4) lap.push(at(s));
svg += `<path d="${path(lap)}" fill="none" stroke="#ffffff" stroke-width="${(T.barrierOffset * 2 * S).toFixed(1)}" stroke-linejoin="round" opacity="0.55"/>`;
svg += `<path d="${path(lap)}" fill="none" stroke="#2b2b2e" stroke-width="${(12.5 * S + 2).toFixed(1)}" stroke-linejoin="round"/>`;
svg += `<path d="${path(lap)}" fill="none" stroke="#c6f24e" stroke-width="2" stroke-linejoin="round" stroke-dasharray="10 14"/>`;
for (let s = 150; s < L; s += 300) { const [x, y, h] = at(s); svg += `<path d="M-7,-6 L7,0 L-7,6 Z" fill="#ffffff" transform="translate(${X(x)},${Y(y)}) rotate(${(-h * 180 / Math.PI).toFixed(1)})"/>`; }
// Start/finish line and the grid.
{ const [x, y, h] = at(0); svg += `<rect x="-3" y="-11" width="6" height="22" fill="url(#chk)" transform="translate(${X(x)},${Y(y)}) rotate(${(-h * 180 / Math.PI).toFixed(1)})"/>`; }
svg = svg.replace('<rect width', `<defs><pattern id="chk" width="6" height="6" patternUnits="userSpaceOnUse"><rect width="6" height="6" fill="#fff"/><rect width="3" height="3" fill="#000"/><rect x="3" y="3" width="3" height="3" fill="#000"/></pattern></defs><rect width`);

// Corners, in lap order, on the real junctions.
const CORNERS = [
  [497, 52, 'Main Gate', 1, 34], [470, 8, 'Main Road', 1, -30], [285, -65, 'Himadri Circle', -1, 34], [166, -103, 'Dogra Lane', 1, -30],
  [136, -14, 'Wind Tunnel', -1, 30], [20, -46, 'Red Square', -1, 30], [38, -136, 'Library Hairpin', 1, -30], [-30, -152, 'Library South', 1, -28],
  [-470, 66, 'Hostel Road', 1, 30], [-452, 148, 'Sapta', 1, 26], [-600, 190, 'Shivalik', 1, -28], [-575, 355, 'Vindhyachal', 1, 30],
  [-670, 395, 'Bhatnagar Circle', 1, -30], [-640, 482, 'Ring Road', 1, 30],
].map((c) => ({ c, s: near(c[0], c[1]) })).sort((a, b) => a.s - b.s);
CORNERS.forEach(({ c, s }, i) => {
  const [x, y, h] = at(s), nx = -Math.sin(h) * c[4], ny = Math.cos(h) * c[4], lx = Number(X(x + nx)), ly = Number(Y(y + ny));
  svg += `<line x1="${X(x)}" y1="${Y(y)}" x2="${lx}" y2="${ly}" stroke="#2b2b2e" stroke-width="1"/>`;
  svg += `<circle cx="${lx}" cy="${ly}" r="13" fill="#c6f24e" stroke="#1a1a1a" stroke-width="1.5"/><text x="${lx}" y="${ly + 4.5}" font-size="13" font-weight="800" text-anchor="middle" fill="#111">${i + 1}</text>`;
  svg += `<text x="${lx}" y="${ly + 28}" font-size="12.5" font-weight="700" text-anchor="middle" fill="#222" stroke="#efe9dc" stroke-width="3" paint-order="stroke">${c[2]}</text>`;
});

// Landmarks.
const LAND = [
  [80, -15, 'MAIN BUILDING', 'Wind Tunnel + Café Coffee Day'], [62, -85, 'DOGRA HALL', ''], [-12, -100, 'CENTRAL LIBRARY', 'bridge over the track'],
  [5, -55, 'RED SQUARE', 'Amul · Nescafé'], [-390, 165, 'DRONAGIRI · SAPTAGIRI', ''], [-530, 230, 'SHIVALIK', ''], [549, -23, 'HIMADRI', ''],
  [-330, 410, 'OUTER RING ROAD', 'start / finish straight'], [-90, -215, 'SPORTS GROUNDS', ''], [-500, 330, 'VINDHYACHAL', ''], [-590, 420, 'KUMAON', ''],
];
for (const [x, y, a, b] of LAND) {
  svg += `<text x="${X(x)}" y="${Y(y)}" font-size="13" font-weight="800" letter-spacing="1" text-anchor="middle" fill="#3b3226" stroke="#ffffffcc" stroke-width="3.5" paint-order="stroke">${a}</text>`;
  if (b) svg += `<text x="${X(x)}" y="${Number(Y(y)) + 15}" font-size="11" text-anchor="middle" fill="#5a4e3e" stroke="#ffffffcc" stroke-width="3" paint-order="stroke">${b}</text>`;
}

// Where each picture is taken: camera dots with their picture numbers.
const CAMS = [[-75, 260, 'start'], [490, 40, 'gate'], [292, -74, 'himadri'], [125, -18, 'tunnel'], [84, -30, 'in tunnel'], [26, -84, 'amul'], [30, -100, 'bridge'], [-300, 95, 'drona'], [-470, 160, 'shivalik']];
CAMS.forEach(([x, y], i) => { svg += `<rect x="${Number(X(x)) - 10}" y="${Number(Y(y)) - 8}" width="20" height="16" rx="3" fill="#1d4fa8" stroke="#fff" stroke-width="1.5"/><text x="${X(x)}" y="${Number(Y(y)) + 4.5}" font-size="11" font-weight="800" text-anchor="middle" fill="#fff">P${i + 1}</text>`; });

// Zoomed panel of the campus centre: Wind Tunnel, Red Square, the library (left out with NOINSET=1).
if (!process.env.NOINSET)
{
  const ix0 = -70, ix1 = 200, iy0 = -175, iy1 = 45, k = 3.1, ox = W - (ix1 - ix0) * k - 24, oy = 100;
  const x = (v) => (ox + (v - ix0) * k).toFixed(1), y = (v) => (oy + (iy1 - v) * k).toFixed(1);
  const pth = (p, close = true) => 'M' + p.map((q) => `${x(q[0])},${y(q[1])}`).join('L') + (close ? 'Z' : '');
  svg += `<clipPath id="ic"><rect x="${ox}" y="${oy}" width="${(ix1 - ix0) * k}" height="${(iy1 - iy0) * k}"/></clipPath>`;
  svg += `<rect x="${ox - 4}" y="${oy - 4}" width="${(ix1 - ix0) * k + 8}" height="${(iy1 - iy0) * k + 8}" fill="#15181c" rx="6"/><g clip-path="url(#ic)"><rect x="${ox}" y="${oy}" width="${(ix1 - ix0) * k}" height="${(iy1 - iy0) * k}" fill="#efe9dc"/>`;
  for (const a of M.areas) svg += `<path d="${pth(a.p)}" fill="${a.n === 'Red Square' ? '#c9806c' : '#c4dcae'}"/>`;
  for (const b of M.buildings) svg += `<path d="${pth(b.p)}" fill="${HERO[b.n] ?? '#cfc6b6'}" stroke="#8c836f" stroke-width="1"/>`;
  svg += `<path d="${pth(lap)}" fill="none" stroke="#2b2b2e" stroke-width="${(12.5 * k).toFixed(1)}" stroke-linejoin="round"/>`;
  svg += `<path d="${pth(lap)}" fill="none" stroke="#c6f24e" stroke-width="2.5" stroke-dasharray="12 14"/>`;
  for (let s2 = 0; s2 < L; s2 += 40) { const [px, py, h] = at(s2); if (px > ix0 && px < ix1 && py > iy0 && py < iy1) svg += `<path d="M-8,-7 L8,0 L-8,7 Z" fill="#fff" transform="translate(${x(px)},${y(py)}) rotate(${(-h * 180 / Math.PI).toFixed(1)})"/>`; }
  // The library bridge and the tunnel roof drawn over the road.
  svg += `<path d="${pth([[59, 37], [99, -69]], false)}" stroke="#7a6a55" stroke-width="${21 * k}" opacity="0.45" fill="none"/>`;
  const T = [[80, -15, 'MAIN BUILDING', 'drive under it: the Wind Tunnel'], [80, -40, '', 'Café Coffee Day'], [70, -95, 'DOGRA HALL', ''], [-25, -100, 'CENTRAL LIBRARY', ''], [-5, -40, 'RED SQUARE', 'Amul · Nescafé'], [32, -82, '', 'library bridge'], [150, -130, 'to Himadri', '']];
  for (const [px, py, a, b] of T) { if (a) svg += `<text x="${x(px)}" y="${y(py)}" font-size="15" font-weight="800" text-anchor="middle" fill="#2e271e" stroke="#fffc" stroke-width="4" paint-order="stroke">${a}</text>`; if (b) svg += `<text x="${x(px)}" y="${Number(y(py)) + (a ? 17 : 0)}" font-size="12.5" text-anchor="middle" fill="#4a3f30" stroke="#fffc" stroke-width="3.5" paint-order="stroke">${b}</text>`; }
  CORNERS.forEach(({ c, s: cs }, i) => { const [px, py] = at(cs); if (px > ix0 && px < ix1 && py > iy0 && py < iy1) svg += `<circle cx="${x(px + c[4] * 0.45)}" cy="${y(py)}" r="14" fill="#c6f24e" stroke="#111" stroke-width="1.5"/><text x="${x(px + c[4] * 0.45)}" y="${Number(y(py)) + 5}" font-size="14" font-weight="800" text-anchor="middle">${i + 1}</text>`; });
  svg += `</g><text x="${ox + 8}" y="${oy + 20}" font-size="14" font-weight="800" fill="#15181c">CAMPUS CENTRE</text>`;
}

// Title, key and scale.
const km = (L / 1000).toFixed(2);
svg += `<rect x="0" y="0" width="${W}" height="78" fill="#15181c"/>
<text x="26" y="44" font-size="30" font-weight="900" font-style="italic" fill="#fff">DELHI CAMPUS <tspan fill="#c6f24e">GP</tspan></text>
<text x="28" y="66" font-size="13" fill="#b9c0c8" letter-spacing="1">LAP ${km} KM · 14 CORNERS · CLOCKWISE · PROTOTYPE LAYOUT</text>
<g transform="translate(${W - 520},26)" font-size="12" fill="#e8ecef">
<rect width="20" height="8" y="2" fill="#2b2b2e" stroke="#c6f24e"/><text x="28" y="10">track</text>
<circle cx="100" cy="6" r="7" fill="#c6f24e"/><text x="112" y="10">corner</text>
<rect x="170" y="-2" width="18" height="14" rx="3" fill="#1d4fa8"/><text x="196" y="10">picture</text>
<rect x="260" width="14" height="12" fill="#c0694a"/><text x="280" y="10">brick hostel</text>
<rect x="370" width="14" height="12" fill="#d9b48a"/><text x="390" y="10">built in detail</text>
</g>
<g transform="translate(${W - 160},${H - 34})"><rect width="${(200 * S).toFixed(0)}" height="6" fill="#2b2b2e"/><text y="-6" font-size="11" fill="#333">200 m</text></g>
<text x="16" y="${H - 14}" font-size="10.5" fill="#6b6355">Buildings and lawns © OpenStreetMap contributors. Road widths not to scale.</text>
</svg>`;
writeFileSync(`${out}/lap-map.svg`, svg);
const b = await chromium.launch({ channel: 'msedge', headless: true });
const p = await b.newPage({ viewport: { width: Math.ceil(W), height: Math.ceil(H) }, deviceScaleFactor: 1.5 });
await p.setContent(`<html><body style="margin:0">${svg}</body></html>`);
await p.screenshot({ path: `${out}/lap-map.png` });
await b.close();
console.log('lap', km, 'km');

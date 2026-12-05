// Converts a TUMFTM racetrack-database centreline CSV (LGPL-3.0,
// https://github.com/TUMFTM/racetrack-database) into an Apex GP track JSON.
// Usage: node tools/import_tumftm_track.mjs <in.csv> <out.json> <id> "<name>" [stride]
import { readFileSync, writeFileSync } from 'node:fs';

const [inPath, outPath, id, name, strideArg] = process.argv.slice(2);
if (!inPath || !outPath || !id || !name) {
  console.error('usage: import_tumftm_track.mjs <in.csv> <out.json> <id> <name> [stride]');
  process.exit(1);
}
const stride = Number(strideArg ?? 3);

const rows = readFileSync(inPath, 'utf8')
  .split(/\r?\n/)
  .filter((l) => l.trim() && !l.startsWith('#'))
  .map((l) => l.split(',').map(Number));
const n = rows.length;

// Light 5-tap smoothing removes survey noise before downsampling.
const sm = rows.map((_, i) => {
  let x = 0, y = 0;
  const w = [1, 2, 3, 2, 1];
  for (let k = -2; k <= 2; k++) { const r = rows[(i + k + n) % n]; x += r[0] * w[k + 2]; y += r[1] * w[k + 2]; }
  return [x / 9, y / 9];
});

// Shift so the start/finish (first TUMFTM point) sits at the origin.
const [ox, oy] = sm[0];
const pts = [];
for (let i = 0; i < n; i += stride) pts.push([+(sm[i][0] - ox).toFixed(2), +(sm[i][1] - oy).toFixed(2)]);

// Arc length and curvature on the smoothed polyline, for gravel placement.
const m = sm.length;
const s = new Float64Array(m);
for (let i = 1; i < m; i++) s[i] = s[i - 1] + Math.hypot(sm[i][0] - sm[i - 1][0], sm[i][1] - sm[i - 1][1]);
const length = s[m - 1] + Math.hypot(sm[0][0] - sm[m - 1][0], sm[0][1] - sm[m - 1][1]);
const curv = sm.map((_, i) => {
  const a = sm[(i - 3 + m) % m], b = sm[i], c = sm[(i + 3) % m];
  const cross = (b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]);
  const la = Math.hypot(b[0] - a[0], b[1] - a[1]), lb = Math.hypot(c[0] - b[0], c[1] - b[1]), lc = Math.hypot(c[0] - a[0], c[1] - a[1]);
  return (2 * cross) / (la * lb * lc || 1);
});

// Gravel on the outside of every corner tighter than ~R 150 m, extended
// into the braking/exit run-off.
const zones = [];
let i = 0;
while (i < m) {
  if (Math.abs(curv[i]) < 1 / 150) { i++; continue; }
  const start = i; let sum = 0;
  while (i < m && Math.abs(curv[i]) >= 1 / 150) { sum += curv[i]; i++; }
  const from = Math.max(0, s[start] - 40), to = Math.min(length - 1, s[i - 1] + 80);
  const side = sum > 0 ? 'right' : 'left'; // turning left → outside is right
  const prev = zones[zones.length - 1];
  if (prev && from <= prev.to && prev.side === side) prev.to = Math.round(to);
  else zones.push({ from: Math.round(from), to: Math.round(to), side });
}

const widths = rows.map((r) => r[2] + r[3]);
const width = +(widths.reduce((a, b) => a + b, 0) / n).toFixed(1);

const def = {
  schemaVersion: 1,
  id,
  name,
  description: `Layout from TUMFTM racetrack-database (LGPL-3.0), ${n} points, smoothed and resampled every ${stride}. Flat (no elevation). Constant width = mean surveyed width.`,
  controlPoints: pts,
  sampleSpacing: 1.0,
  width,
  kerb: { width: 1.2, minCurvature: 0.009, extend: 12 },
  runoffSurface: 'grass',
  gravelZones: zones,
  barrierOffset: 24,
  startFinishS: 0,
  sectorS: [Math.round(length / 3), Math.round((2 * length) / 3)],
  gridOffset: 40,
};
writeFileSync(outPath, JSON.stringify(def, null, 2) + '\n');
console.log(JSON.stringify({ points: pts.length, length: Math.round(length), width, zones }, null, 0));

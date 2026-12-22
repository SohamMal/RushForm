/**
 * Writes src/content/tracks/mumbai.json: an original street circuit (not a surveyed road), drawn as straight
 * streets joined by round corners so the landmarks of south Mumbai follow each other in one lap.
 * Run: node tools/build-mumbai.mjs
 */
import { writeFileSync } from 'node:fs';

/** Street corners [x east, y north, corner radius] in metres, clockwise; the lap starts going south from the first. */
const CORNERS = [
  [400, 480, 55], // onto the main straight, beside the great station
  [400, -330, 38], [560, -400, 42], // down to the harbour
  [592, -800, 34], // the arch and the palace hotel, then west
  [270, -800, 80], [130, -715, 70], [-40, -835, 75], // old-town esses
  [-440, -800, 32], // the point: hairpin onto the sea front
  [-478, -450, 900], [-486, -90, 900], [-560, 200, 620], // the long curve of the bay
  [-745, 440, 75], // onto the sea bridge
  [-745, 980, 60], [-330, 1000, 40], [-300, 890, 38], // beside the local trains
  [70, 745, 70], [130, 600, 45], [320, 585, 60], // under the metro and the rail bridge
];

const n = CORNERS.length, pts = [];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1]], len = (a) => Math.hypot(a[0], a[1]);
for (let i = 0; i < n; i++) {
  const p = CORNERS[i], a = CORNERS[(i + n - 1) % n], b = CORNERS[(i + 1) % n];
  const u = sub(a, p), v = sub(b, p), lu = len(u), lv = len(v);
  u[0] /= lu; u[1] /= lu; v[0] /= lv; v[1] /= lv;
  const half = Math.acos(Math.max(-1, Math.min(1, u[0] * v[0] + u[1] * v[1]))) / 2;
  const t = Math.min(p[2] / Math.tan(half), lu * 0.49, lv * 0.49), r = t * Math.tan(half);
  const m = [u[0] + v[0], u[1] + v[1]], lm = len(m), d = r / Math.sin(half);
  const c = [p[0] + (m[0] / lm) * d, p[1] + (m[1] / lm) * d];
  const a0 = Math.atan2(p[1] + u[1] * t - c[1], p[0] + u[0] * t - c[0]);
  let da = Math.atan2(p[1] + v[1] * t - c[1], p[0] + v[0] * t - c[0]) - a0;
  while (da > Math.PI) da -= 2 * Math.PI;
  while (da < -Math.PI) da += 2 * Math.PI;
  const k = Math.max(3, Math.ceil(Math.abs(da) * r / 4));
  for (let j = 0; j <= k; j++) pts.push([c[0] + Math.cos(a0 + (da * j) / k) * r, c[1] + Math.sin(a0 + (da * j) / k) * r]);
}
// Even 2 m steps, then a moving average so the steering builds up gradually into each corner.
const seg = pts.map((p, i) => len(sub(pts[(i + 1) % pts.length], p))), total = seg.reduce((x, y) => x + y, 0);
const N = Math.round(total / 2), even = [];
for (let i = 0, k = 0, at = 0; i < N; i++) {
  const s = (i * total) / N;
  while (at + seg[k] < s) at += seg[k++];
  const f = (s - at) / (seg[k] || 1), p = pts[k], q = pts[(k + 1) % pts.length];
  even.push([p[0] + (q[0] - p[0]) * f, p[1] + (q[1] - p[1]) * f]);
}
let line = even;
for (let pass = 0; pass < 2; pass++) line = line.map((_, i) => {
  let x = 0, y = 0;
  for (let j = -7; j <= 7; j++) { const p = line[(i + j + N) % N]; x += p[0]; y += p[1]; }
  return [x / 15, y / 15];
});
// Begin at the top of the main straight, one control point every 14 m.
const first = line.findIndex((p) => p[0] > 399 && p[1] < 400 && p[1] > 390);
const step = N / Math.round(N / 7), control = [];
for (let i = 0; i < Math.round(N / 7); i++) control.push(line[(first + Math.round(i * step)) % N].map((v) => +v.toFixed(2)));
const def = {
  schemaVersion: 1, id: 'mumbai', name: 'Mumbai Street Circuit',
  description: 'Original street circuit inspired by south Mumbai (tools/build-mumbai.mjs). Flat. Not a surveyed road layout.',
  controlPoints: control, sampleSpacing: 1, width: 12.5,
  kerb: { width: 1.1, minCurvature: 0.009, extend: 10 },
  runoffSurface: 'grass', pavedRunoff: 5, gravelApron: 0, gravelZones: [],
  barrierOffset: 16, startFinishS: 300, sectorS: [1750, 3500], gridOffset: 40,
  pit: { entryS: -300, exitS: 290, wallRight: 10, fastLane: 4.6, workLane: 6.2, boxCount: 10, boxSpacing: 22, firstBoxS: -125, speedKph: 80, blend: 80 },
};
writeFileSync(new URL('../src/content/tracks/mumbai.json', import.meta.url), JSON.stringify(def, null, 1).replace(/\[\s+(-?[\d.]+),\s+(-?[\d.]+)\s+\]/g, '[$1, $2]') + '\n');
console.log(`${control.length} points, ${total.toFixed(0)} m`);

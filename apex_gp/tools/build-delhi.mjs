/**
 * Writes src/content/tracks/delhi.json: an original street circuit (not a surveyed road), drawn as straight
 * streets joined by round corners along real roads of the IIT Delhi campus (OpenStreetMap), with corners rounded for racing.
 * Run: node tools/build-delhi.mjs
 */
import { writeFileSync } from 'node:fs';

/** Street corners [x east, y north, corner radius] in metres, clockwise; the lap starts going south from the first. */
const CORNERS = [
  // Corners sit on the real junctions of the campus map (OpenStreetMap), metres east/north of the main building area.
  [-640, 482, 40], // JC Bose Marg onto the Outer Ring Road, beside the flyover
  [-360, 370, 600], [50, 215, 900], // Outer Ring Road: the start straight
  [497, 52, 42], // in at the main gate
  [470, 8, 34], // onto IIT Delhi Main Road
  [285, -65, 160], // Himadri Circle
  [166, -103, 16], // off the main road, up the lane east of Dogra Hall
  [136, -14, 14], // left, straight west through the Wind Tunnel under the main building, Cafe Coffee Day beside it
  [20, -46, 12], // out of the tunnel, left down past Red Square (Amul, Nescafe) between Dogra Hall and the library
  [27, -88, 10], // through the gap, under the library bridge
  [38, -136, 14], // library hairpin back onto the main road, south of the library
  [-30, -152, 30], // along the library's south side
  [-320, 10, 220], // along the sports complex
  [-470, 66, 32], // up Boys Hostel Road
  [-452, 148, 26], [-600, 190, 30], // between Saptagiri and Shivalik
  [-590, 300, 120], [-575, 355, 30], // M. Visvesvaraya Marg past Vindhyachal
  [-670, 395, 30], // S.S. Bhatnagar Circle, Kumaon on the right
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
  for (let j = -3; j <= 3; j++) { const p = line[(i + j + N) % N]; x += p[0]; y += p[1]; }
  return [x / 7, y / 7];
});
// Begin at the top of the main straight, one control point every 14 m.
const first = line.findIndex((p) => p[0] > -365 && p[0] < -355 && p[1] > 360);
const step = N / Math.round(N / 5), control = [];
for (let i = 0; i < Math.round(N / 5); i++) control.push(line[(first + Math.round(i * step)) % N].map((v) => +v.toFixed(2)));
const def = {
  schemaVersion: 1, id: 'delhi', name: 'IIT Delhi Campus Circuit',
  description: 'Original street circuit on the IIT Delhi campus roads (tools/build-delhi.mjs). Flat. Not a surveyed road layout.',
  controlPoints: control, sampleSpacing: 1, width: 12.5,
  kerb: { width: 1.1, minCurvature: 0.009, extend: 10 },
  runoffSurface: 'grass', pavedRunoff: 5, gravelApron: 0, gravelZones: [],
  // The line is under the main gate, just after the turn in from the ring road; the grid waits on the ring road before that turn.
  barrierOffset: 13, startFinishS: 990, sectorS: [980, 1960], gridOffset: 170,
  pit: { entryS: -990, exitS: -400, wallRight: 10, fastLane: 4.6, workLane: 6.2, boxCount: 10, boxSpacing: 22, firstBoxS: -815, speedKph: 80, blend: 80 },
};
writeFileSync(new URL('../src/content/tracks/delhi.json', import.meta.url), JSON.stringify(def, null, 1).replace(/\[\s+(-?[\d.]+),\s+(-?[\d.]+)\s+\]/g, '[$1, $2]') + '\n');
console.log(`${control.length} points, ${total.toFixed(0)} m`);
// Where each corner falls on the lap (m after the line), for placing things.
{ let s = 0; const P = control, at = P.map((p, i) => { const r = s; s += len(sub(P[(i + 1) % P.length], p)); return r; });
  for (const c of CORNERS) { let b = 0; P.forEach((p, i) => { if (len(sub(p, c)) < len(sub(P[b], c))) b = i; }); console.log(c.join(','), '->', Math.round((at[b] - def.startFinishS + s) % s)); } }

const sub = (a, b) => [a[0] - b[0], a[1] - b[1]], len = (a) => Math.hypot(a[0], a[1]);

/**
 * Shared by the India universe lap builders: turns street corners into an even, smoothed centreline.
 * corners: [x east, y north, radius] clockwise. startAt(p) picks the start point of the lap.
 * Returns control points (one every 14 m) and the s of each corner apex, for placing scenery.
 */
export function cityLap(CORNERS, startAt) {
const n = CORNERS.length, pts = [];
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
  const first = line.findIndex(startAt);
  const step = N / Math.round(N / 7), control = [];
  for (let i = 0; i < Math.round(N / 7); i++) control.push(line[(first + Math.round(i * step)) % N].map((v) => +v.toFixed(2)));
  
  // s of each corner: the nearest point of the even line, counted from the start.
  const apex = CORNERS.map(([x, y]) => { let best = 0, d = 1e9; line.forEach((p, i) => { const e = Math.hypot(p[0] - x, p[1] - y); if (e < d) { d = e; best = i; } }); return Math.round((((best - first + N) % N) * total) / N); });
  return { control, total, apex };
}

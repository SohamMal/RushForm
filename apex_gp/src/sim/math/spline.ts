/**
 * Closed centripetal Catmull-Rom spline in the physics XY plane, resampled at
 * (approximately) uniform arc length. Pure data, no rendering dependency.
 */
export interface SampledPath {
  /** Number of samples; segment i joins sample i and (i+1) % count. */
  count: number;
  length: number;
  x: Float64Array;
  y: Float64Array;
  z: Float64Array;
  /** Unit tangent. */
  tx: Float64Array;
  ty: Float64Array;
  /** Arc length at each sample. */
  s: Float64Array;
  /** Signed curvature (1/m, positive = turning left). */
  curvature: Float64Array;
}

function catmull(p0: number, p1: number, p2: number, p3: number, t0: number, t1: number, t2: number, t3: number, t: number): number {
  // Barry-Goldman pyramidal formulation of non-uniform Catmull-Rom.
  const a1 = ((t1 - t) / (t1 - t0)) * p0 + ((t - t0) / (t1 - t0)) * p1;
  const a2 = ((t2 - t) / (t2 - t1)) * p1 + ((t - t1) / (t2 - t1)) * p2;
  const a3 = ((t3 - t) / (t3 - t2)) * p2 + ((t - t2) / (t3 - t2)) * p3;
  const b1 = ((t2 - t) / (t2 - t0)) * a1 + ((t - t0) / (t2 - t0)) * a2;
  const b2 = ((t3 - t) / (t3 - t1)) * a2 + ((t - t1) / (t3 - t1)) * a3;
  return ((t2 - t) / (t2 - t1)) * b1 + ((t - t1) / (t2 - t1)) * b2;
}

export function sampleClosedSpline(points: readonly (readonly number[])[], spacing: number): SampledPath {
  const n = points.length;
  if (n < 4) throw new Error('Closed spline needs at least 4 control points');
  // Dense evaluation first.
  const dense: number[][] = [];
  const perSeg = 64;
  for (let i = 0; i < n; i++) {
    const P = [points[(i - 1 + n) % n], points[i], points[(i + 1) % n], points[(i + 2) % n]];
    const t0 = 0;
    const d = (a: readonly number[], b: readonly number[]) => Math.pow(Math.hypot(b[0] - a[0], b[1] - a[1]), 0.5) || 1e-6;
    const t1 = t0 + d(P[0], P[1]);
    const t2 = t1 + d(P[1], P[2]);
    const t3 = t2 + d(P[2], P[3]);
    for (let k = 0; k < perSeg; k++) {
      const t = t1 + ((t2 - t1) * k) / perSeg;
      const zz = catmull(P[0][2] ?? 0, P[1][2] ?? 0, P[2][2] ?? 0, P[3][2] ?? 0, t0, t1, t2, t3, t);
      dense.push([
        catmull(P[0][0], P[1][0], P[2][0], P[3][0], t0, t1, t2, t3, t),
        catmull(P[0][1], P[1][1], P[2][1], P[3][1], t0, t1, t2, t3, t),
        zz,
      ]);
    }
  }
  // Cumulative length of the dense polyline.
  const m = dense.length;
  const cum = new Float64Array(m + 1);
  for (let i = 0; i < m; i++) {
    const a = dense[i], b = dense[(i + 1) % m];
    cum[i + 1] = cum[i] + Math.hypot(b[0] - a[0], b[1] - a[1]);
  }
  const length = cum[m];
  const count = Math.max(16, Math.round(length / spacing));
  const step = length / count;
  const x = new Float64Array(count), y = new Float64Array(count), z = new Float64Array(count), s = new Float64Array(count);
  let j = 0;
  for (let i = 0; i < count; i++) {
    const target = i * step;
    while (cum[j + 1] < target) j++;
    const a = dense[j], b = dense[(j + 1) % m];
    const u = (target - cum[j]) / (cum[j + 1] - cum[j] || 1);
    x[i] = a[0] + (b[0] - a[0]) * u;
    y[i] = a[1] + (b[1] - a[1]) * u;
    z[i] = a[2] + (b[2] - a[2]) * u;
    s[i] = target;
  }
  const tx = new Float64Array(count), ty = new Float64Array(count), curvature = new Float64Array(count);
  for (let i = 0; i < count; i++) {
    const p = (i - 1 + count) % count, q = (i + 1) % count;
    const dx = x[q] - x[p], dy = y[q] - y[p];
    const l = Math.hypot(dx, dy) || 1;
    tx[i] = dx / l; ty[i] = dy / l;
  }
  for (let i = 0; i < count; i++) {
    const p = (i - 1 + count) % count, q = (i + 1) % count;
    // Signed curvature from heading change over 2 steps.
    const h0 = Math.atan2(ty[p], tx[p]), h1 = Math.atan2(ty[q], tx[q]);
    let dh = h1 - h0;
    if (dh > Math.PI) dh -= 2 * Math.PI; else if (dh < -Math.PI) dh += 2 * Math.PI;
    curvature[i] = dh / (2 * step);
  }
  return { count, length, x, y, z, tx, ty, s, curvature };
}

import type { TrackModel } from './trackModel';

/**
 * Approximate racing line: the minimum-curvature path inside the track ("elastic band").
 * Points sit on the centreline normals; each iteration pulls every point towards the midpoint of
 * its neighbours (which straightens the path, so corners are cut and entries/exits swing wide),
 * then clamps it inside the usable width. This is the classic geometric approximation of the
 * racing line, without speed/braking effects. Used to place the rubbered line and skid marks
 * (rendering only for now; a future AI driver can reuse it).
 *
 * Returns the lateral offset (m, + = left) for each path sample.
 */
export function racingLineOffsets(track: TrackModel, margin = 1.3, step = 4, iterations = 600): Float32Array {
  const p = track.path, n = p.count;
  const stride = Math.max(1, Math.round(step / track.segmentLength));
  const m = Math.floor(n / stride);
  const maxOff = track.def.width / 2 - margin;
  const cx = new Float64Array(m), cy = new Float64Array(m), nx = new Float64Array(m), ny = new Float64Array(m);
  for (let k = 0; k < m; k++) {
    const i = k * stride;
    cx[k] = p.x[i]; cy[k] = p.y[i]; nx[k] = -p.ty[i]; ny[k] = p.tx[i];
  }
  const off = new Float64Array(m);
  for (let it = 0; it < iterations; it++) {
    for (let k = 0; k < m; k++) {
      const a = (k - 1 + m) % m, b = (k + 1) % m;
      const ax = cx[a] + nx[a] * off[a], ay = cy[a] + ny[a] * off[a];
      const bx = cx[b] + nx[b] * off[b], by = cy[b] + ny[b] * off[b];
      // Move along this point's normal towards the neighbours' midpoint.
      const mx = (ax + bx) / 2 - cx[k], my = (ay + by) / 2 - cy[k];
      const target = mx * nx[k] + my * ny[k];
      off[k] = Math.max(-maxOff, Math.min(maxOff, off[k] + 0.5 * (target - off[k])));
    }
  }
  // Back to every path sample (linear interpolation, wrapping).
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const f = i / stride, k0 = Math.floor(f) % m, k1 = (k0 + 1) % m, u = f - Math.floor(f);
    out[i] = off[k0] * (1 - u) + off[k1] * u;
  }
  return out;
}

/**
 * Signed curvature (1/m, + = left) of the racing line at each path sample, from the circle through
 * the line points `chord` metres either side.
 */
export function racingLineCurvature(track: TrackModel, off: ArrayLike<number>, chord = 12): Float32Array {
  const p = track.path, n = p.count;
  const h = Math.max(1, Math.round(chord / track.segmentLength));
  const px = (i: number) => p.x[i] - p.ty[i] * off[i], py = (i: number) => p.y[i] + p.tx[i] * off[i];
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const a = (i - h + n) % n, c = (i + h) % n;
    const ax = px(a), ay = py(a), bx = px(i), by = py(i), cx = px(c), cy = py(c);
    const cross = (bx - ax) * (cy - by) - (by - ay) * (cx - bx);
    const d = Math.hypot(bx - ax, by - ay) * Math.hypot(cx - bx, cy - by) * Math.hypot(cx - ax, cy - ay);
    out[i] = d > 1e-9 ? (2 * cross) / d : 0;
  }
  return out;
}

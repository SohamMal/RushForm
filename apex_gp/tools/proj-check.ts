/** One-off: the grid search in TrackModel.project must match the reference loop exactly. */
import { loadTrack } from '../src/sim/factory';
import { createProjection } from '../src/sim/track/trackModel';
const t = loadTrack().fork();
const T = t as unknown as { path: { count: number; x: Float64Array; y: Float64Array }; projectOnSegment(i: number, x: number, y: number, o: unknown): number; gx0: number; gy0: number; cell: number; gw: number; gh: number; cellStart: Int32Array; cellItems: Int32Array; length: number };
function ref(x: number, y: number, hint: number) {
  const c = Math.floor((x - T.gx0) / T.cell), r = Math.floor((y - T.gy0) / T.cell);
  let best = Infinity, bestSeg = -1; const tmp = createProjection(); const n = T.path.count; const segLen = T.length / n;
  if (c >= 0 && r >= 0 && c < T.gw && r < T.gh) for (let rr = Math.max(0, r - 1); rr <= Math.min(T.gh - 1, r + 1); rr++) for (let cc = Math.max(0, c - 1); cc <= Math.min(T.gw - 1, c + 1); cc++) {
    const b = rr * T.gw + cc;
    for (let k = T.cellStart[b]; k < T.cellStart[b + 1]; k++) { const seg = T.cellItems[k]; let d = Math.sqrt(T.projectOnSegment(seg, x, y, tmp)); if (hint >= 0) { let di = Math.abs(seg - hint); if (di > n / 2) di = n - di; d += di * segLen * 0.01; } if (d < best) { best = d; bestSeg = seg; } }
  }
  if (bestSeg < 0) for (let i = 0; i < n; i++) { const d = T.projectOnSegment(i, x, y, tmp); if (d < best) { best = d; bestSeg = i; } }
  const o = createProjection(); T.projectOnSegment(bestSeg, x, y, o); return o;
}
let seed = 7; const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
let bad = 0; const n = T.path.count; const out = createProjection(); const N = 300000;
for (let k = 0; k < N; k++) {
  const i = Math.floor(rnd() * n); const spread = k % 2 ? 60 : 8;
  const x = T.path.x[i] + (rnd() - 0.5) * spread, y = T.path.y[i] + (rnd() - 0.5) * spread;
  // hints: none, near the true spot (typical), or random (stress)
  const m = k % 3; const hint = m === 0 ? -1 : m === 1 ? (i + Math.floor((rnd() - 0.5) * 10) + n) % n : Math.floor(rnd() * n);
  (t as unknown as { hints: Int32Array }).hints[0] = hint;
  t.project(x, y, out, hint < 0 ? -1 : 0);
  const a = ref(x, y, hint);
  if (a.segment !== out.segment || a.s !== out.s || a.lateral !== out.lateral || a.nx !== out.nx) bad++;
}
console.log(`mismatches: ${bad} / ${N}`);

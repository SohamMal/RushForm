/** Small allocation-free numeric helpers used by the simulation. */
export const clamp = (v: number, lo: number, hi: number): number => (v < lo ? lo : v > hi ? hi : v);
export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
export const sign = (v: number): number => (v > 0 ? 1 : v < 0 ? -1 : 0);
export const RAD_PER_S_TO_RPM = 60 / (2 * Math.PI);
export const RPM_TO_RAD_PER_S = (2 * Math.PI) / 60;
export const G = 9.81;

/** Wrap an angle into (-PI, PI]. */
export function wrapAngle(a: number): number {
  a = (a + Math.PI) % (2 * Math.PI);
  if (a < 0) a += 2 * Math.PI;
  return a - Math.PI;
}

/** Linear interpolation table with clamped ends. x must be strictly increasing. */
export class Table1D {
  readonly xs: Float64Array;
  readonly ys: Float64Array;
  constructor(xs: readonly number[], ys: readonly number[]) {
    if (xs.length !== ys.length || xs.length < 2) throw new Error('Table1D needs >= 2 matching points');
    for (let i = 1; i < xs.length; i++) if (!(xs[i] > xs[i - 1])) throw new Error('Table1D x must increase');
    this.xs = Float64Array.from(xs);
    this.ys = Float64Array.from(ys);
  }
  eval(x: number): number {
    const xs = this.xs, ys = this.ys, n = xs.length;
    if (x <= xs[0]) return ys[0];
    if (x >= xs[n - 1]) return ys[n - 1];
    let lo = 0, hi = n - 1;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (xs[mid] <= x) lo = mid; else hi = mid;
    }
    const t = (x - xs[lo]) / (xs[hi] - xs[lo]);
    return ys[lo] + (ys[hi] - ys[lo]) * t;
  }
}

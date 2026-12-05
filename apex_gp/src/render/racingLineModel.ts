/**
 * Racing-line assist rules (pure; drawn by racingLineView.ts).
 *
 * Like the line in the F1 games, its colour depends on how fast you are going now: a point is red
 * when, arriving there at your current speed, you would have to brake hard for something after it
 * (the deceleration needed to get down to the line's target speed further on, over the distance
 * to it, compared with what the car can brake at this speed). So the braking zone ahead turns red,
 * the stretch before it stays green, and the corner goes green once you have slowed enough.
 *  green  (0)   - no braking needed: keep accelerating;
 *  yellow (0.5) - lift or brake lightly;
 *  red    (1)   - brake hard.
 */
export type LineMode = 'off' | 'corners' | 'full';
export const LINE_MODES: LineMode[] = ['off', 'corners', 'full'];
const KEY = 'apexgp.racingLine';

export function loadLineMode(): LineMode {
  try {
    const v = localStorage.getItem(KEY);
    if (v && (LINE_MODES as string[]).includes(v)) return v as LineMode;
  } catch { /* storage unavailable */ }
  return 'full';
}
export function saveLineMode(m: LineMode): void {
  try { localStorage.setItem(KEY, m); } catch { /* ignore */ }
}

/**
 * Braking need 0..1 at a point `d` metres ahead with target speed `vt`, at current speed `v`
 * (m/s), where the car can decelerate at `aCap` (m/s^2) at this speed.
 */
export function brakingNeed(v: number, vt: number, d: number, aCap: number): number {
  if (v <= vt) return 0;
  const aReq = (v * v - vt * vt) / (2 * Math.max(d, 1));
  const r = aReq / aCap;
  return Math.min(1, Math.max(0, (r - 0.3) / 0.5));
}

/**
 * Braking need for each point of a window of stations `spacing` m apart, written to `out`:
 * need[j] = max over later points k of brakingNeed(v, target[k], (k - j) * spacing, aCap).
 */
export function needAlong(v: number, target: ArrayLike<number>, spacing: number, aCap: number, out: Float32Array): Float32Array {
  const n = target.length;
  for (let j = n - 1; j >= 0; j--) {
    let need = 0;
    for (let k = j; k < n && need < 1; k++) {
      if (target[k] < v) need = Math.max(need, brakingNeed(v, target[k], (k - j) * spacing, aCap));
    }
    out[j] = need;
  }
  return out;
}

/** Line colour (linear RGB) for a braking need 0..1: green -> yellow -> red. */
export function lineColour(t: number, out: [number, number, number]): [number, number, number] {
  if (t < 0.5) {
    const u = t / 0.5;
    out[0] = 0.08 + 0.92 * u; out[1] = 0.85; out[2] = 0.2 * (1 - u);
  } else {
    const u = (t - 0.5) / 0.5;
    out[0] = 1; out[1] = 0.85 * (1 - u) + 0.08 * u; out[2] = 0.02;
  }
  return out;
}

/** Opacity for a point `d` m ahead (negative = behind): hidden behind the car, fading in ahead of it and far ahead. */
export function lineAlpha(mode: LineMode, d: number, need: number): number {
  if (mode === 'off') return 0;
  // Starts at the car's nose (about 2 m ahead of the reference point) so nothing is drawn
  // behind the car, between it and the chase camera.
  const near = Math.min(1, Math.max(0, (d - 2) / 8));
  const far = 1 - Math.min(1, Math.max(0, (d - 250) / 150));
  const corner = mode === 'corners' ? Math.min(1, Math.max(0, (need - 0.12) / 0.2)) : 1;
  return 0.85 * near * far * corner;
}

import type { TrackModel } from './track/trackModel';
import type { VehicleParams } from './vehicle/params';
import { estimateGrip } from './gripEstimate';

/**
 * Safe-speed profile along the centreline (m/s per track sample): curvature-limited cornering
 * speed with downforce, then a backward braking pass so every sample already "knows" about the
 * corners ahead. gripFactor < 1 makes it conservative. Used by the test driver and the braking assist.
 * `curvature` defaults to the centreline's; the racing-line display passes the line's own (wider).
 */
export function computeSpeedProfile(track: TrackModel, p: VehicleParams, gripFactor: number, brakeFactor = 0.75, curvature: ArrayLike<number> = track.path.curvature): Float32Array {
  const n = track.path.count;
  const est = estimateGrip(p); // derived from the car's tyres and aero (was a fixed mu 1.6)
  const mu = est.mu * gripFactor;
  const g = 9.81;
  const k = est.k;
  const vMax = 105;
  const prof = new Float32Array(n);
  // Curvature averaged over ~25 m: the car's path through a corner is set by its geometric radius
  // over that sort of distance, not by sample-to-sample survey noise. (The old max over +-6 m read
  // an 8 m radius at Monza T1 where the 25 m-chord radius is 20 m, so the braking assist and the
  // test driver were far too cautious there.)
  const half = Math.max(1, Math.round(12.5 / (track.length / n)));
  for (let i = 0; i < n; i++) {
    let c = 0;
    for (let j = -half; j <= half; j++) c += Math.abs(curvature[(i + j + n) % n]);
    c /= 2 * half + 1;
    const denom = c - mu * k;
    prof[i] = denom <= 1e-6 ? vMax : Math.min(vMax, Math.sqrt((mu * g) / denom));
  }
  const ds = track.length / n;
  // Backward pass (braking) twice around the loop for wraparound.
  for (let pass = 0; pass < 2; pass++) {
    for (let i = n - 1; i >= 0; i--) {
      const nxt = prof[(i + 1) % n];
      const aBrake = mu * (g + k * nxt * nxt) * brakeFactor;
      prof[i] = Math.min(prof[i], Math.sqrt(nxt * nxt + 2 * aBrake * ds));
    }
  }
  return prof;
}

export function profileSpeedAt(track: TrackModel, prof: Float32Array, s: number): number {
  const n = track.path.count;
  const raw = track.wrapS(s + track.def.startFinishS);
  return prof[Math.floor((raw / track.length) * n) % n];
}

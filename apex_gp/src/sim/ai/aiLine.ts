import { computeSpeedProfile } from '../speedProfile';
import { racingLineCurvature, racingLineOffsets } from '../track/racingLine';
import type { TrackModel } from '../track/trackModel';
import type { VehicleParams } from '../vehicle/params';

/**
 * Layer 1 of the AI (docs/AI.md): the racing line and its target-speed profile.
 *
 * Built once per track and car spec and shared by every AI car (read-only). The line is the
 * geometric minimum-curvature line used for the on-track racing-line display; the speed profile is
 * the same curvature + braking model the braking assist uses, run on the line's own curvature.
 * Profiles are cached per (grip, brake) pair because each driver's pace uses its own factors.
 */
export class AiLine {
  readonly track: TrackModel;
  readonly params: VehicleParams;
  /** Lateral offset of the racing line (m, + = left) per path sample. */
  readonly offsets: Float32Array;
  /** Signed curvature of the racing line (1/m) per path sample. */
  readonly curvature: Float32Array;
  private readonly profiles = new Map<string, Float32Array>();

  constructor(track: TrackModel, params: VehicleParams) {
    this.track = track;
    this.params = params;
    this.offsets = racingLineOffsets(track, 1.4);
    this.curvature = racingLineCurvature(track, this.offsets);
  }

  /** Target-speed profile (m/s per path sample) for a fraction of estimated grip and braking. */
  profile(grip: number, brake: number): Float32Array {
    const key = `${grip.toFixed(3)}:${brake.toFixed(3)}`;
    let p = this.profiles.get(key);
    if (!p) {
      p = computeSpeedProfile(this.track, this.params, grip, brake, this.curvature);
      this.profiles.set(key, p);
    }
    return p;
  }

  /** Path-sample index (fractional) for an arc length measured from the start/finish line. */
  index(s: number): number {
    const t = this.track;
    return (t.wrapS(s + t.def.startFinishS) / t.length) * t.path.count;
  }

  /** Linearly interpolated per-sample value at arc length s. */
  sample(arr: ArrayLike<number>, s: number): number {
    const n = this.track.path.count;
    const f = this.index(s);
    const i = Math.floor(f) % n, j = (i + 1) % n, u = f - Math.floor(f);
    return arr[i] * (1 - u) + arr[j] * u;
  }

  /** Racing-line offset at arc length s. */
  offsetAt(s: number): number { return this.sample(this.offsets, s); }

  /** Minimum of a profile over [s, s + span] (coarse, every ~4 m). */
  minAhead(prof: Float32Array, s: number, span: number): number {
    let m = Infinity;
    for (let d = 0; d <= span; d += 4) m = Math.min(m, this.sample(prof, s + d));
    return m;
  }
}

const cache = new WeakMap<TrackModel['def'], Map<string, AiLine>>();

/** Shared AiLine for a track definition and car spec. */
export function aiLineFor(track: TrackModel, params: VehicleParams): AiLine {
  let m = cache.get(track.def);
  if (!m) { m = new Map(); cache.set(track.def, m); }
  let l = m.get(params.id);
  if (!l) { l = new AiLine(track, params); m.set(params.id, l); }
  return l;
}

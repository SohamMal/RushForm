import { describe, expect, it } from 'vitest';
import { testTrack } from '../src/sim/factory';
import { SurfaceId } from '../src/sim/track/surface';
import { TrackModel } from '../src/sim/track/trackModel';
import { validateTrackDefinition } from '../src/sim/track/trackDefinition';
import { ASSISTS, flat, makeVehicle, run, setRolling } from './helpers';

// Plain run-off rules first: no gravel apron (Brianza Park has one; tested separately below).
const track = new TrackModel({ ...testTrack().def, gravelApron: 0 });
const half = track.def.width / 2, kerbOuter = half + track.def.kerb.width;

/** First sample index with the given left-side mask bit set (and, optionally, the gravel bit clear). */
function find(mask: Uint8Array, want: boolean, gravel?: boolean): number {
  for (let i = 0; i < mask.length; i++) {
    const g = (track.gravelMask[i] & 1) !== 0;
    if (((mask[i] & 1) !== 0) === want && (gravel === undefined || g === gravel)) return i;
  }
  return -1;
}

describe('paved run-off', () => {
  it('lies behind kerbs, not in gravel traps, and grass is beyond it', () => {
    let i = find(track.runoffMask, true);
    expect(i).toBeGreaterThanOrEqual(0);
    for (let k = 0; k < track.runoffEdge[0].length; k++) if (track.runoffEdge[0][k] > track.runoffEdge[0][i]) i = k;
    expect(track.surfaceAt(i, kerbOuter - 0.1)).toBe(SurfaceId.Kerb);
    expect(track.surfaceAt(i, kerbOuter + 0.5)).toBe(SurfaceId.Runoff);
    expect(track.surfaceAt(i, track.runoffEdge[0][i] - 0.05)).toBe(SurfaceId.Runoff);
    expect(track.surfaceAt(i, track.runoffOuter + 0.1)).toBe(SurfaceId.Grass);
    const gi = find(track.kerbMask, true, true);
    if (gi >= 0) expect(track.surfaceAt(gi, kerbOuter + 0.5)).toBe(SurfaceId.Gravel);
    const plain = find(track.kerbMask, false, false);
    expect(track.surfaceAt(plain, kerbOuter + 0.5)).toBe(SurfaceId.Grass);
  });

  it('tapers in and out at the ends of each run instead of ending square', () => {
    const m = track.runoffMask, e = track.runoffEdge[0], n = m.length;
    let checked = 0;
    for (let i = 0; i < n; i++) {
      if (!(m[i] & 1) || (m[(i - 1 + n) % n] & 1)) continue; // first sample of a run
      let len = 0;
      while (m[(i + len) % n] & 1) len++;
      expect(e[i]).toBeLessThan(kerbOuter + (track.runoffOuter - kerbOuter) * 0.3);
      expect(e[(i + len - 1) % n]).toBeLessThan(kerbOuter + (track.runoffOuter - kerbOuter) * 0.3);
      const mid = (i + Math.floor(len / 2)) % n;
      expect(e[mid]).toBeGreaterThan(e[i]);
      expect(track.surfaceAt(i, (e[i] + track.runoffOuter) / 2)).toBe(SurfaceId.Grass); // outside the taper
      checked++;
    }
    expect(checked).toBeGreaterThan(0);
  });

  it('a gravel apron paves the strip in front of each trap, and the gravel starts behind it', () => {
    const t = new TrackModel({ ...track.def, gravelApron: 3 });
    expect(t.gravelInner).toBeCloseTo(kerbOuter + 3);
    let checked = 0;
    for (let i = 0; i < t.gravelMask.length; i++) {
      const bit = t.gravelMask[i] & 1 ? 1 : t.gravelMask[i] & 2;
      if (!bit) continue;
      const sg = bit === 1 ? 1 : -1; // + lateral = left = bit 1
      expect(t.surfaceAt(i, sg * (half + 0.6))).toBe(t.kerbMask[i] & bit ? SurfaceId.Kerb : SurfaceId.Runoff);
      expect(t.surfaceAt(i, sg * (t.gravelInner - 0.1))).toBe(SurfaceId.Runoff);
      expect(t.surfaceAt(i, sg * (t.gravelInner + 0.1))).toBe(SurfaceId.Gravel);
      checked++;
    }
    expect(checked).toBeGreaterThan(0);
    expect(() => validateTrackDefinition({ ...track.def, gravelApron: -1 })).toThrow();
  });

  it('pavedRunoff 0 turns it off, and is capped to leave grass at the barrier', () => {
    const none = new TrackModel({ ...track.def, pavedRunoff: 0 });
    expect(none.runoffOuter).toBeCloseTo(kerbOuter);
    expect(none.surfaceAt(find(track.runoffMask, true), kerbOuter + 0.5)).toBe(SurfaceId.Grass);
    const wide = new TrackModel({ ...track.def, pavedRunoff: 20 });
    expect(wide.runoffOuter).toBeLessThanOrEqual(track.def.barrierOffset - 1.5 + 1e-9);
    expect(() => validateTrackDefinition({ ...track.def, pavedRunoff: -1 })).toThrow();
  });

  it('keeps far more speed than grass but less grip than the road', () => {
    const coast = (s: SurfaceId) => {
      const v = makeVehicle(ASSISTS);
      setRolling(v, 120 / 3.6);
      run(v, 3, () => {}, flat(s));
      return v.vx;
    };
    expect(coast(SurfaceId.Runoff)).toBeGreaterThan(coast(SurfaceId.Grass));
    // Steady full-lock circle: the run-off holds a smaller lateral g than the road.
    const latG = (s: SurfaceId) => {
      const v = makeVehicle({ ...ASSISTS, steering: 'off' });
      setRolling(v, 60 / 3.6);
      let peak = 0;
      run(v, 3, (_t, c) => { c.steer = 1; c.throttle = 0.3; }, flat(s), (_t, vv) => { peak = Math.max(peak, Math.abs(vv.speed * vv.r)); });
      return peak;
    };
    expect(latG(SurfaceId.Runoff)).toBeLessThan(latG(SurfaceId.Asphalt));
  });
});

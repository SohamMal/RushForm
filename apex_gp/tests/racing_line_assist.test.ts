import { describe, expect, it } from 'vitest';
import { brakingNeed, lineAlpha, needAlong } from '../src/render/racingLineModel';
import { defaultCarParams, loadTrack } from '../src/sim/factory';
import { computeSpeedProfile, profileSpeedAt } from '../src/sim/speedProfile';
import { racingLineCurvature, racingLineOffsets } from '../src/sim/track/racingLine';

describe('racing line assist', () => {
  it('colour: green when no braking is needed, red when braking must already have started', () => {
    const aCap = 40; // m/s^2, about 4 g at speed
    expect(brakingNeed(50, 60, 100, aCap)).toBe(0); // slower than the target
    expect(brakingNeed(85, 30, 400, aCap)).toBe(0); // corner far away: keep going (needs 7.9 m/s^2)
    expect(brakingNeed(85, 30, 150, aCap)).toBeGreaterThan(0.2); // getting close: lift / start braking
    expect(brakingNeed(85, 30, 80, aCap)).toBe(1); // needs 39.5 m/s^2: brake now
  });

  it('along the line: red in the braking zone before a corner, green well before it', () => {
    // 300 m straight at 90 m/s then a 30 m/s corner, stations 2 m apart; aCap 40 m/s^2.
    const target = Float32Array.from({ length: 200 }, (_, k) => (k < 150 ? 90 : 30));
    const need = needAlong(85, target, 2, 40, new Float32Array(200));
    expect(need[0]).toBe(0); // 300 m out at 85 m/s: no braking yet
    expect(need[110]).toBe(1); // 80 m before the corner: brake hard
    expect(need[160]).toBe(1); // in the corner while still far too fast
    expect(needAlong(30, target, 2, 40, new Float32Array(200))[160]).toBe(0); // slowed enough: green
  });

  it('corners-only mode hides the green parts; nothing is drawn far ahead or when off', () => {
    expect(lineAlpha('full', 50, 0)).toBeGreaterThan(0.5);
    expect(lineAlpha('corners', 50, 0)).toBe(0);
    expect(lineAlpha('corners', 50, 1)).toBeGreaterThan(0.5);
    expect(lineAlpha('full', 450, 0)).toBe(0);
    expect(lineAlpha('off', 50, 1)).toBe(0);
    expect(lineAlpha('full', -3, 0)).toBe(0); // nothing behind the car
  });

  it('target speeds along the line are faster than along the centreline in the chicanes, and plausible', () => {
    const t = loadTrack('monza'), p = defaultCarParams();
    const line = computeSpeedProfile(t, p, 1, 0.85, racingLineCurvature(t, racingLineOffsets(t)));
    const centre = computeSpeedProfile(t, p, 1, 0.85);
    const at = (prof: Float32Array, s: number) => profileSpeedAt(t, prof, s) * 3.6;
    // First chicane apex (~s 930) and the long straight before it.
    expect(at(line, 930)).toBeGreaterThan(at(centre, 930));
    expect(at(line, 930)).toBeGreaterThan(60);
    expect(at(line, 930)).toBeLessThan(160);
    expect(at(line, 500)).toBeGreaterThan(300);
  });
});

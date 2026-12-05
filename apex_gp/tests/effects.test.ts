import { describe, expect, it } from 'vitest';
import { emitCount, wheelFx, type WheelFxInput } from '../src/render/effectsModel';

const w = (o: Partial<WheelFxInput> = {}): WheelFxInput => ({ phi: 0.6, slipRatio: 0, surface: 0, compression: 0.01, bumpTravel: 0.03, ...o });

describe('car effects rules', () => {
  it('grip within the limit leaves nothing', () => {
    expect(wheelFx(w(), 60)).toEqual({ mark: 0, smoke: 0, dust: 0, sparks: 0, dustKind: 0 });
    expect(wheelFx(w({ phi: 1.0 }), 60).mark).toBe(0);
  });

  it('a locked or spinning tyre marks the road and smokes; a small slide only marks', () => {
    const lock = wheelFx(w({ slipRatio: -0.9, phi: 1.3 }), 40);
    expect(lock.mark).toBeGreaterThan(0.8);
    expect(lock.smoke).toBeGreaterThan(30);
    const spin = wheelFx(w({ slipRatio: 0.7, phi: 1.2 }), 15);
    expect(spin.mark).toBeGreaterThan(0.8);
    expect(spin.smoke).toBeGreaterThan(30);
    const slide = wheelFx(w({ phi: 1.15 }), 40);
    expect(slide.mark).toBeGreaterThan(0.1);
    expect(slide.smoke).toBe(0);
  });

  it('grass and gravel throw dust (gravel more) and leave no rubber', () => {
    const grass = wheelFx(w({ surface: 2, phi: 1.3, slipRatio: -0.9 }), 30), gravel = wheelFx(w({ surface: 3 }), 30);
    expect(grass.mark).toBe(0);
    expect(grass.smoke).toBe(0);
    expect(grass.dustKind).toBe(2);
    expect(gravel.dust).toBeGreaterThan(grass.dust * 0.9);
    expect(gravel.dustKind).toBe(3);
  });

  it('sparks only when bottoming out at speed', () => {
    expect(wheelFx(w({ compression: 0.04 }), 80).sparks).toBeGreaterThan(0);
    expect(wheelFx(w({ compression: 0.04 }), 30).sparks).toBe(0); // slow
    expect(wheelFx(w({ compression: 0.025 }), 80).sparks).toBe(0); // above the bump stop
  });

  it('nothing at walking pace', () => {
    expect(wheelFx(w({ slipRatio: -1, phi: 2, surface: 3 }), 1)).toEqual({ mark: 0, smoke: 0, dust: 0, sparks: 0, dustKind: 0 });
  });

  it('emitCount spreads a rate over frames without losing particles', () => {
    const carry = { v: 0 };
    let total = 0;
    for (let i = 0; i < 600; i++) total += emitCount(70, 1 / 60, carry);
    expect(total).toBeGreaterThanOrEqual(699);
    expect(total).toBeLessThanOrEqual(700);
  });
});

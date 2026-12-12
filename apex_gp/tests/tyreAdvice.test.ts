import { describe, expect, it } from 'vitest';
import { tyreAdvice } from '../src/sim/race/strategy';

describe('which tyre from here', () => {
  it('softs for a short run to the flag, hards for a long one', () => {
    expect(tyreAdvice('hard', 0.3, 2, 20, 'soft').best).toBe('soft');
    expect(tyreAdvice('soft', 0.3, 18, 20, 'soft').best).toBe('hard');
  });
  it('says when the set on the car reaches the flag', () => {
    expect(tyreAdvice('hard', 0.1, 4, 20, 'soft').canStay).toBe(true);
    expect(tyreAdvice('soft', 0.8, 8, 20, 'soft').canStay).toBe(false);
  });
  it('follows the weather when the track is wet', () => {
    expect(tyreAdvice('soft', 0.1, 5, 20, 'wet')).toEqual({ best: 'wet', canStay: false });
    expect(tyreAdvice('intermediate', 0.1, 5, 20, 'intermediate')).toEqual({ best: 'intermediate', canStay: true });
  });
});

import { describe, expect, it } from 'vitest';
import { medalFor, medalTarget, nextMedal } from '../src/ui/medals';
import { RACE_TRACKS } from '../src/sim/factory';

describe('lap medals', () => {
  it('has gold faster than silver faster than bronze on every circuit', () => {
    for (const id of RACE_TRACKS) {
      expect(medalTarget(id, 'gold')).toBeLessThan(medalTarget(id, 'silver'));
      expect(medalTarget(id, 'silver')).toBeLessThan(medalTarget(id, 'bronze'));
    }
  });

  it('awards the best medal a lap reaches and names the next one', () => {
    const id = RACE_TRACKS[0];
    expect(medalFor(id, Infinity)).toBeNull();
    expect(nextMedal(id, Infinity)).toBe('bronze');
    expect(medalFor(id, medalTarget(id, 'bronze'))).toBe('bronze');
    expect(nextMedal(id, medalTarget(id, 'bronze'))).toBe('silver');
    expect(medalFor(id, medalTarget(id, 'gold') - 1)).toBe('gold');
    expect(nextMedal(id, medalTarget(id, 'gold'))).toBeNull();
  });
});

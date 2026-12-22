import { expect, it } from 'vitest';
import { PhoneResolution } from '../src/mobile/phoneResolution';

const play = (ms: (scale: number) => number, seconds: number) => {
  const seen: number[] = [1], r = new PhoneResolution((s) => seen.push(s));
  let last = 0;
  for (let t = 0; t < seconds * 1000;) { const f = ms(r.scale); r.frame(f, true); t += f; last = r.scale; }
  return { seen, last };
};
it('stays sharp when the frame rate is fine', () => { expect(play(() => 16.7, 60).seen).toEqual([1]); });
it('gives up sharpness when that buys frames', () => { expect(play((s) => 30 * s * s, 15).last).toBeLessThan(1); });
it('goes back to sharp when the processor or battery saver is the limit', () => {
  const r = play(() => 33.3, 60);
  expect(r.last).toBe(1);
  expect(r.seen).toEqual([1, 0.85, 0.7, 1]);
});
